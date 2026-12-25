import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { square, authenticated, checkoutURL } from '../square.mjs';
import { receipt } from '../access.mjs';
const who={uid:'demo',email:'demo@example.invalid'};
const time=Date.parse('2026-12-31T14:57:00Z');
const cfg={site:'https://demo.web.app',mode:'sandbox',token:'fixture',merchant:'demo',location:'shop'};
function fixture(amount=1000){
  const rows=new Map([['profiles/demo',{email:who.email}]]);
  const tx={getAll:async(...refs)=>refs.map(key=>({exists:rows.has(key),data:()=>rows.get(key)})),
    set:(key,x)=>rows.set(key,x),update:(key,x)=>rows.set(key,{...rows.get(key),...x})};
  const db={doc:key=>key,runTransaction:f=>f(tx)};
  const payment={id:'P1',location_id:'shop',order_id:'O1',status:'COMPLETED',amount_money:{amount,currency:'JPY'},
    created_at:new Date(time).toISOString(),updated_at:new Date(time).toISOString()};
  const calls=[];
  const backend=square(db,cfg,()=>time,async(url,options)=>{
    assert(url.startsWith('https://connect.squareupsandbox.com/v2/'));
    calls.push(url);
    if(options.method==='GET')return Response.json({payment});
    const b=JSON.parse(options.body);
    assert.equal(b.idempotency_key,b.order.reference_id);
    assert.deepEqual(b.order.line_items[0].base_price_money,{amount,currency:'JPY'});
    return Response.json({payment_link:{url:'https://square.link/u/demo',order_id:'O1',id:'link'}});
  });
  const notify=()=>backend.notify({type:'payment.updated',merchant_id:'demo',data:{object:{payment:{id:'P1'}}}});
  return {rows,payment,notify,checkout:(period,duration)=>backend.prepare(who,period,duration),calls,
    record:(period='2026-12')=>rows.get('memberships/demo/months/'+period)};
}
test('signature binds the exact body and URL',()=>{
  const raw=Buffer.from('{"id":1}'),key='test',url='https://example.invalid/square/webhook';
  const h=createHmac('sha256',key).update(url).update(raw).digest('base64');
  assert(authenticated(raw,h,key,url));
  assert(!authenticated(raw,h,key,url+'/'));
  assert(!authenticated(Buffer.from('{}'),h,key,url));
  assert(!authenticated(raw,'',key,url));
  assert.throws(()=>checkoutURL('https://square.link.invalid/'));
});
test('current month, duplicate checkout, replay and refund',async()=>{
  const f=fixture();
  await assert.rejects(f.checkout('2027-02'),/PERIOD/);
  await f.checkout('2026-12'); await f.checkout('2026-12');
  assert.equal(f.calls.length,1);
  assert.equal(receipt(f.record(),time),null);
  await f.notify();await f.notify();
  assert.equal(receipt(f.record(),time).yen,1000);
  await assert.rejects(f.checkout('2026-12'),/ALREADY/);
  f.payment.refunded_money={amount:1000,currency:'JPY'};
  await f.notify();delete f.payment.refunded_money;await f.notify();
  assert.equal(f.record().state,'refunded');
  assert.equal(receipt(f.record(),time),null);
});
test('next month stays locked until Tokyo midnight',async()=>{
  const f=fixture();
  await assert.rejects(f.checkout('2027-01'),/PERIOD/);
  f.rows.set('memberships/demo/months/2026-12',{store:'square',mode:'sandbox',period:'2026-12',paymentVerified:true,
    state:'paid',currency:'JPY',amountJPY:1000,orderId:'prior',paidAt:Timestamp.fromMillis(time-1000)});
  await f.checkout('2027-01');await f.notify();
  assert.equal(f.rows.get('profiles/demo').nextPeriod,'2027-01');
  assert.equal(receipt(f.record('2027-01'),time),null);
  assert.equal(receipt(f.record('2027-01'),time+180000).period,'2027-01');
});
test('old price must never grant a new Square membership',async()=>{
  const f=fixture();await f.checkout('2026-12');
  f.payment.amount_money.amount=2000;
  await f.notify();
  assert.equal(f.record().state,'review');
  assert.equal(receipt(f.record(),time),null);
});
for(const [label,patch] of Object.entries({amount:{amount_money:{amount:2,currency:'JPY'}},
  currency:{amount_money:{amount:1000,currency:'USD'}},shop:{location_id:'other'},order:{order_id:'other'},
  pending:{status:'APPROVED'},partial:{refunded_money:{amount:10,currency:'JPY'}},
  late:{created_at:'2026-12-31T15:01:00Z'}})){
  test('no grant for '+label,async()=>{
    const f=fixture();await f.checkout('2026-12');Object.assign(f.payment,patch);await f.notify();
    assert.equal(receipt(f.record(),time),null);
    assert.notEqual(f.record().state,'paid');
  });
}

for(const n of [1,3,6,12])test('one order for '+n+' calendar months, immediate start, bounded access and full refund',async()=>{
  const f=fixture(n*1000);
  const link=await f.checkout('2026-12',n);
  assert.deepEqual(link,{url:'https://square.link/u/demo',period:'2026-12',duration:n,totalJPY:n*1000});
  assert.deepEqual(await f.checkout('2026-12',n),link);
  assert.equal(f.calls.length,1);
  const at=i=>Date.UTC(2026,11+i,1)-9*3600000;
  const key=i=>new Date(at(i)+9*3600000).toISOString().slice(0,7);
  for(let i=0;i<n;i++)assert.equal(receipt(f.record(key(i)),Math.max(time,at(i))),null);
  await f.notify();await f.notify();
  for(let i=0;i<n;i++){
    const r=f.record(key(i));
    const start=Math.max(at(i),time);
    assert.equal(receipt(r,start-1),null);
    const access=receipt(r,start);
    assert.equal(access.start,start);
    assert.equal(access.yen,1000);
    assert.equal(r.totalJPY,1000*n);
    assert.equal(r.termEnd,key(n-1));
    assert.equal(receipt(r,at(i+1)),null);
  }
  assert.equal(f.record(key(n)),undefined);
  await assert.rejects(f.checkout('2026-12',n),/ALREADY|OVERLAP/);
  f.payment.refunded_money={amount:n*1000,currency:'JPY'};
  await f.notify();await f.notify();
  for(let i=0;i<n;i++){
    const r=f.record(key(i));
    assert.equal(r.state,'refunded');
    assert.equal(receipt(r,Math.max(time,at(i))),null);
  }
});
test('only allowed durations, no future starts or conflicting payment links',async()=>{
  const f=fixture(3000);
  for(const n of [0,2,-3,5,13,1.5,'3',false,null,{}])await assert.rejects(f.checkout('2026-12',n),/PERIOD/);
  await assert.rejects(f.checkout('2027-01',3),/PERIOD/);
  assert.equal(f.calls.length,0);
  await f.checkout('2026-12',3);
  await assert.rejects(f.checkout('2026-12',12),/OVERLAP/);
  await assert.rejects(f.checkout('2026-12',1),/PENDING/);
  assert.equal(f.calls.length,1);
  assert.equal(f.record('2027-03'),undefined);
});
test('do not partially reserve a duration that overlaps another paid month',async()=>{
  const f=fixture(12000);
  f.rows.set('memberships/demo/months/2027-04',{state:'paid',orderId:'prior'});
  await assert.rejects(f.checkout('2026-12',12),/OVERLAP/);
  assert.equal(f.calls.length,0);assert.equal(f.record(),undefined);
});
for(const scenario of ['wrongTotal','partialRefund','foreignMoney','late'])test('all three months held for review on '+scenario,async()=>{
  const f=fixture(3000);await f.checkout('2026-12',3);
  if(scenario==='wrongTotal')f.payment.amount_money.amount=1000;
  if(scenario==='partialRefund'){
    await f.notify();f.payment.refunded_money={amount:1000,currency:'JPY'};
  }
  if(scenario==='foreignMoney')f.payment.amount_money.currency='USD';
  if(scenario==='late')f.payment.created_at='2026-12-31T15:01:00Z';
  await f.notify();
  for(const key of ['2026-12','2027-01','2027-02'])assert.equal(f.record(key).state,'review');
});


test('OP-04 incompatible live mode never calls provider',()=>{
 let sent=0;
 assert.throws(()=>square({},{...cfg,mode:'production'},()=>time,()=>sent++),/CONFIG/);assert.equal(sent,0);
});
for(const variant of ['otherMerchant','unavailable','unconfirmed','late','wrongOrder']){
 test('Square payment boundary '+variant,async()=>{
  const {rows,checkout,record}=fixture();await checkout('2026-12',1);
  const tx={getAll:async(...refs)=>refs.map(key=>({exists:rows.has(key),data:()=>rows.get(key)})),set:(key,v)=>rows.set(key,v),update:(key,v)=>rows.set(key,{...rows.get(key),...v})};
  const db={doc:k=>k,runTransaction:f=>f(tx)};let attempts=0;
  const initial=JSON.stringify(record());
  const receivedAt=Date.parse('2027-01-01T00:05:00+09:00');
  const paidAt=Date.parse('2026-12-31T23:59:00+09:00');
  const s=square(db,cfg,()=>receivedAt,async (url,opt)=>{
   attempts++;
   if(variant==='unavailable')return new Response('',{status:503});
   if(opt.method==='DELETE')return Response.json({cancelled_order_id:'other'});
   if(url.includes('/orders/'))return Response.json({order:{id:'O1',location_id:'shop',state:'OPEN',tenders:[]}});
   return Response.json({payment:{id:'P1',location_id:'shop',order_id:variant==='wrongOrder'?'O2':'O1',status:variant==='unconfirmed'?'FAILED':'COMPLETED',
    amount_money:{currency:'JPY',amount:1000},created_at:new Date(paidAt).toISOString(),updated_at:new Date(receivedAt).toISOString()}});
  });
  const notify=()=>s.notify({type:'payment.updated',merchant_id:variant==='otherMerchant'?'unrelated':'demo',data:{object:{payment:{id:'P1'}}}});
  if(variant==='unconfirmed')await assert.rejects(notify(),/PENDING/);
  else if(variant==='unavailable')await assert.rejects(notify(),/UNAVAILABLE/);
  else await notify();
  if(variant==='late'){
   await notify();assert.equal(record().state,'paid');assert.equal(record().period,'2026-12');
   assert.equal(record().orderId,'P1');assert.equal(record('2027-01'),undefined);
  }else assert.equal(JSON.stringify(record()),initial);
  if(variant==='otherMerchant')assert.equal(attempts,0);
  if(variant==='unconfirmed')assert.equal(attempts,3);
 });
}


test('SQ-01 invalid duration and SQ-06 blocked middle month leave zero partial reservations',async()=>{
 const f=fixture(3000);await assert.rejects(f.checkout('2026-12',2),/PERIOD/);
 assert.equal(f.rows.size,1);
 const existing={state:'paid',orderId:'prior'};
 f.rows.set('memberships/demo/months/2027-01',existing);
 await assert.rejects(f.checkout('2026-12',3),/OVERLAP/);
 assert.equal(f.calls.length,0);assert.equal(f.record(),undefined);
 assert.equal(f.record('2027-02'),undefined);assert.deepEqual(f.record('2027-01'),existing);
});
test('SQ-25 partial refund ten yen holds full term for review',async()=>{
 const f=fixture();await f.checkout('2026-12',1);await f.notify();
 f.payment.refunded_money={amount:10,currency:'JPY'};await f.notify();
 assert.equal(f.record().state,'review');assert.equal(receipt(f.record(),time),null);
});

// R2 ledger probe
test('CASE SQ-33 inconsistent owner cannot redirect an incoming payment to another account',async()=>{
 const f=fixture(),rows=f.rows;
 await f.checkout('2026-12',1);
 const second={uid:'other',email:'other@example.invalid'};
 rows.set('profiles/other',{email:second.email});
 const tx={getAll:async(...keys)=>keys.map(key=>({exists:rows.has(key),data:()=>rows.get(key)})),
  set:(key,v)=>rows.set(key,v),update:(key,v)=>rows.set(key,{...rows.get(key),...v})};
 const b=square({doc:k=>k,runTransaction:fn=>fn(tx)},cfg,()=>time,async()=>Response.json({
  payment_link:{url:'https://square.link/u/other',order_id:'O2',id:'link2'}}));
 await b.prepare(second,'2026-12',1);
 const other=()=>rows.get('memberships/other/months/2026-12');
 assert.equal(f.record().squareOrder,'O1');assert.equal(other().squareOrder,'O2');
 assert.notEqual(f.record().key,other().key);
 const before=JSON.stringify([f.record(),other()]);
 rows.set('squareOrders/O1',{...rows.get('squareOrders/O1'),uid:second.uid});
 await f.notify();
 assert.equal(rows.get('squarePayments/P1').status,'review');
 assert.equal(JSON.stringify([f.record(),other()]),before);
 assert.equal(receipt(f.record(),time),null);assert.equal(receipt(other(),time),null);
 console.log('CASE SQ-33 two distinct reservations, mismatched owner held for review, both ledgers unchanged');
});
