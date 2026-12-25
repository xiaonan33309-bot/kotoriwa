// Disposable transactions, no external requests or live project.
import assert from 'node:assert/strict';
import {initializeApp,deleteApp} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {getAuth} from 'firebase-admin/auth';
import {randomUUID} from 'node:crypto';
import {makeService} from '../access.mjs';
import {square} from '../square.mjs';
import {gateway} from '../gateway.mjs';
const projectId='demo-kotoriwa';
assert.equal(process.env.GCLOUD_PROJECT,projectId);
assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8387');
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:9399');
const app=initializeApp({projectId}),db=getFirestore(app);
let time=Date.parse('2026-12-25T16:05:00+09:00');
const now=()=>time;
const email='u'+randomUUID()+'@example.invalid',user={uid:randomUUID(),email,authTime:now()};
const tickets=[];
const service=makeService(db,{create:async()=>123,enter:async()=>{
 tickets.push(now());
 return {href:'https://provider.invalid/sso/login?ticket=fixture',expiresAt:now()+60000};
}},now);
const orders=new Map(),pay=new Map();
const request=async(url,init)=>{
 const id=url.split('/').at(-1);
 if(init.method==='POST'){
  const {idempotency_key:k,order}=JSON.parse(init.body);
  if(!orders.has(k))orders.set(k,{id:'L'+orders.size,order_id:'S'+orders.size,url:'https://square.link/u/'+orders.size,total:order.line_items[0].base_price_money});
  return Response.json({payment_link:orders.get(k)});
 }
 if(url.includes('/orders/'))return Response.json({order:{id,location_id:'shop',state:'OPEN',tenders:[]}});
 if(url.includes('/payments/'))return Response.json({payment:pay.get(id)});
 throw Error('Unrecognized offline service');
};
const shop=square(db,{mode:'sandbox',merchant:'M',location:'shop',site:'https://demo-kotoriwa.web.app',token:'fixture'},now,request);
async function settle(index,refund=0){
 const order=[...orders.values()][index],id='P'+index;
 pay.set(id,{id,location_id:'shop',order_id:order.order_id,status:'COMPLETED',amount_money:order.total,
   created_at:pay.get(id)?.created_at??new Date(time).toISOString(),updated_at:new Date(time+refund).toISOString(),
   ...(refund?{refunded_money:{amount:refund,currency:'JPY'}}:{})});
 return shop.notify({merchant_id:'M',type:'payment.updated',data:{object:{payment:{id}}}});
}
const shared=()=>gateway({db,service,auth:{verifyIdToken:async()=>({...user,email_verified:true,auth_time:now()/1000})},checkout:()=>shop,now});
const call=(action,data={})=>shared()({token:'local-only',action,data});
try{
 await service.profile(user,{register:true,name:'Demo',nick:'Test'});
 const first={period:'2026-12',duration:3,accept:true};
 await assert.rejects(call('squareCheckout',{...first,totalJPY:1}),/ACTION/);
 await assert.rejects(call('squareCheckout',{...first,accept:false}),/ACTION/);
 await assert.rejects(call('study',{acceptSharing:true}),/DENIED/);
 const d=await Promise.all([call('squareCheckout',first),call('squareCheckout',first)]);
 assert.equal(d[0].url,d[1].url);assert.equal(orders.size,1);
 assert.equal((await call('profile',{audience:'learner'})).windows.length,0);
 await Promise.all([settle(0),settle(0)]);
 assert.equal((await call('profile')).paidThrough,'2027-02');
 const view=await call('profile',{audience:'learner'});
 assert.equal(view.windows.length,2);assert.equal(view.paidThrough,undefined);
 assert.equal(view.order,undefined);
 assert.ok((await call('study',{acceptSharing:true})).href);
 console.log('Double submit, duplicate webhooks, membership and SSO OK.');
 const both=await Promise.allSettled([3,6].map(duration=>call('squareCheckout',{period:'2027-03',duration,accept:true})));
 assert.equal(both.filter(r=>r.status==='fulfilled').length,1);
 assert.equal(both.find(r=>r.status==='rejected').reason.message,'OVERLAP');
 assert.equal(orders.size,2);
 const start=await call('profile',{reconcile:'2027-03'});
 assert.equal(start.pendingPeriod,'2027-03');assert.equal(start.paidThrough,'2027-02');
 await settle(1);
 const size=both.find(r=>r.status==='fulfilled').value.duration;
 const p=await call('profile',{reconcile:'2027-03'});
 assert.equal(p.paidThrough,size===3?'2027-05':'2027-08');
 assert.equal((await call('orders')).items.length,2);
 await settle(1,size*1000);
 assert.equal((await call('profile')).paidThrough,'2027-02');
 time+=15000;assert.ok((await call('study')).href);
 await settle(0,3000);
 assert.equal((await call('profile',{audience:'learner'})).windows.length,0);
 time+=15000;await assert.rejects(call('study'),/DENIED/);
 console.log('Racing prepaid extensions, refund isolation and subsequent learning denial OK.');
 assert.equal((await call('profile')).billingMode,'sandbox');
 assert.equal((await call('profile',{audience:'learner'})).billingMode,undefined);
 const batch=db.batch();
 for(let n=0;n<14;n++)batch.set(db.doc('memberships/'+user.uid+'/history/2026-12.1799999999999.T'+String(n).padStart(2,'0')),{
  period:'2026-12',orderId:'T'+n,amountJPY:1000,state:'cancelled'
 });
 batch.update(db.doc('profiles/'+user.uid),{hasOrderHistory:true});await batch.commit();
 const seen=[];
 let before;
 do{
   const page=await call('orders',before?{before}:{});
   seen.push(...page.items.map(r=>r.ref));before=page.before;
   assert.ok(seen.length<30);
 }while(before);
 assert.equal(seen.length,16);
 assert.equal(new Set(seen).size,16);
 assert.equal(seen[0],'P1');assert.equal(seen[1],'P0');
 console.log('Archive cursor and mixed monthly payments in Firestore OK.');
 const {default:journey}=await import('../../qa/checkout-journey.cjs');
 // Independent synthetic user and clock for the noon checkout scenario.
 time=Date.parse('2026-12-25T11:58:59+09:00');
 await journey({gateway,db,service,shop,now,orders,settle,tickets,advance:ms=>{time+=ms}});

 // R2 ledger probe. Keep the pre-existing browser journey and order indices untouched.
 {
  const {receipt}=await import('../access.mjs');
  async function actor(){
   const uid=randomUUID(),who={uid,email:uid+'@example.invalid',authTime:now()};
   await service.profile(who,{register:true,name:'Demo',nick:'Tests'});
   const invoke=gateway({db,service,auth:{verifyIdToken:async()=>({...who,email_verified:true,auth_time:now()/1000})},
      checkout:()=>shop,now});
   const call=(action,data={})=>invoke({action,data,token:'local-only'});
   const months=db.collection('memberships/'+uid+'/months');
   return {uid,months,call,read:async p=>(await months.doc(p).get()).data(),
    buy:(period,duration=1)=>call('squareCheckout',{period,duration,accept:true})};
  }
  time=Date.parse('2026-12-25T12:00:00+09:00');
  const race=await actor(),prior=orders.size;
  assert.equal((await race.months.get()).size,0);
  const submissions=await Promise.allSettled([3,6].map(n=>race.buy('2026-12',n)));
  const winners=submissions.filter(x=>x.status==='fulfilled');
  assert.equal(winners.length,1);
  assert.equal(submissions.find(x=>x.status==='rejected').reason.message,'OVERLAP');
  assert.equal(orders.size,prior+1);
  const span=winners[0].value.duration;
  const reserved=(await race.months.get()).docs.map(x=>x.data());
  assert.ok(span===3||span===6);
  assert.deepEqual(reserved.map(x=>x.period).sort(),['2026-12','2027-01','2027-02','2027-03','2027-04','2027-05'].slice(0,span));
  assert.equal(new Set(reserved.map(x=>x.key)).size,1);
  assert.ok(reserved.every(x=>x.state==='squarePending' && x.duration===span &&
    x.squareOrder===[...orders.values()][prior].order_id && !receipt(x,time)));
  console.log('CASE SQ-05 first concurrent orders 3 vs 6, winner months',span,'one checkout, no orphan reservations');

  time=Date.parse('2026-12-31T23:59:00+09:00');
  const late=await actor(),pos=orders.size;
  await late.buy('2026-12');
  const oid=(await late.read('2026-12')).squareOrder;
  assert.equal(oid,[...orders.values()][pos].order_id);
  time=Date.parse('2027-01-01T00:01:00+09:00');
  await settle(pos);
  const dec=await late.read('2026-12'),jan=await late.read('2027-01');
  const stored=(await db.doc('squareOrders/'+oid).get()).data();
  assert.equal(stored.uid,late.uid);assert.equal(stored.state,'review');
  assert.equal(stored.paymentId,dec.orderId);assert.equal(dec.orderId,'P'+pos);
  assert.equal(dec.state,'review');assert.equal(dec.paymentVerified,false);
  assert.equal(dec.paidAt.toMillis(),time);assert.equal(receipt(dec,time-120000),null);
  assert.equal(jan,undefined);assert.equal(receipt(jan,time),null);
  assert.equal((await late.call('profile',{audience:'learner'})).windows.length,0);
  console.log('CASE SQ-19 same December order paid January 1 00:01 JST, review, neither month entitled');

  time=Date.parse('2027-01-02T12:00:00+09:00');
  const gap=await actor();
  await gap.buy('2027-01');await settle(orders.size-1);
  const feb=Date.parse('2027-02-01T00:00:00+09:00');
  const old=await gap.read('2027-01');
  assert.ok(receipt(old,feb-1));assert.equal(receipt(old,feb),null);
  time=Date.parse('2027-03-15T12:00:00+09:00');
  assert.equal((await gap.call('profile',{audience:'learner'})).windows.length,0);
  const renewal=await gap.buy('2027-03');assert.equal(renewal.totalJPY,1000);
  await settle(orders.size-1);
  const march=await gap.read('2027-03'),apr=Date.parse('2027-04-01T00:00:00+09:00');
  assert.equal(await gap.read('2027-02'),undefined);assert.equal(await gap.read('2027-04'),undefined);
  assert.equal(receipt(march,time-1),null);assert.equal(receipt(march,time).start,time);
  assert.ok(receipt(march,apr-1));assert.equal(receipt(march,apr),null);
  assert.equal((await gap.call('profile')).paidThrough,'2027-03');
  console.log('CASE W02-22 January expiry, February gap, March 15 noon JST through month end only, JPY 1000');

  const list=await actor(),batch=db.batch();
  const history=db.collection('memberships/'+list.uid+'/history');
  batch.update(db.doc('profiles/'+list.uid),{hasOrderHistory:true});
  batch.set(list.months.doc('2027-03'),{period:'2027-03',orderId:'Now',duration:1,amountJPY:1000,state:'paid'});
  const expected=['Now'];
  for(let n=1;n<=12;n++){
   const month=new Date(Date.UTC(2027,2-n,1)).toISOString().slice(0,7);
   const orderId='Past'+n;expected.push(orderId);
   batch.set(history.doc(month+'.1700000000000.'+orderId),{period:month,orderId,duration:1,amountJPY:1000,state:'refunded'});
  }
  await batch.commit();
  const a=await list.call('orders');assert.ok(a.before);assert.equal(a.items.length,12);
  const b=await list.call('orders',{before:a.before});assert.equal(b.items.length,1);assert.equal(b.before,null);
  assert.deepEqual([...a.items,...b.items].map(x=>x.ref),expected);
  console.log('CASE W04-04 Firestore current + 12 archived single-month orders, 12+1 ordered unique references (API only)');
 }
}finally{await db.terminate();await deleteApp(app)}
