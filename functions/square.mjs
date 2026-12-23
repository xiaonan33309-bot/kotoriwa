import { createHmac, timingSafeEqual, randomUUID } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { Failure } from './ippo.mjs';
import { month, nextMonth } from './access.mjs';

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
  if (!token || !idOK(merchant) || !idOK(location) || !/^https:\/\/[a-z0-9.-]+$/.test(site) ||
      !['sandbox','production'].includes(mode)) throw new Failure('CONFIG');
  const base=mode==='sandbox'?'https://connect.squareupsandbox.com':'https://connect.squareup.com';
  async function call(path, body) {
    const res=await request(base+'/v2/'+path,{
      method:body?'POST':'GET', signal:AbortSignal.timeout(10000), redirect:'error',
      headers:{Authorization:'Bearer '+token,'Content-Type':'application/json','Square-Version':'2026-12-16'},
      body:body?JSON.stringify(body):undefined
    });
    if (!res.ok) throw new Failure('UNAVAILABLE');
    return res.json();
  }
  const slot=(uid,period)=>db.doc('memberships/'+uid+'/months/'+period);
  const account=uid=>db.doc('profiles/'+uid);
  const order=id=>db.doc('squareOrders/'+id);
  const event=id=>db.doc('squarePayments/'+id);
  async function prepare(who,period) {
    const t=now(), uid=who.uid;
    if (![month(t),nextMonth(t)].includes(period)) throw new Failure('PERIOD');
    const ref=slot(uid,period);
    const pending=await db.runTransaction(async tx=>{
      const [a,b]=await tx.getAll(account(uid),ref);
      const p=a.data(), r=b.data();
      if(!p || p.email!==who.email || p.closure || p.blocked) throw new Failure('DENIED');
      if(r?.state==='paid') throw new Failure('ALREADY');
      if(r?.state==='squarePending' && r.mode===mode) return r;
      if(r && !['refunded','cancelled'].includes(r.state)) throw new Failure('PENDING');
      const row={state:'squarePending',key:randomUUID(),mode,period,startedAt:Timestamp.fromMillis(t)};
      tx.set(ref,row);
      return row;
    });
    if(pending.url) return {url:checkoutURL(pending.url)};
    const {payment_link:link}=await call('online-checkout/payment-links',{
      idempotency_key:pending.key,
      order:{location_id:location,pricing_options:{auto_apply_taxes:false,auto_apply_discounts:false},reference_id:pending.key,line_items:[{
        name:'Kotoriwa スタンダード会員 '+period+' (JST・税込)',quantity:'1',
        base_price_money:{amount:1000,currency:'JPY'}
      }]},
      checkout_options:{allow_tipping:false,redirect_url:site+'/?return=1'}
    });
    const url=checkoutURL(link?.url);
    if(!idOK(link.order_id)||!idOK(link.id)) throw new Failure('TRANSACTION');
    await db.runTransaction(async tx=>{
      const [r,m]=await tx.getAll(ref,order(link.order_id));
      if(r.data()?.state!=='squarePending'||r.data().key!==pending.key ||
         (m.exists && m.data().key!==pending.key)) throw new Failure('CONFLICT');
      tx.set(order(link.order_id),{uid,period,key:pending.key,mode});
      tx.update(ref,{url,squareOrder:link.order_id,linkId:link.id});
    });
    return {url};
  }
  // Never grant from a browser return URL or the notification payload.
  async function notify(body) {
    if(body.merchant_id!==merchant) return;
    if(!['payment.created','payment.updated','refund.created','refund.updated'].includes(body.type)) return;
    const obj=body.data?.object;
    const id=body.type.startsWith('refund.')?obj?.refund?.payment_id:obj?.payment?.id;
    if(!idOK(id)) return;
    const {payment:p}=await call('payments/'+id);
    if(p?.id!==id || p.location_id!==location || !idOK(p.order_id)) return;
    if(p.status!=='COMPLETED') return;
    const paid=Date.parse(p.created_at), version=Date.parse(p.updated_at);
    if(!Number.isFinite(paid)||!Number.isFinite(version)) throw new Failure('TRANSACTION');
    const amount=p.amount_money, total=p.total_money??amount;
    const valid=amount?.amount===1000 && amount.currency==='JPY' && total?.amount===1000 && total.currency==='JPY';
    const refunded=p.refunded_money?.amount??0;
    if(obj?.refund?.status==='COMPLETED' && !refunded) throw new Failure('PENDING');
    await db.runTransaction(async tx=>{
      const [m,e]=await tx.getAll(order(p.order_id),event(id));
      if(!m.exists || m.data().mode!==mode) return;
      const {uid,period,key}=m.data(), ref=slot(uid,period);
      const prev=e.data();
      if(prev && (prev.status==='refunded'||prev.version>version||
          (prev.version===version && !refunded))) return;
      const [r,a]=await tx.getAll(ref,account(uid));
      const row=r.data(), profile=a.data();
      const owned=(row?.state==='squarePending' && row.key===key && row.squareOrder===p.order_id) ||
        (row?.store==='square' && row.orderId===id);
      const status=refunded>=1000?'refunded':!owned || !valid || refunded>0 ||
        !profile || profile.blocked || profile.closure ||
        ![month(paid),nextMonth(paid)].includes(period) ? 'review':'paid';
      tx.set(event(id),{uid,period,version,status,squareOrder:p.order_id});
      if(!owned) return;
      if(status==='paid' && period===nextMonth(now())) tx.update(account(uid),{nextPeriod:period});
      tx.set(ref,{store:'square',state:status,period,orderId:id,paymentVerified:status==='paid',
        amountJPY:amount?.amount??0,currency:amount?.currency??'',paidAt:Timestamp.fromMillis(paid),
        revoked:status!=='paid',mode});
    });
  }
  return {prepare,notify};
}
