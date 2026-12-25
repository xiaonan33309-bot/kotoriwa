import { createHmac, timingSafeEqual, randomUUID } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { Failure } from './ippo.mjs';
import { sameProvider } from './lifecycle.mjs';
import { month, nextMonth, billingMode, billingPaths, receipt, paidTail, trackedKey, shiftPeriod, validPeriod } from './access.mjs';

export function authenticated(raw, header, key, url) {
  if (!key || !url || typeof header !== 'string' || !Buffer.isBuffer(raw)) return false;
  const mac = createHmac('sha256',key).update(url).update(raw).digest('base64');
  const incoming = Buffer.from(header);
  return incoming.length === mac.length && timingSafeEqual(incoming,Buffer.from(mac));
}

const idOK = x => typeof x==='string' && /^[A-Za-z0-9_-]{1,128}$/.test(x);
export function checkoutURL(value) {
  const u = new URL(value);
  if (u.protocol !== 'https:' || u.username || u.password || u.port ||
      !['square.link','sandbox.square.link','checkout.square.site','checkout.squareupsandbox.com'].includes(u.hostname))
    throw new Failure('TRANSACTION');
  return u.href;
}
export function square(db, cfg, now=Date.now, request=fetch) {
  const {token,merchant,location,site,mode} = cfg;
  if (billingMode() !== mode) throw new Failure('CONFIG');
  if (!token || !idOK(merchant) || !idOK(location) || !/^https:\/\/[a-z0-9.-]+$/.test(site) ||
      !['sandbox','production'].includes(mode)) throw new Failure('CONFIG');
  const base=mode==='sandbox'?'https://connect.squareupsandbox.com':'https://connect.squareup.com';
  async function call(path, body, method=body?'POST':'GET') {
    const res=await request(base+'/v2/'+path,{
      method, signal:AbortSignal.timeout(10000), redirect:'error',
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','Square-Version':'2026-12-16'},
      body:body?JSON.stringify(body):undefined
    });
    if (!res.ok) throw new Failure('UNAVAILABLE');
    return res.json();
  }
  const paths=billingPaths();
  const slot=(uid,period)=>db.doc(paths.months+'/'+uid+'/months/'+period);
  const account=uid=>db.doc('profiles/'+uid);
  const order=id=>db.doc(paths.orders+'/'+id);
  const event=id=>db.doc(paths.payments+'/'+id);
  // One Square order owns every covered month. A retry must match the complete range.
  function plan(period,duration=1){
    if(!validPeriod(period)||![1,3,6,12].includes(duration))throw new Failure('PERIOD');
    const slots=Array.from({length:duration},(_,i)=>shiftPeriod(period,i));
    return {slots,meta:{termStart:period,termEnd:slots.at(-1),duration,totalJPY:duration*1000}};
  }
  async function prepare(who,period,duration=1) {
    const t=now(), uid=who.uid;
    if(!validPeriod(period)||period<month(t))throw new Failure('PERIOD');
    const renewal=period>month(t);
    const {slots,meta}=plan(period,duration);
    const refs=slots.map(k=>slot(uid,k));
    const pending=await db.runTransaction(async tx=>{
      if(month(now())!==month(t))throw new Failure('PERIOD');
      const [a,binding,...docs]=await tx.getAll(account(uid),db.doc('ippoBindings/'+uid),...refs,
        ...(renewal?[slot(uid,month(t))]:[]));
      const existing=renewal?docs.pop():null;
      const p=a.data(), rows=docs.map(doc=>doc.data());
      if(!p || p.email!==who.email || p.closure || p.blocked || p.seat) throw new Failure('DENIED');
      // Do not take another payment from a learner already known to be
      // unserviceable. A normal expiry suspension can still be reactivated.
      const linked=binding.data();
      if(linked&&(linked.email!==p.email||!sameProvider(cfg.study??{},linked,p)||
          !['enabled','syncing','retry'].includes(linked.state)||linked.providerStatus==='deleted'))
        throw new Failure('REVIEW');
      if(rows.some(r=>r?.state==='paid'))throw new Failure(duration>1?'OVERLAP':'ALREADY');
      // The client submits its displayed period only as an optimistic check.
      // A second tab cannot move the start or buy beyond an unverified gap.
      if(renewal){
        const current=receipt(existing.data(),t);
        if(!current)throw new Failure('PERIOD');
        const previous=shiftPeriod(period,-1);
        const tail=await paidTail(tx,k=>slot(uid,k),t,current,previous);
        if(tail.through!==previous)throw new Failure('PERIOD');
      }
      const first=rows[0];
      if(rows.every((r,i)=>r?.state==='squarePending'&&r.mode===mode&&r.period===slots[i]&&
          (r.termStart??r.period)===period&&(r.duration??1)===duration&&r.key===first.key&&idOK(r.key)))return first;
      if(rows.some(r=>r&&!['refunded','cancelled'].includes(r.state)))
        throw new Failure(duration>1?'OVERLAP':'PENDING');
      const startedAt=Timestamp.fromMillis(t);
      const key=randomUUID();
      const hints={};
      if(!p[trackedKey()]||p[trackedKey()]<meta.termEnd)hints[trackedKey()]=meta.termEnd;
      for(const [i,r] of rows.entries()){
        // Archive a terminal payment once, not once per month of the same receipt.
        if(!r||(r.termStart&&r.termStart!==slots[i]))continue;
        const refId=r.orderId??r.squareOrder;
        if(!idOK(refId))throw new Failure('REVIEW');
        const at=r.paidAt??r.startedAt??startedAt;
        const path=slots[i]+'.'+String(at.toMillis()).padStart(13,'0')+'.'+refId;
        tx.set(db.doc(paths.months+'/'+uid+'/history/'+path),{
          period:slots[i],orderId:refId,state:r.state,amountJPY:r.totalJPY??r.amountJPY??1000,
          duration:r.duration??1,paidAt:at
        });
        hints.hasOrderHistory=true;
      }
      const row={state:'squarePending',key,mode,startedAt,...meta};
      if(slots.includes(nextMonth(t)))hints.pendingNext=nextMonth(t);
      if(Object.keys(hints).length)tx.update(account(uid),hints);
      refs.forEach((ref,i)=>tx.set(ref,{...row,period:slots[i]}));
      return row;
    });
    const output=url=>({url:checkoutURL(url),period,duration,totalJPY:meta.totalJPY});
    if(pending.url)return output(pending.url);
    const label=duration===1?period:period+' – '+meta.termEnd+' / '+duration+'か月';
    const {payment_link:link}=await call('online-checkout/payment-links',{
      idempotency_key:pending.key,
      order:{location_id:location,pricing_options:{auto_apply_taxes:false,auto_apply_discounts:false},reference_id:pending.key,line_items:[{
        name:'Kotoriwa スタンダード会員 '+label+' (JST・税込)',quantity:'1',
        base_price_money:{amount:meta.totalJPY,currency:'JPY'}
      }]},
      checkout_options:{allow_tipping:false,redirect_url:site+'/?return=1'}
    });
    const url=checkoutURL(link?.url);
    if(!idOK(link.order_id)||!idOK(link.id))throw new Failure('TRANSACTION');
    await db.runTransaction(async tx=>{
      const [m,...docs]=await tx.getAll(order(link.order_id),...refs);
      if(docs.some(r=>r.data()?.state!=='squarePending'||r.data().key!==pending.key)||
         (m.exists&&m.data().key!==pending.key))throw new Failure('CONFLICT');
      tx.set(order(link.order_id),{uid,period,key:pending.key,mode,linkId:link.id,
        createdAt:pending.startedAt,state:'squarePending',...meta,
        ...(renewal?{renewalAfter:shiftPeriod(period,-1)}:{})});
      for(const ref of refs)tx.update(ref,{url,squareOrder:link.order_id,linkId:link.id});
    });
    return output(url);
  }
  // Repair missed webhooks only on an explicit portal refresh. Never grant
  // from the order itself. Confirm every payment with the Payments API.
  async function reconcile(who,period) {
    if(!validPeriod(period)||period<month(now()))throw new Failure('PERIOD');
    const ref=slot(who.uid,period);
    const r=await db.runTransaction(async tx=>{
      const [a,b]=await tx.getAll(account(who.uid),ref);
      const profile=a.data();
      if (!profile || profile.blocked || profile.closure || profile.email!==who.email) throw new Failure('DENIED');
      if(period>nextMonth(now())&&!(profile[trackedKey()]>=period))throw new Failure('PERIOD');
      return b.data();
    });
    if (!r) return 'empty';
    if (r.mode!==mode) return 'review';
    if (['cancelled','review','refunded'].includes(r.state)) return r.state;
    if (r.state==='paid' && idOK(r.orderId)) return settle(r.orderId);
    if (r.state!=='squarePending') return 'review';
    // A create may have timed out before the order mapping was persisted.
    // Retry only with the existing server-generated idempotency key.
    const expired=validPeriod(r.termStart)&&r.termStart<month(now());
    if (!idOK(r.squareOrder)) return !expired && r.key && !r.url ? 'open' : 'review';
    const {order:o}=await call('orders/'+r.squareOrder);
    if(o?.id!==r.squareOrder||o.location_id!==location)throw new Failure('TRANSACTION');
    if(o.state==='CANCELED'){
      return await markCancelled(who.uid,period,r.key,o.id)?'cancelled':'checking';
    }
    if(o.tenders!=null&&!Array.isArray(o.tenders))throw new Failure('TRANSACTION');
    const tenders=o.tenders??[];
    const payments=tenders.map(v=>v?.payment_id).filter(idOK);
    if(payments.length!==tenders.length)return 'checking';
    for (const id of payments.slice(0,3)) await settle(id,false,false);
    if (o.state==='COMPLETED' && !payments.length) throw new Failure('PENDING');
    if (['DRAFT','OPEN'].includes(o.state) && !payments.length) {
      if(!expired)return 'open';
      // An unpaid order which began last month can never be paid on time.
      // Reconcile only the authenticated learner's matching provider link.
      const saved=await db.runTransaction(async tx=>(await tx.getAll(order(o.id)))[0].data());
      if(!saved||saved.uid!==who.uid||saved.mode!==mode||saved.state!=='squarePending'||
         saved.period!==r.termStart||saved.key!==r.key||saved.linkId!==r.linkId||!idOK(saved.linkId))return 'review';
      const closed=await call('online-checkout/payment-links/'+saved.linkId,null,'DELETE');
      if(closed.cancelled_order_id!==o.id)return 'checking';
      return await markCancelled(who.uid,period,r.key,o.id)?'cancelled':'checking';
    }
    return 'checking';
  }
  async function markCancelled(uid,period,key,id) {
    return db.runTransaction(async tx=>{
      const [m]=await tx.getAll(order(id));
      const entry=m.data();
      if(!entry||entry.uid!==uid||entry.key!==key||entry.mode!==mode)return;
      const {slots,meta}=plan(entry.period,entry.duration);
      if(!slots.includes(period))throw new Failure('CONFLICT');
      const refs=slots.map(k=>slot(uid,k));
      const docs=await tx.getAll(...refs);
      if(!docs.every(d=>d.data()?.state==='squarePending'&&d.data().key===key&&d.data().squareOrder===id))return;
      refs.forEach((ref,i)=>tx.set(ref,{state:'cancelled',mode,period:slots[i],squareOrder:id,
        startedAt:docs[i].data().startedAt,amountJPY:1000,...meta}));
      tx.update(order(id),{state:'cancelled'});
      return true;
    });
  }
  async function retire(p) {
    const m=await db.runTransaction(async tx=>{
      const [doc]=await tx.getAll(order(p.order_id));
      const row=doc.data();
      if(!row||row.mode!==mode||!idOK(row.linkId))return;
      const [s]=await tx.getAll(slot(row.uid,row.period));
      if(s.data()?.state==='squarePending'&&s.data()?.key===row.key)return row;
    });
    if (!m) return;
    const {order:o}=await call('orders/'+p.order_id);
    if(o?.id!==p.order_id||o.location_id!==location)throw new Failure('TRANSACTION');
    if(o.state!=='CANCELED'){
      if(!['DRAFT','OPEN'].includes(o.state)||(o.tenders??[]).some(t=>t.payment_id!==p.id))return;
      const closed=await call('online-checkout/payment-links/'+m.linkId,null,'DELETE');
      if(closed.cancelled_order_id!==o.id)throw new Failure('PENDING');
    }
    return markCancelled(m.uid,m.period,m.key,p.order_id);
  }
  // Never grant from a browser return URL or the notification payload.
  async function notify(body) {
    if(body.merchant_id!==merchant) return;
    if(!['payment.created','payment.updated','refund.created','refund.updated'].includes(body.type)) return;
    const obj=body.data?.object;
    const id=body.type.startsWith('refund.')?obj?.refund?.payment_id:obj?.payment?.id;
    if(!idOK(id)) return;
    return settle(id,obj?.refund?.status==='COMPLETED');
  }
  async function settle(id,refundComplete=false,retireFailed=true) {
    const {payment:p}=await call('payments/'+id);
    if(p?.id!==id || p.location_id!==location || !idOK(p.order_id)) return;
    if (retireFailed && ['CANCELED','FAILED'].includes(p.status)) return retire(p);
    if(p.status!=='COMPLETED') return;
    const paid=Date.parse(p.created_at), version=Date.parse(p.updated_at);
    if(!Number.isFinite(paid)||!Number.isFinite(version)) throw new Failure('TRANSACTION');
    const amount=p.amount_money, total=p.total_money??amount;
    const refunded=p.refunded_money?.amount??0;
    if(refundComplete&&!refunded)throw new Failure('PENDING');
    await db.runTransaction(async tx=>{
      const [m,e]=await tx.getAll(order(p.order_id),event(id));
      if(!m.exists||m.data().mode!==mode)return;
      const {uid,period,key,duration}=m.data();
      const {slots,meta}=plan(period,duration);
      const valid=amount?.amount===meta.totalJPY&&amount.currency==='JPY'&&
        total?.amount===meta.totalJPY&&total.currency==='JPY'&&
        (!p.refunded_money||p.refunded_money.currency==='JPY');
      const prev=e.data();
      if(prev&&(prev.status==='refunded'||prev.version>version||
        (prev.version===version&&!refunded)||(prev.refunded??0)>refunded))return;
      const refs=slots.map(k=>slot(uid,k));
      const [a,...docs]=await tx.getAll(account(uid),...refs);
      const profile=a.data();
      const owned=docs.every((doc,i)=>{
        const row=doc.data();
        return row?.mode===mode&&row.period===slots[i]&&
          (row.termStart??row.period)===period&&(row.duration??1)===meta.duration&&
          ((row.state==='squarePending'&&row.key===key&&row.squareOrder===p.order_id)||
           (row.store==='square'&&row.orderId===id));
      });
      // Only an order reserved by the server as a contiguous extension may be
      // paid months ahead. Never grant a term already started in a prior month.
      const onTime=month(paid)===period ||
        (month(paid)<period && (m.data().renewalAfter===shiftPeriod(period,-1)||
          (!m.data().termStart && nextMonth(paid)===period)));
      const status=valid&&refunded===meta.totalJPY?'refunded':!owned||!valid||refunded!==0||
        !profile||profile.blocked||profile.closure||
        !onTime?'review':'paid';
      tx.set(event(id),{uid,period,version,status,refunded,squareOrder:p.order_id,...meta});
      if(!owned)return;
      tx.update(order(p.order_id),{state:status,paymentId:id,updatedAt:Timestamp.fromMillis(version)});
      if(status==='paid'&&slots.includes(nextMonth(now())))tx.update(account(uid),{nextPeriod:nextMonth(now())});
      // Keep the original per-month receipt contract and the verified transaction total separately.
      refs.forEach((ref,i)=>tx.set(ref,{store:'square',state:status,period:slots[i],orderId:id,paymentVerified:status==='paid',
        amountJPY:valid?1000:0,currency:amount?.currency??'',paidAt:Timestamp.fromMillis(paid),
        revoked:status!=='paid',mode,...meta}));
    });
  }
  return {prepare,notify,reconcile};
}
