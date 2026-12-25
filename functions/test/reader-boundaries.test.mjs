// All identifiers and timestamps below are fixtures. No Firestore or network access.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Timestamp } from 'firebase-admin/firestore';
import { makeService, month, billingPaths, configuredTenant } from '../access.mjs';
import { gateway, identity } from '../gateway.mjs';
import { Failure } from '../ippo.mjs';
import { square } from '../square.mjs';

const start=Date.parse('2026-12-31T23:59:58+09:00'),day=86400000;
const origin='https://learning.invalid',uid='reader',email='reader@example.invalid';
const who={uid,email,authTime:start};
const period=month(start), key='memberships/'+uid+'/months/'+period;
const timestamp=ms=>Timestamp.fromMillis(start+ms);
function fixture(){
 const c={now:start,calls:[]};
 const user={email,name:'Reader',nick:'Test',sharingAt:timestamp(-64000),dataConsent:true};
 const binding={providerOrigin:origin,providerStatus:'active',learnerId:11,state:'enabled',email,nextAt:timestamp(2000)};
 const order={state:'paid',period,orderId:'fixture',store:'square',mode:'sandbox',currency:'JPY',
  paymentVerified:true,amountJPY:1000,paidAt:timestamp(-64000)};
 const data=new Map([['profiles/'+uid,user],['ippoBindings/'+uid,binding],[key,order]]);
 const doc=path=>({path,id:path.split('/').at(-1),get exists(){return data.has(path)},
  data:()=>data.get(path),get:async()=>doc(path),
  update:v=>Object.assign(data.get(path),v)});
 const db={doc,getAll:async(...refs)=>refs,runTransaction:fn=>fn({
  getAll:async(...refs)=>refs,get:async ref=>ref,update:(r,v)=>r.update(v),set:(r,v)=>data.set(r.path,v),
  delete:r=>data.delete(r.path),create:(r,v)=>data.set(r.path,v)})};
 const provider={origin,
  courses:async()=>{c.calls.push('list');return [{id:10,parent:null}]},
  detail:async()=>{c.calls.push('detail');return {id:10,children:[],lessons:[]}},
  results:async()=>{c.calls.push('results');return {minutes:5,prediction:null}},
  consent:async(id,value)=>{c.calls.push('consent');return {consent:value}},
  enter:async()=>{c.calls.push('enter');return {expiresAt:c.now+60000}}};
 const clock=()=>c.now;
 const service=makeService(db,provider,clock);
 return {c,user,binding,order,db,provider,service,clock};
}
for(const field of ['name','nick'])test('registration rejects an empty '+field+' without creating an account',async()=>{
 const {db,service}=fixture();
 const input={uid:'newreader',email:'newreader@example.invalid',authTime:start};
 await assert.rejects(service.profile(input,{register:true,name:'Sample',nick:'Sample',[field]:'  　 '}),/PROFILE/);
 assert.equal(db.doc('profiles/newreader').exists,false);
});
test('a suspended learner cannot read study information but can revoke consent',async()=>{
 const {c,binding,user,service}=fixture();binding.providerStatus='suspended';
 await assert.rejects(service.catalog(who),/DENIED|REVIEW|SYNCING/);
 await assert.rejects(service.results(who),/DENIED|REVIEW|SYNCING/);
 assert.deepEqual(c.calls,[]);
 await service.dataConsent(who,false);assert.equal(user.dataConsent,false);
 assert.deepEqual(c.calls,['consent']);
});
test('a refund blocks study while preserving withdrawal and history',async()=>{
 const {c,order,user,service}=fixture();order.revoked=true;order.state='refunded';order.paymentVerified=false;
 assert.equal((await service.profile(who)).accessState,'revoked');
 await assert.rejects(service.catalog(who),/DENIED/);
 await assert.rejects(service.enter(who),/DENIED/);
 await assert.rejects(service.results(who),/DENIED/);
 assert.equal(c.calls.length,0);
 await service.dataConsent(who,false);
 assert.equal(user.dataConsent,false);assert.equal(order.state,'refunded');
});
test('a failed provider withdrawal never falsely reports success',async()=>{
 const {user,service,provider}=fixture();
 provider.consent=async()=>{throw new Failure('UNCERTAIN')};
 await assert.rejects(service.dataConsent(who,false),/UNCERTAIN/);
 assert.equal(user.dataConsent,true);
 provider.consent=async()=>({consent:false});await service.dataConsent(who,false);
 assert.equal(user.dataConsent,false);
});
test('a stale binding must not query learner statistics or change someone else’s sharing',async()=>{
 const {c,binding,service}=fixture();binding.email='previous@example.invalid';
 await assert.rejects(service.results(who),/CONSENT|REVIEW|DENIED|UNBOUND/);
 await assert.rejects(service.dataConsent(who,false),/CONSENT|REVIEW|DENIED|UNBOUND/);
 assert.deepEqual(c.calls,[]);
});
test('statistics revoked during provider lookup cannot be returned',async()=>{
 const {user,provider,service}=fixture();
 provider.results=async()=>{user.dataConsent=false;return {minutes:17,prediction:null}};
 await assert.rejects(service.results(who),/CONSENT|DENIED|REVIEW/);
});
test('previous-month catalogue must not be returned after the JST boundary',async()=>{
 const {c,provider,service}=fixture();
 provider.courses=async()=>{c.now=start+2000;return [{id:10,parent:null}]};
 await assert.rejects(service.catalog(who),/DENIED|EXPIRED|SYNCING|AUTH/);
});
test('ticket cutoff enforces the 30-day ceiling including one-second safety margin',async()=>{
 for(const remaining of [0,1000,1001]){
  const {service}=fixture();
  const request=service.enter({...who,authTime:start-30*day+remaining});
  if(remaining<=0)await assert.rejects(request,/EXPIRED|AUTH/);
  else assert.equal((await request).until,start+remaining);
 }
});
test('a stale login is never revived by a refresh, a recent login may be renewed',async()=>{
 const {service,db,clock}=fixture();
 let age=30*day;
 const auth={verifyIdToken:async()=>({uid,email,email_verified:true,auth_time:(start-age)/1000})};
 const identity={renew:async()=>({idToken:'sample',refreshToken:'fixture'})};
 const call=gateway({db,service,auth,identity,burst:()=>{},now:clock});
 const refresh=()=>call({action:'profile',data:{audience:'learner',refreshToken:'fixture'}});
 await assert.rejects(refresh(),/AUTH/);
 age-=1000;
 const valid=await refresh();
 assert.equal(valid.windows.length,1);assert.equal(valid.windows[0].end,start+2000);
 assert.equal('order' in valid,false);
});
test('access cannot be created by a paid order that still needs verification',async()=>{
 const {service,order,c}=fixture();order.paymentVerified=false;
 const result=await service.profile(who);
 assert.equal(result.order,null);
 await assert.rejects(service.enter(who),/DENIED/);assert.deepEqual(c.calls,[]);
});
for(const state of ['refunded','review'])test('portal refresh identifies a '+state+' checkout without a new charge',async()=>{
 const {db,clock,order}=fixture();
 Object.assign(order,{state,revoked:true,paymentVerified:false});
 const cfg={mode:'sandbox',token:'fixture',merchant:'demo',location:'shop',site:'https://demo.web.app'};
 const backend=square(db,cfg,clock,async()=>assert.fail('terminal state must be local'));
 assert.equal(await backend.reconcile(who,period),state);
});

test('a restricted course is checked before and after ticket issuance',async()=>{
 const {service,binding,order,provider,c}=fixture();
 binding.scope=order.visibleCourseIds=[10];binding.visible=[10];
 await assert.rejects(service.enter(who,false,20),/COURSE/);
 assert.deepEqual(c.calls,[]);
 provider.enter=async()=>{order.visibleCourseIds=[20];return {expiresAt:start+60000}};
 await assert.rejects(service.enter(who,false,10),/SYNCING|DENIED|COURSE/);
});
test('a renewed assigned seat can open the catalog first, a manual hold cannot',async()=>{
 const {service,user,binding,provider,c}=fixture();
 binding.providerStatus='suspended';
 user.seat={origin,start:timestamp(-1000),end:timestamp(day)};
 provider.setStatus=async(id,event)=>{c.calls.push(event.status);return {status:event.status}};
 const assigned={...who,assigned:true};
 await service.catalog(assigned);
 assert.deepEqual(c.calls,['active','list']);
 binding.state='review';binding.providerStatus='suspended';
 await assert.rejects(service.catalog(assigned),/DENIED|REVIEW/);
 assert.deepEqual(c.calls,['active','list']);
});
test('a provider refusal clears stale consent without overriding a newer choice',async()=>{
 for(const concurrent of [false,true]){
   const {service,user,provider}=fixture();user.dataConsentAt=timestamp(-1000);
   provider.results=async()=>{if(concurrent)user.dataConsentAt=timestamp(1);throw new Failure('CONSENT')};
   await assert.rejects(service.results(who),/CONSENT/);
   assert.equal(user.dataConsent,concurrent);
 }
});
test('identity service outages are distinct from revoked credentials',async()=>{
 for(const status of [401,429,500,503]){
   const api=identity({project:'demo-kotoriwa',key:'fixture',request:async()=>({status,ok:false})});
   await assert.rejects(api.renew('fixture'),status===429?/LIMIT/:status<500?/AUTH/:/UNAVAILABLE/);
 }
 const auth={verifyIdToken:async()=>{throw Object.assign(new Error(),{code:'auth/internal-error'})}};
 await assert.rejects(gateway({auth,burst:()=>{}})({action:'profile',token:'fixture'}),/UNAVAILABLE/);
});
test('live memberships, checkout records and event IDs do not share test storage',()=>{
 const old=process.env.KOTORIWA_BILLING_MODE;
 try{
  process.env.KOTORIWA_BILLING_MODE='sandbox';const a=billingPaths('kotoriwa-staging');
  process.env.KOTORIWA_BILLING_MODE='production';const b=billingPaths('kotoriwa-staging');
  for(const name of ['months','orders','payments']) assert.notEqual(a[name],b[name]);
 } finally {if(old===undefined)delete process.env.KOTORIWA_BILLING_MODE;else process.env.KOTORIWA_BILLING_MODE=old}
});

test('an on-demand directory fetch sees a refund or scope change, cache hits stay cheap',async()=>{
 for(const scenario of ['refund','scope','cached']){
  const {order,provider,service,db}=fixture();
  let reads=0;const doc=db.doc;
  db.doc=path=>{const ref=doc(path);return {...ref,get:async()=>{reads++;return ref}}};
  provider.courses=async fetched=>{
    if(scenario!=='cached')fetched();
    if(scenario==='refund')order.revoked=true;
    if(scenario==='scope')order.visibleCourseIds=[200];
    return [{id:10,parent:null}];
  };
  if(scenario==='cached')assert.equal((await service.catalog(who)).courses.length,1);
  else await assert.rejects(service.catalog(who),scenario==='refund'?/DENIED/:/SYNCING/);
  assert.equal(reads,scenario==='cached'?0:1);
 }
});
test('same IPPO hostname with a new tenant cannot reuse the previous assignment or pending deletion',async()=>{
 const {db,provider,binding,clock,c}=fixture();
 const other=makeService(db,{...provider,tenant:'live-default'},clock);
 await assert.rejects(other.enter(who),/REVIEW/);
 await assert.rejects(other.results(who),/REVIEW/);
 await assert.rejects(other.close(who,()=>{}),/REVIEW/);
 await assert.rejects(other.changed(uid,start),/REVIEW/);
 assert.deepEqual(c.calls,[]);
 binding.providerTenant='live-default';
 assert.equal((await other.results(who)).results.minutes,5);
 const old=process.env.KOTORIWA_BILLING_MODE;
 try{
  process.env.KOTORIWA_BILLING_MODE='sandbox';
  const first=configuredTenant('kotoriwa-staging','shared');
  process.env.KOTORIWA_BILLING_MODE='production';
  assert.notEqual(first,configuredTenant('kotoriwa-staging','shared'));
  assert.ok(configuredTenant('kotoriwa-staging',''));
  assert.throws(()=>configuredTenant('kotoriwa-staging','bad/site'),/CONFIG/);
 } finally {if(old===undefined)delete process.env.KOTORIWA_BILLING_MODE;else process.env.KOTORIWA_BILLING_MODE=old}
});


// Acceptance boundaries for the shared-login service and the course handoff.
for(const elapsed of [9999,10000]){
 test('D05 ticket cooldown '+elapsed+' ms',async()=>{
   const {binding,service,c}=fixture();
   binding.lastAttempt=timestamp(-elapsed);
   const req=service.enter(who);
   if(elapsed<10000)await assert.rejects(req,/LIMIT/);else await req;
   assert.equal(c.calls.filter(x=>x==='enter').length,elapsed===9999?0:1);
 });
}
test('D05-09 ticket with exactly 1000 ms remaining',async()=>{
 const {service,provider,c}=fixture();
 provider.enter=async()=>({expiresAt:c.now+1000});
 await assert.rejects(service.enter(who),/EXPIRED/);
});
test('D05-12 refunded order never reaches provider',async()=>{
 const {service,order,c}=fixture();order.state='refunded';
 await assert.rejects(service.enter(who),/DENIED/);
 assert.deepEqual(c.calls,[]);
});
test('D05-14 missing approval does not provision',async()=>{
 const {service,user,provider,c}=fixture();delete user.sharingAt;
 provider.create=async()=>{c.calls.push('create');return {id:3}};
 await assert.rejects(service.enter(who),/CONSENT|DENIED/);assert.deepEqual(c.calls,[]);
});
test('A02-12 W01-20 wrong verified recipient rejected on both surfaces',async()=>{
 const {db,service,clock}=fixture();let reads=0;
 const go=gateway({db,service:{...service,profile:async()=>{reads++}},now:clock,burst:()=>{},
 auth:{verifyIdToken:async()=>({uid,email,email_verified:true,auth_time:start/1000})},identity:{verify:async()=>({idToken:'demo'})}});
 for(const audience of [undefined,'learner']){
   await assert.rejects(go({action:'verify',data:{audience,email:'mismatch@example.invalid',code:'sample'}}),/AUTH/);
 }
 await assert.rejects(go({action:'verify',data:{register:true,name:'Name',nick:'Nick',email:'mismatch@example.invalid',code:'sample'}}),/AUTH/);
 assert.equal(reads,0);
});
test('A04-15 anonymous access never calls protected APIs',async()=>{
 const {db,service,clock,c}=fixture();const go=gateway({db,service,now:clock});
 for(const action of ['study','courses','course','results','dataConsent','orders','squareCheckout','close','profile']){
  await assert.rejects(go({action,data:{}}),/AUTH/);
 }
 assert.deepEqual(c.calls,[]);
});
test('A07-07 other tenant and A07-08 exact minute limit reset',async()=>{
 const {db,service,c,clock}=fixture();let attempts=0;
 const go=gateway({db,service,now:clock,studyOrigin:origin,studyTenant:'current',
 auth:{verifyIdToken:async()=>({uid,email,email_verified:true,auth_time:start/1000,kwSeat:{uid,email,origin,tenant:'prior'},firebase:{sign_in_provider:'password'}})},
 identity:{password:async()=>{attempts++;return {idToken:'demo'}}}});
 const req=()=>go({action:'password',ip:'local',data:{email,password:'example',audience:'learner'}});
 for(let i=0;i<5;i++)await assert.rejects(req(),/AUTH/);
 await assert.rejects(req(),/LIMIT/);assert.equal(attempts,5);
 c.now+=60000;
 await assert.rejects(req(),/AUTH/);assert.equal(attempts,6);
});
