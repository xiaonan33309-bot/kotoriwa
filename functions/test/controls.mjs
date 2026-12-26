// No live services: a real emulator database, fake identities, no outbound HTTP traffic.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createServer} from 'node:http';
import {getFirestore,Timestamp} from 'firebase-admin/firestore';
import {getApp,deleteApp} from 'firebase-admin/app';
import {makeService} from '../access.mjs';
import {Failure} from '../ippo.mjs';
import {gateway} from '../gateway.mjs';
import {CronExpressionParser} from 'cron-parser';
assert.equal(process.env.GCLOUD_PROJECT,'demo-kotoriwa');
assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8387');
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:9399');
const enabled=process.argv[2]==='on';
Object.assign(process.env,{KOTORIWA_ENABLE_SQUARE:String(enabled),
 KOTORIWA_GATEWAY_ACCOUNT:'gateway@example.invalid',KOTORIWA_SYNC_ACCOUNT:'scheduled@example.invalid',
 SQUARE_SIGNATURE_KEY:'test-fixture',SQUARE_NOTIFICATION_URL:'https://fake.invalid/square/webhook'});
const {kotoriwa,midnightIppo}=await import('../index.mjs');
const db=getFirestore();
let time=Date.parse('2027-01-31T23:59:00+09:00');
const convert=t=>Timestamp.fromMillis(t);
const next=Date.parse('2027-02-01T00:00:00+09:00');
const record=id=>({state:'paid',period:'2027-01',orderId:id,store:'square',mode:'sandbox',amountJPY:1000,
 currency:'JPY',paymentVerified:true,paidAt:convert(time-60000),squareLink:'not-for-display',token:'not-for-display'});
const member=async id=>{
 const uid=randomUUID(),email=uid+'@example.invalid';
 const who={uid,email,authTime:time};
 const month=db.doc('memberships/'+uid+'/months/2027-01');
 await db.doc('profiles/'+uid).set({email,name:'Example',nick:'Offline'});
 await month.set(record(id));
 return {who,month};
};
const requests=[],sent=[],deleted=[];
const original=globalThis.fetch;
globalThis.fetch=(url,opts)=>{
 if(!String(url).startsWith('http://127.0.0.1:')){requests.push('rejected');throw Error('External access blocked')}
 return original(url,opts);
};
const service=makeService(db,{
  changes:async()=>({learners:[],cursor:null}),
  setStatus:async(id,ev)=>{sent.push(ev.status);return {status:ev.status}}
},()=>time,async id=>deleted.push(id));
const authFor=who=>({verifyIdToken:async()=>({...who,email_verified:true,auth_time:who.authTime/1000})});
const invoke=who=>{
 const gate=gateway({db,service,auth:authFor(who),now:()=>time});
 return (action,data={})=>gate({action,data,token:'demo'});
};
// An independently held IPPO row survives the lost HTTP response. The only
// client operation in each scenario is the original, consented study request.
async function lostCreation(kind,index){
 const T=Date.parse('2027-01-01T00:00:00+09:00');
 let now=T-70*60000;
 const uid=randomUUID(),email=uid+'@example.invalid',who={uid,email,authTime:now};
 const profile=db.doc('profiles/'+uid),link=db.doc('ippoBindings/'+uid);
 const month=db.doc('memberships/'+uid+'/months/2026-12');
 const readLink=async()=>(await link.get()).data();
 await profile.set({email,name:'Example',nick:'Offline'});
 await month.set({...record('offline-'+index),period:'2026-12',paidAt:convert(now-60000)});
 const origin='https://provider.invalid',tenant='offline-'+randomUUID(),id=730000+index*10;
 const calls={create:0,tickets:0,remove:0,courses:0,changes:0};
 const events=[];
 let remote,duplicateRead=false;
 const provider={
  origin,tenant,
  async create(p){
   calls.create++;
   if(!remote)remote={id,externalId:p.externalId,status:'active',at:now};
   throw new Failure('UNCERTAIN');
  },
  async enter(){calls.tickets++;throw new Failure('UNCERTAIN')},
  async remove(){calls.remove++},
  async setCourses(){calls.courses++;return []},
  async changes(since,cursor){
   calls.changes++;
   if(remote.at<since || (kind==='late-listing' && now<T))return {learners:[],cursor:null};
   const row={...remote};
   if(kind==='wrong-external')row.externalId='unrelated';
   if(kind==='ambiguous'){
    if(!cursor)return {learners:[row],cursor:'second'};
    assert.equal(cursor,'second');duplicateRead=true;row.id=id+1;
   }
   return {learners:[row],cursor:null};
  },
  async setStatus(target,event){
   events.push({id:target,status:event.status,at:now});
   remote={...remote,status:event.status,at:now,lastEvent:event.eventId};
   return {status:event.status};
  }
 };
 const owner=makeService(db,provider,()=>now);
 await assert.rejects(owner.enter(who,true),e=>e instanceof Failure&&e.message==='SYNCING');
 const lost=await readLink();
 assert.equal(lost.state,'retry');assert.ok(!lost.learnerId);
 assert.ok(remote.externalId&&lost.externalId===remote.externalId&&lost.providerTenant===tenant);
 assert.equal(remote.status,'active');
 assert.deepEqual(calls,{create:1,tickets:0,remove:0,courses:0,changes:0});
 const work=kind==='wrong-tenant'?makeService(db,{...provider,tenant:'other-'+randomUUID()},()=>now):owner;
 const expire=kind==='expired-claim',manual=kind==='manual-hold'||kind==='other-event';
 const success=expire||kind==='refund-month-end'||kind==='refund-midnight'||kind==='late-listing';
 if(expire){
  // Simulate process loss before the retry flag was persisted. The original
  // claim time and the provider's accepted external ID remain unchanged.
  await link.update({state:'syncing'});
 }
 if(kind==='claimed'){
  await db.doc('ippoBindings/'+randomUUID()).set({providerOrigin:origin,providerTenant:tenant,
   state:'enabled',learnerId:id,externalId:'other-owner',providerStatus:'active',nextAt:null});
 }
 now=T-20*60000;
 if(manual)remote={...remote,status:'suspended',at:now};
 if(kind==='other-event'){
  await link.update({state:'enabled',learnerId:id,providerStatus:'suspended',lastEvent:'ours',nextAt:null});
  remote.lastEvent='manual';
 }
 if(!expire&&!manual){
  await month.update({state:'refunded',revoked:true});
  await owner.changed(uid,now);
  assert.equal(calls.changes,0);assert.deepEqual(events,[]);
 }
 assert.equal(calls.create,1);assert.equal(calls.tickets,0);
 now=T-60000;
 if(kind!=='refund-midnight'){
  await work.monthEnd();
  if(kind==='late-listing'){
   const missing=await readLink();
   assert.equal(missing.lookupSince.toMillis(),lost.claimedAt.toMillis());
   assert.ok(!missing.learnerId && missing.needsReview);
  }
  assert.deepEqual(events,kind==='refund-month-end'?[{id,status:'suspended',at:now}]:[]);
  if(kind==='refund-month-end'){
   assert.equal((await readLink()).learnerId,id);assert.ok(calls.changes>0);
  }
 }
 now=T;
 await work.midnight();
 const first=await readLink();
 if(kind==='other-event'){
  assert.equal(first.state,'review');
  await db.doc('memberships/'+uid+'/months/2027-01').set({...record('new-'+index),period:'2027-01',paidAt:convert(now)});
  await owner.changed(uid,now);
 }
 const expected=success?[{id,status:'suspended',at:kind==='refund-month-end'?T-60000:T}]:[];
 assert.deepEqual(events,expected);
 assert.ok(calls.changes>0);
 if(kind==='ambiguous')assert.ok(duplicateRead);
 if(success){
  assert.equal(first.learnerId,id);assert.equal(first.providerStatus,'suspended');
  assert.ok(first.externalId===remote.externalId&&first.providerTenant===tenant);
 }else if(!manual)assert.ok(!first.learnerId);
 // Re-deliver the scheduler event without another login or handoff.
 now=T+60000;
 await work.midnight();
 assert.deepEqual(events,expected);
 const after=await readLink();
 if(success)assert.equal(after.learnerId,id);
 else if(!manual)assert.ok(!after.learnerId);
 assert.equal(remote.status,success||manual?'suspended':'active');
 assert.deepEqual([calls.create,calls.tickets,calls.remove,calls.courses],[1,0,0,0]);
 assert.deepEqual(requests,[]);
 console.log('CASE B08 lost-create',kind,'create=1 tickets=0 deletes=0 statusChanges='+events.length,
  success?'original learner suspended once':'no remote mutation','scheduler replay OK');
}
try{
 const a=await member('mine'), b=await member('different');
 const read=async ref=>(await ref.get()).data();
 const call=invoke(a.who);
 const before=await read(a.month);
 const http=createServer((req,res)=>{
  req.path='/square/webhook';req.is=()=>true;req.get=k=>req.headers[k];
  req.rawBody=Buffer.from('{}');req.body={};
  res.set=(k,v)=>{res.setHeader(k,v);return res};res.status=n=>{res.statusCode=n;return res};
  kotoriwa(req,res);
 });
 await new Promise(resolve=>http.listen(0,'127.0.0.1',resolve));
 try{
  const r=await fetch('http://127.0.0.1:'+http.address().port+'/square/webhook',{method:'POST',body:'{}',
     headers:{'x-square-hmacsha256-signature':'invalid-fixture'},signal:AbortSignal.timeout(3000)});
  assert.equal(r.status,enabled?403:503);
  assert.deepEqual(await read(a.month),before);assert.deepEqual(requests,[]);
  console.log('CASE '+(enabled?'SQ-11':'SQ-31')+' HTTP '+r.status+', unchanged Firestore record, external fetches=0');
 }finally{http.close()}
 if(!enabled){
  const c=await member('unused');
  await c.month.delete();
  await assert.rejects(invoke(c.who)('squareCheckout',{period:'2027-01',duration:3,accept:true}),/DISABLED/);
  assert.deepEqual(requests,[]);assert.equal((await c.month.parent.get()).size,0);
  console.log('CASE SQ-30 DISABLED, external fetches=0, reservations=0');
  const own=await call('orders',{uid:b.who.uid});
  assert.deepEqual(own.items.map(x=>x.ref),['mine']);
  assert.deepEqual(Object.keys(own.items[0]).sort(),['duration','period','ref','state','timestamp','yen']);
  assert.deepEqual((await invoke(b.who)('orders')).items.map(x=>x.ref),['different']);
  console.log('CASE OP-02 two Firestore profiles restricted to separate receipts, six safe fields');
  const binding=db.doc('ippoBindings/'+b.who.uid);
  await b.month.update({revoked:true});
  await binding.set({state:'enabled',learnerId:72,email:b.who.email,providerStatus:'suspended',
   pending:{eventId:'old',status:'active',changeStatus:true,occurredAt:time-3000}});
  await service.changed(b.who.uid,time-1000);
  assert.deepEqual(sent,['suspended']);
  console.log('CASE OP-09 revoked during activation retry, Firestore only suspension sent');
  await binding.delete();
  const job=midnightIppo.__endpoint;
  const readSA=e=>{
   const v=e.serviceAccountEmail??e.serviceAccount;
   if(typeof v?.value==='function')return v.value();
   const n=v?.name??String(v).match(/KOTORIWA_(GATEWAY|SYNC)_ACCOUNT/)?.[0];
   return n?process.env[n]:v;
  };
  assert.equal(readSA(job),'scheduled@example.invalid');
  assert.equal(readSA(kotoriwa.__endpoint),'gateway@example.invalid');
  assert.ok(job.scheduleTrigger&&!job.httpsTrigger);
  for(const key of ['midnight','removePending','deleteUsers','midnightIppo','monthEnd'])await assert.rejects(call(key),/ACTION/);
  assert.deepEqual(deleted,[]);
  const person=await member('archived');
  await db.doc('profiles/'+person.who.uid).update({blocked:true,closure:'lock'});
  await db.doc('closureRequests/'+person.who.uid).set({authPending:true,providerPending:false,requestId:'lock'});
  const schedule=job.scheduleTrigger;
  const clock=CronExpressionParser.parse(schedule.schedule,{tz:schedule.timeZone,currentDate:new Date(time)});
  const first=clock.next().getTime(),second=clock.next().getTime();
  assert.equal(first,next);assert.equal(second,first+23*3600000);
  assert.equal(clock.next().getTime(),first+86400000);
  assert.ok((await service.profile(a.who)).order);
  let starts=0;
  for(let t=time;t<=next+60000;t+=60000){
   time=t;
   if(time===first){starts++;await service.midnight()}
  }
  assert.equal(starts,1);
  assert.deepEqual(deleted,[person.who.uid]);
  assert.equal((await read(db.doc('closureRequests/'+person.who.uid))).authPending,false);
  console.log('CASE OP-13 source schedule simulated 23:59 to 00:01 JST, exactly 1 run at 00:00');
  console.log('CASE OP-14 separate runtime identities, no HTTP scheduler export, 5 public commands rejected, private retry=1 (offline; no live IAM)');
  assert.deepEqual(await read(a.month),before);
  assert.equal((await a.month.parent.get()).size,1);assert.deepEqual(requests,[]);
  assert.ok(!(await service.profile(a.who)).order);
  console.log('CASE W02-15 January expired, zero renewals or new payments at simulated February midnight');
  const losses=['refund-month-end','refund-midnight','expired-claim','wrong-external',
   'wrong-tenant','ambiguous','claimed','manual-hold','late-listing','other-event'];
  for(const [i,kind] of losses.entries())await lostCreation(kind,i);
 }
} catch(e) {
 const line=String(e.stack).match(/controls\.mjs:(\d+)/)?.[1]||'unknown';
 console.log('CASE controls FAIL '+e.name+' line='+line);
 process.exitCode=1;
} finally {globalThis.fetch=original;await db.terminate();await deleteApp(getApp())}
