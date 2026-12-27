import test from 'node:test';
import assert from 'node:assert/strict';
import {Timestamp} from 'firebase-admin/firestore';
import {gateway,learningView} from '../gateway.mjs';
import {ippo,Failure} from '../ippo.mjs';
import {makeService,receipt,month,trackedKey} from '../access.mjs';
import {square} from '../square.mjs';
import {lifecycle} from '../lifecycle.mjs';

const clock=Date.parse('2026-12-31T23:58:00+09:00');
const boundary=clock+120000;
const who={uid:'fixture',email:'actor@example.invalid',authTime:clock};
const current='memberships/fixture/months/2026-12';
const record=(period='2026-12')=>({state:'paid',period,orderId:'example',store:'square',mode:'sandbox',amountJPY:1000,
  currency:'JPY',paymentVerified:true,paidAt:Timestamp.fromMillis(clock-1000)});

function fixture(){
  const rows=new Map([['profiles/fixture',{name:'Demo',nick:'Demo',email:who.email,sharingAt:Timestamp.fromMillis(clock-1000)}]]);
  const doc=path=>({path,id:path.split('/').at(-1),data:()=>rows.get(path),get:async()=>doc(path),
    get exists(){return rows.has(path)},update:v=>rows.set(path,{...rows.get(path),...v})});
  const db={doc,getAll:async(...refs)=>refs,runTransaction:f=>f({getAll:async(...refs)=>refs,get:async r=>r,
    update:(r,v)=>r.update(v),set:(r,v)=>rows.set(r.path,v),delete:r=>rows.delete(r.path),create:(r,v)=>rows.set(r.path,v)}),
    collection:name=>{
      let found=[...rows.keys()].filter(k=>k.startsWith(name+'/')).map(doc).sort((a,b)=>a.id>b.id?-1:1);
      return {orderBy(){return this},startAfter(period,key){found=found.filter(d=>d.id<(key||period));return this},
        limit(n){found=found.slice(0,n);return this},get:async()=>({docs:found,size:found.length})};
    }};
  const gate=service=>gateway({db,service,burst:()=>{},auth:{verifyIdToken:async()=>({...who,email_verified:true,auth_time:clock/1000})},
    identity:{remove:async()=>{}},now:()=>clock});
  return {db,rows,gate};
}

test('close accepts old learner requests and the corrected payload, never a caller-supplied identity',async()=>{
  for(const audience of [undefined,'learner']){
    const {db,gate,rows}=fixture();
    const call=gate(makeService(db,{},()=>clock));
    const close=d=>call({action:'close',data:{confirm:'DELETE',...d},token:'fixture'});
    await assert.rejects(close({uid:'other'}),/ACTION/);
    await assert.rejects(close({audience:'portal'}),/ACTION/);
    const r=await close(audience?{audience}:{});
    assert.ok(r.requestId&&!r.authPending&&!r.providerPending);
    assert.equal(rows.get('profiles/fixture').blocked,true);
  }
});
test('production and sandbox memberships never mix',()=>{
  const value=record();
  assert.ok(receipt(value,clock,'demo-kotoriwa'));
  assert.equal(receipt(value,clock,'kotoriwa-production'),null);
  value.mode='production';
  assert.equal(receipt(value,clock,'kotoriwa-staging'),null);
  assert.ok(receipt(value,clock,'kotoriwa-production'));
  assert.equal(receipt({...value,mode:undefined},clock,'kotoriwa-production'),null);
  assert.equal(receipt({...value,store:'apple',amountJPY:2000},clock,'kotoriwa-production'),null);
});
test('extend only across a verified contiguous month with the same scope',async()=>{
  for(const state of ['paid','refund','changed','missing']){
    const {db,rows}=fixture();
    rows.set(current,record());
    rows.get('profiles/fixture').nextPeriod='2027-01';
    if(state!=='missing')rows.set('memberships/fixture/months/2027-01',
      {...record('2027-01'),revoked:state==='refund',visibleCourseIds:state==='changed'?[3]:null});
    const s=makeService(db,{create:async()=>({id:7}),enter:async()=>({expiresAt:clock+60000})},()=>clock);
    const entry=await s.enter(who,true);
    assert.equal(entry.until,state==='paid'?clock+30*86400000:boundary);
  }
});
function januarySession(year=2027) {
  const {db,rows}=fixture();
  const time=Date.parse(year+'-01-31T12:00:00+09:00');
  const feb=Date.parse(year+'-02-01T00:00:00+09:00');
  const mar=Date.parse(year+'-03-01T00:00:00+09:00');
  const account=rows.get('profiles/fixture');
  account[trackedKey()]=year+'-03';
  const ref=m=>'memberships/fixture/months/'+year+'-0'+m;
  for(const n of [1,2,3])rows.set(ref(n),{...record(year+'-0'+n),paidAt:Timestamp.fromMillis(time-1000)});
  const person={...who,authTime:time};
  const link='ippoBindings/fixture';
  const origin='https://course.invalid';
  rows.set(link,{email:person.email,providerOrigin:origin,providerTenant:'site-test',
    learnerId:1,providerStatus:'active',state:'enabled'});
  const calls=[];
  const run=db.runTransaction,doc=db.doc;
  db.runTransaction=fn=>run(tx=>fn({...tx,getAll:async(...refs)=>{
    calls.push(refs.map(r=>r.path));
    return tx.getAll(...refs);
  }}));
  db.doc=path=>({...doc(path),get:async()=>{calls.push([path]);return doc(path)}});
  const provider={origin,tenant:'site-test',enter:async()=>({expiresAt:time+60000})};
  const service=makeService(db,provider,()=>time);
  const windows=async()=>learningView(await service.profile(person,{},false)).windows;
  return {time,feb,mar,rows,ref,account,link,person,windows,service,db,provider,
    thirdReads:()=>calls.filter(paths=>paths.includes(ref(3)))};
}
test('F01 short February keeps a paid session until its original 30-day limit',async()=>{
  for(const year of [2027,2028]){
    const f=januarySession(year);
    const end=f.time+30*86400000;
    assert.equal((end-f.mar)/3600000,year===2027?36:12);
    const windows=await f.windows();
    assert.equal(windows.length,3);
    assert.deepEqual(windows[2],{start:f.mar,end});
    assert.deepEqual(f.thirdReads(),[[f.ref(3),f.link]]);
    assert.equal((await f.service.enter(f.person)).until,end);
    assert.deepEqual(f.thirdReads(),[[f.ref(3),f.link],[f.ref(3)]]);
    const portal=await f.service.profile(f.person);
    assert.equal(portal.paidThrough,year+'-03');
    assert.equal(portal.extraWindow,undefined);
  }
});
test('F01 no third lookup at the exact limit or without a paid-month hint',async()=>{
  for(const kind of ['limit','hint','interrupted']){
    const f=januarySession();
    if(kind==='limit')f.person.authTime=f.mar-30*86400000;
    if(kind==='hint')f.account[trackedKey()]='2027-02';
    if(kind==='interrupted')f.rows.delete(f.ref(2));
    const end=kind==='interrupted'?f.feb:f.mar;
    assert.equal((await f.windows()).at(-1).end,end);
    assert.equal((await f.service.enter(f.person)).until,end);
    assert.deepEqual(f.thirdReads(),[]);
  }
});
test('F02 a refund racing the final ticket check cannot join months from different snapshots',async()=>{
  const f=januarySession();
  const march=f.rows.get(f.ref(3));
  f.rows.delete(f.ref(3));
  const sequence=[],reads=[];
  const transaction=f.db.runTransaction;
  f.db.runTransaction=async(fn,options)=>{
    if(!options?.readOnly){
      sequence.push('bind');
      const value=await transaction(fn);
      sequence.push('bound');
      return value;
    }
    sequence.push('snapshot');
    const frozen=new Map(f.rows);
    return fn({getAll:async(...refs)=>{
      reads.push(...refs.map(ref=>ref.path));
      if(reads.length===3){
        // Before the swap only Jan/Feb were paid. Afterwards only Feb/Mar
        // are paid. There is never a continuous three-month entitlement.
        f.rows.set(f.ref(1),{...f.rows.get(f.ref(1)),revoked:true});
        f.rows.set(f.ref(3),march);
      }
      return refs.map(ref=>({data:()=>frozen.get(ref.path)}));
    }});
  };
  f.provider.enter=async()=>{sequence.push('issue');return {expiresAt:f.time+60000}};
  const grant=await f.service.enter(f.person);
  assert.equal(grant.until,f.mar);
  assert.deepEqual(sequence,['bind','bound','issue','snapshot']);
  assert.deepEqual(reads,['profiles/fixture',f.ref(1),f.link,f.ref(2),f.ref(3)]);
  assert.equal(f.rows.get(f.ref(1)).revoked,true);
  assert.equal(f.rows.get(f.ref(3)),march);
});
test('F02 future timestamps, unverified, wrong period or wrong mode never extend a session',async()=>{
  for(const n of [2,3])for(const change of [
    {paidAt:Timestamp.fromMillis(Date.parse('2027-01-31T12:00:01+09:00'))},
    {period:undefined},{period:'2027-04'},{mode:'production'},{paymentVerified:false},
    {state:'review'},{revoked:true},{amountJPY:1}
  ]){
    const f=januarySession();
    Object.assign(f.rows.get(f.ref(n)),change);
    const end=n===2?f.feb:f.mar;
    assert.equal((await f.windows()).at(-1).end,end);
    assert.equal((await f.service.enter(f.person)).until,end);
    if(n===2)assert.deepEqual(f.thirdReads(),[]);
  }
});
test('F02 a course change ends the viewer but preserves sign-in; another tenant cannot extend',async()=>{
  for(const n of [2,3]){
    const f=januarySession();
    f.rows.get(f.ref(n)).visibleCourseIds=[21];
    assert.equal((await f.windows()).at(-1).end,f.time+30*86400000);
    assert.equal((await f.service.enter(f.person)).until,n===2?f.feb:f.mar);
  }
  const f=januarySession();
  f.rows.get(f.link).providerTenant='other-site';
  assert.equal((await f.windows()).at(-1).end,f.mar);
  await assert.rejects(f.service.enter(f.person),/REVIEW/);
  f.rows.delete(f.link);
  assert.equal((await f.windows()).at(-1).end,f.time+30*86400000);
  assert.ok(!f.rows.has(f.link));
});
test('course ancestors do not expose siblings and scoped provisioning confirms effective visibility',async()=>{
  const {db,rows}=fixture();
  rows.set(current,{...record(),visibleCourseIds:[2]});
  let syncs=0;
  const service=makeService(db,{courses:async()=>[{id:1,parent:null},{id:2,parent:1},{id:3,parent:1}],
    create:async()=>({id:7}),setCourses:async()=>{syncs++;return [1,2]},enter:async()=>({expiresAt:clock+60000})},()=>clock);
  assert.deepEqual((await service.catalog(who)).courses.map(r=>r.id),[1,2]);
  await service.enter(who,true);
  assert.equal(syncs,1);
  await assert.rejects(service.catalog(who,3),/COURSE/);
});
test('provider errors are specific to each operation',async()=>{
  for(const [status,op,reason] of [[404,x=>x.detail(3),'COURSE'],[400,x=>x.enter(2,3),'COURSE'],
      [403,x=>x.enter(2),'DISABLED'],[403,x=>x.results(2),'CONSENT'],[404,x=>x.results(2),'UNBOUND'],
      [429,x=>x.courses(),'LIMIT'],[500,x=>x.courses(),'UNCERTAIN'],[500,x=>x.detail(3),'UNCERTAIN']]){
    const client=ippo({origin:'https://provider.invalid',token:'fixture',request:async()=>({status})});
    await assert.rejects(op(client),e=>e.message===reason);
  }
});

test('refund, repurchase, cancellation, repeated webhooks and missed notification recovery',async()=>{
  const {db,rows,gate}=fixture();let index=0,closes=0;
  const payment={id:'p1',location_id:'here',order_id:'ord1',status:'COMPLETED',
    amount_money:{currency:'JPY',amount:1000},created_at:new Date(clock).toISOString(),updated_at:new Date(clock).toISOString()};
  const shop=square(db,{token:'fixture',merchant:'demo',location:'here',site:'https://demo.web.app',mode:'sandbox'},()=>clock,
    async (url,options)=>{
      const answer=value=>({ok:true,json:async()=>value});
      if(options.method==='POST'){
        index++;
        return answer({payment_link:{id:'link'+index,order_id:'ord'+index,url:'https://square.link/u/demo'+index}});
      }
      if(options.method==='DELETE'){closes++;return answer({cancelled_order_id:'ord'+index})}
      if(url.includes('/orders/'))return answer({order:{id:'ord'+index,location_id:'here',
        state:payment.status==='COMPLETED'?'COMPLETED':'OPEN',tenders:[{payment_id:payment.id}]}});
      return answer({payment:{...payment}});
    });
  const pay=()=>shop.prepare(who,'2026-12');
  const event=()=>shop.notify({merchant_id:'demo',type:'payment.updated',data:{object:{payment:{id:payment.id}}}});
  const query=gate({});
  const orders=before=>query({token:'fixture',action:'orders',data:before?{before}:{}});
  await pay();await pay();assert.equal(index,1);
  assert.equal(receipt(rows.get(current),clock),null);
  await shop.reconcile(who,'2026-12');await event();assert.ok(receipt(rows.get(current),clock));
  payment.refunded_money={currency:'JPY',amount:1000};await event();await event();
  assert.equal(rows.get(current).state,'refunded');
  await pay();assert.equal(index,2);
  let list=await orders();
  assert.deepEqual(list.items.map(r=>r.state),['squarePending','refunded']);
  delete payment.refunded_money;
  Object.assign(payment,{status:'CANCELED',id:'p2',order_id:'ord2'});await event();await event();
  assert.equal(rows.get(current).state,'cancelled');assert.equal(closes,1);
  await pay();assert.equal(index,3);
  Object.assign(payment,{status:'COMPLETED',id:'p3',order_id:'ord3'});await event();
  assert.ok(receipt(rows.get(current),clock));
  for (let i=0;i<14;i++)rows.set('memberships/fixture/history/2026-12.1700000000000.x'+i,{state:'cancelled',period:'2026-12',orderId:'x'+i});
  list=await orders();const more=await orders(list.before);
  assert.equal(list.items.length,12);assert.equal(more.items.length,5);
  assert.equal(new Set([...list.items,...more.items].map(i=>i.ref)).size,17);
  assert.equal(more.before,null);
  assert.ok(!JSON.stringify(list).includes('square.link'));
});
test('a failed identity cleanup is retried only with the matching closure lock',async()=>{
  const {db,rows}=fixture();
  const profile=rows.get('profiles/fixture');
  Object.assign(profile,{blocked:true,closure:'t1'});
  rows.set('closureRequests/fixture',{requestId:'t1',authPending:true,providerPending:false});
  rows.set('ippoJobs/bootstrap',{});
  const coll=db.collection;
  db.collection=name=>({where(k,_,v){this.key=k;this.v=v;return this},orderBy(){return this},limit(){return this},async get(){
    if(name==='ippoBindings')return {docs:[],empty:true};
    const docs=(await coll(name).get()).docs.filter(d=>d.data()[this.key]===this.v);
    return {docs:docs.map(d=>({...d,ref:d}))}
  }});
  db.doc=(()=>{const old=db.doc;return path=>{const d=old(path);d.set=v=>rows.set(path,v);return d}})();
  const deleted=[];
  const service=makeService(db,{changes:async()=>({learners:[],cursor:null})},()=>clock,async id=>{deleted.push(id)});
  profile.closure='another';
  await service.midnight();assert.deepEqual(deleted,[]);
  profile.closure='t1';
  await service.midnight();await service.midnight();
  assert.deepEqual(deleted,['fixture']);assert.equal(rows.get('closureRequests/fixture').authPending,false);
});

test('a delayed record never prevents the next expiry page from being processed',async()=>{
  const t=Date.parse('2027-01-01T00:00:00+09:00');
  async function run(failure){
    const due=Array.from({length:51},(_,i)=>({id:String(i),row:{state:'enabled',learnerId:i+1,providerStatus:'active',nextAt:{toMillis:()=>t}}}));
    const docs=uid=>{
      const v=due[+uid];
      return {profile:{data:()=>({})},paid:{id:month(t),get:async()=>({data:()=>null}),data:()=>null},
        link:{data:()=>v.row,update:values=>Object.assign(v.row,values)}};
    };
    let count=0;
    const provider={changes:async()=>({learners:[],cursor:null}),setStatus:async id=>{
      count++;if(failure&&id===1)throw new Failure('LIMIT');return {status:'suspended'};
    }};
    const query={startAfter(last){this.start=+last.id+1;return this},where(){return this},orderBy(){return this},limit(){return this},async get(){
      const list=due.slice(this.start||0).filter(v=>v.row.nextAt&&v.row.nextAt.toMillis()<=t).slice(0,50);
      return {docs:list.map(v=>({id:v.id,data:()=>v.row})),empty:!list.length};
    }};
    const db={collection:n=>n==='ippoBindings'?query:{where:()=>({get:async()=>({docs:[]})})},
      doc:()=>({get:async()=>({exists:true,data:()=>({})}),set:async()=>{}}),
      runTransaction:fn=>fn({getAll:async(...refs)=>refs,get:async ref=>ref,update:(ref,v)=>ref.update(v)})};
    const service=lifecycle(db,provider,()=>t,docs,(_,r,at)=>receipt(r,at),month,()=>[t]);
    let result='ok';
    try{await service.midnight()}catch(e){if(e.message!=='SYNCING')throw e;result=e.message}
    return {result,count,suspended:due.filter(v=>v.row.providerStatus==='suspended').length,untouched:due.filter(v=>v.row.nextAt?.toMillis()===t).length};
  }
  assert.deepEqual(await run(false),{result:'ok',count:51,suspended:51,untouched:0});
  assert.deepEqual(await run(true),{result:'SYNCING',count:51,suspended:50,untouched:0});
});

test('provisioning after a timeout reuses the same external identifier without duplicating a learner',async()=>{
  const {db,rows}=fixture();rows.set(current,record());
  const ids=[];let at=clock;
  const service=makeService(db,{
    create:async p=>{ids.push(p.externalId);if(ids.length===1)throw new Failure('UNCERTAIN');return {id:7}},
    enter:async()=>({expiresAt:at+60000})
  },()=>at);
  await assert.rejects(service.enter(who,true),/SYNCING/);
  await assert.rejects(service.enter(who,true),/SYNCING/);
  assert.equal(ids.length,1);
  at+=61000;
  await service.enter(who,true);
  assert.equal(ids.length,2);assert.ok(ids[0]);assert.equal(ids[0],ids[1]);
});
test('uncertain provider cleanup remains traceable, locked and idempotent',async()=>{
  const {db,rows}=fixture();
  rows.set('ippoBindings/fixture',{externalId:'a',state:'retry',email:who.email});
  const service=makeService(db,{},()=>clock);
  let requests=0;
  const remove=async()=>{requests++};
  const result=await service.close(who,remove);
  assert.equal(result.providerPending,true);
  const row=rows.get('closureRequests/fixture');
  assert.ok(row.needsReview);assert.equal(row.externalId,'a');
  assert.equal(row.email,undefined);
  await assert.rejects(service.profile(who,{register:true}),/DENIED/);
  assert.equal((await service.close(who,remove)).requestId,result.requestId);
  assert.equal(requests,1);
});
test('interrupted checkout is recoverable with the original idempotency key',async()=>{
  const {db,rows}=fixture();const attempts=[];
  const shop=square(db,{mode:'sandbox',merchant:'shop',location:'L',site:'https://demo.web.app',token:'fixture'},
    ()=>clock,async(_url,options)=>{
      attempts.push(JSON.parse(options.body).idempotency_key);
      if(attempts.length===1)throw new Failure('UNAVAILABLE');
      return {ok:true,json:async()=>({payment_link:{url:'https://square.link/u/demo',order_id:'O1',id:'link'}})};
    });
  await assert.rejects(shop.prepare(who,'2026-12'),/UNAVAILABLE/);
  assert.equal(await shop.reconcile(who,'2026-12'),'open');
  await shop.prepare(who,'2026-12');
  assert.equal(attempts.length,2);assert.equal(attempts[0],attempts[1]);
  assert.equal(receipt(rows.get(current),clock),null);
});

test('a pending next month survives a new login without granting early access',async()=>{
  const {db,rows}=fixture();
  const service=makeService(db,{},()=>clock);
  const user=rows.get('profiles/fixture');
  user.pendingNext='2027-01';
  const path='memberships/fixture/months/2027-01';
  rows.set(path,{state:'squarePending',period:'2027-01',mode:'sandbox'});
  const p=await service.profile(who);
  assert.equal(p.pendingPeriod,'2027-01');
  assert.equal(p.order,null);assert.equal(p.upcoming,null);
  rows.set(path,{state:'cancelled'});
  const ended=await service.profile(who);
  assert.equal(ended.pendingPeriod,undefined);assert.equal(ended.upcoming,null);
});
test('retired Apple checkout creation is unavailable in the gateway itself',async()=>{
  const call=gateway({});
  await assert.rejects(call({action:'applePrepare'}),/ACTION/);
});

test('assigned accounts require a verified, scoped identity and cannot create billing history',async()=>{
  const {db,rows}=fixture();
  rows.clear();
  let at=clock;
  const studyOrigin='https://provider.invalid';
  const seat={uid:who.uid,email:who.email,origin:studyOrigin};
  let claim=seat, blocked=false, provider='password', verified=false;
  const active=()=>({uid:who.uid,email:who.email,email_verified:verified,auth_time:clock/1000,
    firebase:{sign_in_provider:provider},kwSeat:claim});
  const auth={verifyIdToken:async(t,check)=>{
    assert.equal(check,true);
    if(blocked||t!=='fixture')throw Object.assign(Error('revoked'),{code:'auth/id-token-revoked'});
    return active();
  }};
  const service=makeService(db,{origin:studyOrigin,
    create:async()=>({id:42,status:'active'}),courses:async()=>[],
    enter:async id=>{assert.equal(id,42);return {href:studyOrigin,expiresAt:at+50000}}},()=>at);
  const credentials={idToken:'fixture',refreshToken:'fixture'};
  const identity={password:async()=>credentials, renew:async()=>credentials, verify:async()=>credentials};
  const gate=gateway({db,auth,identity,studyOrigin,service,now:()=>at,burst:()=>{}});
  const sign=(extra={})=>gate({action:'password',data:{email:who.email,password:'fixture',audience:'learner',...extra}});
  const call=(action,extra={})=>gate({action,token:'fixture',data:{audience:'learner',...extra}});
  for(claim of [undefined,null,{}, {...seat,uid:'other'},{...seat,email:'x@example.invalid'},{...seat,origin:'https://other.invalid'}])
    await assert.rejects(sign(),/AUTH/);
  verified=true;claim=undefined;await assert.rejects(sign(),/AUTH/);
  verified=false;claim=seat;
  await assert.rejects(sign({register:true}),/AUTH/);
  await assert.rejects(sign({audience:'portal'}),/AUTH/);
  await assert.rejects(sign({kwSeat:seat}),/AUTH/);
  await assert.rejects(gate({action:'verify',data:{email:who.email,code:'fixture'}}),/AUTH/);
  provider='anonymous';await assert.rejects(sign(),/AUTH/);provider='password';
  assert.equal(rows.size,0);
  const r=await sign();
  assert.equal(r.consented,false);assert.equal(r.order,undefined);
  assert.equal(r.windows[0].end,clock+30*86400000);
  assert.deepEqual([...rows.keys()],['profiles/fixture']);
  await assert.rejects(call('study'),/DENIED/);
  await assert.rejects(call('study',{acceptSharing:true,canProvision:true}),/DENIED/);
  await assert.rejects(call('dataConsent',{value:true,acceptSharing:true}),/DENIED/);
  assert.equal(rows.has('ippoBindings/fixture'),false);
  claim={...seat,allowProvision:true};
  const entry=await call('study',{acceptSharing:true});
  claim=seat;
  at+=11000;
  assert.equal((await call('study')).until,r.windows[0].end);
  assert.equal(entry.until,r.windows[0].end);
  assert.equal(rows.get('ippoBindings/fixture').state,'enabled');
  assert.deepEqual((await gate({action:'profile',data:{refreshToken:'fixture',audience:'learner'}})).windows,r.windows);
  for(const k of ['orders','squareCheckout','appleVerify'])await assert.rejects(call(k),/DENIED/);
  assert.equal([...rows.keys()].some(k=>k.startsWith('memberships/')),false);
  claim=undefined;verified=true;await assert.rejects(call('courses'),/DENIED/);
  claim=seat;blocked=true;await assert.rejects(call('study'),/AUTH/);
  blocked=false;at=r.windows[0].end;await assert.rejects(call('study'),/AUTH/);
  await assert.rejects(service.catalog({...who,assigned:true}),/DENIED/);
});

test('bad password attempts are limited before the identity service is called',async()=>{
  let tries=0;
  const gate=gateway({identity:{password:async()=>{tries++;throw new Failure('AUTH')}},now:()=>clock});
  const sign=()=>gate({action:'password',ip:'127.0.0.1',data:{audience:'learner',email:who.email,password:'fixture'}});
  for(let i=0;i<5;i++)await assert.rejects(sign(),/AUTH/);
  await assert.rejects(sign(),/LIMIT/);assert.equal(tries,5);
});

test('A07-08 expired retry window allows a correct assigned seat at 60 seconds',async()=>{
  const {db,rows}=fixture();
  rows.clear();
  let t=clock,attempts=0;
  const origin='https://provider.invalid';
  const service=makeService(db,{origin},()=>t);
  const identity={password:async()=>{if(++attempts<=5)throw new Failure('AUTH');return {idToken:'fixture'}}};
  const auth={verifyIdToken:async()=>({uid:who.uid,email:who.email,auth_time:t/1000,
    firebase:{sign_in_provider:'password'},kwSeat:{uid:who.uid,email:who.email,origin}})};
  const gate=gateway({db,service,identity,auth,studyOrigin:origin,now:()=>t});
  const sign=()=>gate({action:'password',ip:'local',data:{audience:'learner',email:who.email,password:'fixture'}});
  for(let i=0;i<5;i++)await assert.rejects(sign(),/AUTH/);
  t=clock+59999;await assert.rejects(sign(),/LIMIT/);assert.equal(attempts,5);
  t=clock+60000;const r=await sign();assert.ok(r.windows[0].end>t);assert.equal(attempts,6);
});
test('A02-08 missing account is not registered by App verification',async()=>{
 const {db,rows}=fixture();rows.clear();
 const service=makeService(db,{},()=>clock);
 const gate=gateway({db,service,now:()=>clock,identity:{verify:async()=>({idToken:'fixture'})},
   auth:{verifyIdToken:async()=>({uid:who.uid,email:who.email,email_verified:true,auth_time:clock/1000})}});
 await assert.rejects(gate({action:'verify',data:{email:who.email,audience:'learner',code:'example',register:true}}),/REGISTER/);
 assert.equal(rows.size,0);
});
test('same project cutover accepts only verified receipts for the selected mode',()=>{
  const before=process.env.KOTORIWA_BILLING_MODE;
  try {
    const project='kotoriwa-staging';
    process.env.KOTORIWA_BILLING_MODE='production';
    assert.equal(receipt(record(),clock,project),null);
    assert.ok(receipt({...record(),mode:'production'},clock,project));
    assert.equal(receipt({...record(),store:'apple',amountJPY:2000},clock,project),null);
    process.env.KOTORIWA_BILLING_MODE='typo';
    assert.equal(receipt(record(),clock,project),null);
    assert.equal(receipt({...record(),mode:'production'},clock,project),null);
  } finally {
    if(before===undefined)delete process.env.KOTORIWA_BILLING_MODE;
    else process.env.KOTORIWA_BILLING_MODE=before;
  }
});

test('two IPPO sites with the same learner number stay isolated, including revocation and closure',async()=>{
  const {db,rows}=fixture();
  rows.set(current,record());
  const a='https://first.invalid',b='https://second.invalid',key='ippoBindings/fixture';
  const first=makeService(db,{origin:a,create:async()=>({id:36}),enter:async()=>({expiresAt:clock+60000})},()=>clock);
  await first.enter(who,true);
  assert.equal(rows.get(key).providerOrigin,a);
  let touches=0;
  const forbidden=async()=>{touches++;throw Error('wrong site')};
  const alternate={origin:b,enter:forbidden,remove:forbidden,consent:forbidden,courses:forbidden,
    setStatus:forbidden,setCourses:forbidden,results:forbidden};
  const second=makeService(db,alternate,()=>clock+12000);
  for(const op of [()=>second.enter(who,true),()=>second.catalog(who),()=>second.results(who),
      ()=>second.dataConsent(who,false),()=>second.close(who,forbidden),()=>second.changed(who.uid,clock)])
    await assert.rejects(op(),/REVIEW/);
  assert.equal(rows.has('closureRequests/fixture'),false);
  const jobs=lifecycle(db,alternate,()=>clock);
  assert.equal(await jobs.removePending({update:forbidden},{providerOrigin:a,providerPending:true,learnerId:36}),true);
  assert.equal(await jobs.removePending({update:forbidden},{providerPending:true,learnerId:36}),true);
  const profile=rows.get('profiles/fixture');
  delete rows.get(key).providerOrigin;
  profile.seat={origin:a,start:Timestamp.fromMillis(clock),end:Timestamp.fromMillis(clock+60000)};
  await assert.rejects(second.changed(who.uid,clock),/REVIEW/);
  assert.equal(touches,0);
});

test('a failed activation is not replayed once a refund is known',async()=>{
  const {db,rows}=fixture(),sent=[];
  rows.set(current,{...record(),revoked:true});
  rows.set('ippoBindings/fixture',{state:'enabled',learnerId:17,email:who.email,providerStatus:'suspended',
    pending:{eventId:'expired-activation',status:'active',changeStatus:true,occurredAt:clock-3000}});
  const service=makeService(db,{setStatus:async(id,event)=>{sent.push(event.status);return {status:event.status}}},()=>clock);
  await service.changed(who.uid,clock-1000);
  assert.deepEqual(sent,['suspended']);
});

test('multiple months are a single entry, renew into verified access and preserve one terminal record',async()=>{
  const {db,rows,gate}=fixture();
  let refund=0,attempt=0;
  const svc=makeService(db,{},()=>clock);
  const orderList=()=>gate(svc)({token:'fixture',action:'orders',data:{}});
  const shop=square(db,{token:'fixture',merchant:'demo',location:'here',site:'https://demo.web.app',mode:'sandbox'},()=>clock,
    async(url,options)=>{
      if(options.method==='POST'){
        attempt++;return Response.json({payment_link:{id:'L'+attempt,order_id:'O'+attempt,url:'https://square.link/u/demo'}});
      }
      return Response.json({payment:{id:'P1',location_id:'here',order_id:'O1',status:'COMPLETED',
        created_at:new Date(clock).toISOString(),updated_at:new Date(clock+refund).toISOString(),
        refunded_money:{currency:'JPY',amount:refund},amount_money:{currency:'JPY',amount:3000}}});
    });
  const notify=()=>shop.notify({merchant_id:'demo',type:'payment.updated',data:{object:{payment:{id:'P1'}}}});
  await shop.prepare(who,'2026-12',3);
  const before=await svc.profile(who);
  assert.equal(before.pendingPlans[0].duration,3);assert.equal(before.order,null);
  await notify();
  const profile=await svc.profile(who);
  assert.equal(profile.order.totalJPY,3000);assert.equal(profile.upcoming.termEnd,'2027-02');
  const january=await makeService(db,{},()=>boundary).profile(who);
  assert.equal(january.upcoming.period,'2027-02');
  const list=await orderList();
  assert.equal(list.items.length,1);assert.equal(list.items[0].yen,3000);
  refund=3000;await notify();
  assert.equal((await orderList()).items[0].state,'refunded');
  await shop.prepare(who,'2026-12',3);
  assert.equal((await orderList()).items.length,2);
  assert.equal([...rows.keys()].filter(x=>x.includes('/history/')).length,1);
});

function prepaidFixture(){
  const {db,rows,gate}=fixture();
  const charges=new Map();
  let count=0;
  const svc=makeService(db,{},()=>clock);
  const shop=square(db,{token:'fixture',merchant:'demo',location:'here',site:'https://demo.web.app',mode:'sandbox'},()=>clock,
    async(url,options)=>{
      if(options.method==='POST'){
        count++;
        const b=JSON.parse(options.body),id='P'+count;
        charges.set(id,{id,location_id:'here',order_id:'O'+count,status:'COMPLETED',
          created_at:new Date(clock).toISOString(),updated_at:new Date(clock).toISOString(),
          amount_money:b.order.line_items[0].base_price_money});
        return Response.json({payment_link:{id:'L'+count,order_id:'O'+count,url:'https://square.link/u/demo'+count}});
      }
      if(url.includes('/orders/')){
        const id=url.split('/').at(-1);
        return Response.json({order:{id,location_id:'here',state:charges.get('P'+id.slice(1)).captured?'COMPLETED':'OPEN',
          tenders:charges.get('P'+id.slice(1)).captured?[{payment_id:'P'+id.slice(1)}]:[]}});
      }
      return Response.json({payment:charges.get(url.split('/').at(-1))});
    });
  const event=i=>shop.notify({merchant_id:'demo',type:'payment.updated',data:{object:{payment:{id:'P'+i}}}});
  const buy=async(period,n)=>{await shop.prepare(who,period,n);await event(count)};
  const refund=async(i,amount)=>{
    const p=charges.get('P'+i);
    p.refunded_money={currency:'JPY',amount:amount??p.amount_money.amount};
    p.updated_at=new Date(clock+200).toISOString();
    await event(i);
  };
  return {shop,buy,charges,refund,rows,db,event,svc,list:before=>gate(svc)({token:'fixture',action:'orders',data:before?{before}:{}})};
}
test('stack while active, one order per extension, retain pending terms across sign-in and recover a missed callback',async()=>{
  const {shop,buy,charges,rows,event,svc,list}=prepaidFixture();
  await buy('2026-12',3);
  assert.equal((await svc.profile(who)).paidThrough,'2027-02');
  await assert.rejects(shop.prepare(who,'2027-04',3),/PERIOD/);
  const first=await shop.prepare(who,'2027-03',3);
  assert.deepEqual(await shop.prepare(who,'2027-03',3),first);
  await assert.rejects(shop.prepare(who,'2027-03',6),/OVERLAP/);
  await assert.rejects(shop.prepare(who,'2027-06',1),/PERIOD/);
  assert.equal(charges.size,2);
  const pending=await svc.profile(who);
  assert.equal(pending.paidThrough,'2027-02');
  assert.equal(pending.pendingPeriod,'2027-03');
  assert.equal(pending.pendingPlans[0].totalJPY,3000);
  assert.equal(await shop.reconcile(who,'2027-03'),'open');
  charges.get('P2').captured=true;
  await shop.reconcile(who,'2027-03');
  assert.equal((await svc.profile(who)).paidThrough,'2027-05');
  await event(2);await event(1);
  assert.equal((await svc.profile(who)).paidThrough,'2027-05');
  await assert.rejects(shop.prepare(who,'2027-03',3),/OVERLAP/);
  await buy('2027-06',1);
  await buy('2027-07',6);
  const profile=await svc.profile(who);
  assert.equal(profile.paidThrough,'2027-12');
  assert.deepEqual(profile.lastPurchase,{period:'2027-07',duration:6,totalJPY:6000});
  assert.equal(charges.size,4);
  const firstPage=await list(),secondPage=await list(firstPage.before);
  assert.deepEqual([...firstPage.items,...secondPage.items].map(x=>x.ref),['P4','P3','P2','P1']);
  assert.equal(rows.get(current).orderId,'P1');
  assert.equal(rows.get('memberships/fixture/months/2027-12').orderId,'P4');
  assert.equal((await svc.profile(who,{},false)).paidThrough,undefined);
  await assert.rejects(shop.reconcile(who,'2028-11'),/PERIOD/);
  await assert.rejects(shop.prepare(who,'2030-01',1),/PERIOD/);
  await assert.rejects(shop.prepare(who,'2028-01/X',1),/PERIOD/);
});
test('stacking annual terms remains continuous across years, leap February and order boundaries',async()=>{
  const {svc,buy,db,rows}=prepaidFixture();
  await buy('2026-12',12);await buy('2027-12',12);await buy('2028-12',3);
  assert.equal((await svc.profile(who)).paidThrough,'2029-02');
  const inspect=date=>makeService(db,{},()=>Date.parse(date+'+09:00')).profile(who);
  const before=await inspect('2027-11-30T23:59:59');
  assert.equal(before.upcoming.period,'2027-12');
  assert.equal(before.paidThrough,'2029-02');
  assert.equal((await inspect('2028-02-29T00:00:00')).paidThrough,'2029-02');
  assert.equal((await inspect('2029-02-28T23:59:59')).order.id,'P3');
  assert.equal((await inspect('2029-03-01T00:00:00')).order,null);
  assert.equal(rows.get(current).amountJPY,1000);
});
test('refunding a middle extension preserves other purchases, rejects jumps and restores a continuous term after repurchase',async()=>{
  const {svc,shop,rows,buy,refund,event}=prepaidFixture();
  await buy('2026-12',3);await buy('2027-03',3);await buy('2027-06',6);
  await refund(2);await event(2);
  assert.equal((await svc.profile(who)).paidThrough,'2027-02');
  assert.equal(rows.get('memberships/fixture/months/2027-06').orderId,'P3');
  await assert.rejects(shop.prepare(who,'2027-12',1),/PERIOD/);
  await assert.rejects(shop.prepare(who,'2027-03',6),/OVERLAP/);
  await buy('2027-03',3);
  assert.equal((await svc.profile(who)).paidThrough,'2027-11');
  await refund(3,500);
  const p=await svc.profile(who);
  assert.equal(p.paidThrough,'2027-05');
  assert.ok(p.reviewPeriods.includes('2027-06'));
  await assert.rejects(shop.prepare(who,'2027-12',1),/PERIOD/);
});

// The original month has passed. A three-month checkout must not prevent
// future purchases, and a late payment cannot be silently backdated.
for(const attempt of ['expired','unconfirmed','tender','current','unlinked'])test('incomplete checkout at month change: '+attempt,async()=>{
  const {db,rows}=fixture();
  let t=clock,closes=0;
  const store=square(db,{token:'fixture',merchant:'shop',location:'L',site:'https://demo.web.app',mode:'sandbox'},()=>t,
    async(url,opt)=>{
      if(opt.method==='POST')return Response.json({payment_link:{id:'L1',order_id:'O1',url:'https://square.link/u/demo'}});
      if(opt.method==='DELETE'){closes++;return Response.json({cancelled_order_id:attempt==='unconfirmed'?'another':'O1'})}
      return Response.json({order:{id:'O1',state:'OPEN',location_id:'L',tenders:attempt==='tender'?[{type:'CARD'}]:[]}});
    });
  await store.prepare(who,'2026-12',3);
  if(attempt!=='current')t=boundary;
  if(attempt==='unlinked')rows.get('squareOrders/O1').uid='another';
  const state=await store.reconcile(who,month(t));
  assert.equal(state,({expired:'cancelled',current:'open',unconfirmed:'checking',tender:'checking',unlinked:'review'})[attempt]);
  assert.equal(closes,['expired','unconfirmed'].includes(attempt)?1:0);
  for(const k of ['2026-12','2027-01','2027-02'])
    assert.equal(rows.get('memberships/fixture/months/'+k).state,attempt==='expired'?'cancelled':'squarePending');
  if(attempt==='expired'){
    assert.equal(await store.reconcile(who,'2027-01'),'cancelled');
    assert.equal(closes,1);
    assert.equal((await makeService(db,{},()=>t).profile(who)).pendingPeriod,undefined);
  }
});
test('do not start checkout on a blocked or mismatched IPPO link, allow normal renewal after expiry', async()=>{
  const {db,rows,gate}=fixture();
  const disabled=gate(makeService(db,{},()=>clock));
  assert.equal((await disabled({action:'profile',token:'fixture'})).checkoutEnabled,false);
  await assert.rejects(disabled({action:'squareCheckout',token:'fixture',data:{accept:true,period:'2026-12'}}),/DISABLED/);
  const study={origin:'https://provider.invalid',tenant:'site-test'};
  let calls=0;
  const shop=square(db,{token:'fixture',merchant:'shop',location:'L',site:'https://demo.web.app',mode:'sandbox',study},()=>clock,
    async()=>{calls++;return Response.json({payment_link:{id:'link',order_id:'ordered',url:'https://square.link/u/example'}})});
  const active={email:who.email,providerOrigin:study.origin,providerTenant:study.tenant,learnerId:123,state:'enabled'};
  for(const change of [{state:'review'},{state:'conflict'},{providerStatus:'deleted'},{email:'changed@example.invalid'},
      {providerOrigin:'https://other.invalid'},{providerTenant:'other'}]){
    rows.set('ippoBindings/fixture',{...active,...change});
    await assert.rejects(shop.prepare(who,'2026-12',3),/REVIEW/);
    assert.equal(rows.has(current),false);
  }
  assert.equal(calls,0);
  rows.set('ippoBindings/fixture',{...active,providerStatus:'suspended'});
  await shop.prepare(who,'2026-12',3);
  assert.equal(calls,1);
});


test('D02-12 deleting an account preserves a verified payment',async()=>{
 const {db,rows}=fixture();
 const original=record();rows.set(current,original);
 const service=makeService(db,{},()=>clock);
 await service.close(who,async()=>{});
 assert.equal(rows.get('profiles/fixture').blocked,true);
 assert.deepEqual(rows.get(current),record());
});
test('W02-15 expires after January and does not issue automatic charges',async()=>{
 const {db,buy,charges}=prepaidFixture();
 await buy('2026-12',1);await buy('2027-01',1);
 assert.equal(charges.size,2);
 const end=makeService(db,{},()=>Date.parse('2027-02-01T00:00:00+09:00'));
 assert.ok(!(await end.profile(who)).order);assert.equal(charges.size,2);
});
test('W04-17 same-month history 14 plus active, and OP-02 restricted response',async()=>{
 const {db,gate,rows}=fixture();
 rows.get('profiles/fixture').hasOrderHistory=true;
 rows.set(current,{...record(),squareLink:'fixture',token:'fixture'});
 const expected=['example'];
 for(let i=14;i>=1;i--){
  const id='X'+String(i).padStart(2,'0');
  rows.set('memberships/fixture/history/2026-12.1700000000000.'+id,{period:'2026-12',state:'refunded',orderId:id});
  expected.push(id);
 }
 const api=gate(makeService(db,{},()=>clock));
 const list=before=>api({action:'orders',token:'fixture',data:{before,uid:'another'}});
 const a=await list(),b=await list(a.before);
 assert.equal(a.items.length,12);assert.equal(b.items.length,3);assert.equal(b.before,null);
 assert.deepEqual([...a.items,...b.items].map(x=>x.ref),expected);
 assert.deepEqual(Object.keys(a.items[0]).sort(),['duration','period','ref','state','timestamp','yen']);
});
test('W04-18 all four separate receipts',async()=>{
 const {db,buy,list,charges}=prepaidFixture();
 await buy('2026-12',3);await buy('2027-03',3);await buy('2027-06',1);await buy('2027-07',6);
 const p=await list(),q=await list(p.before);
 assert.deepEqual([p.items.length,q.items.length],[3,1]);assert.equal(q.before,null);
 const entries=[];let before;
 do{const next=await list(before);entries.push(...next.items);before=next.before}while(before&&entries.length<12);
 assert.equal(entries.length,4);assert.equal(new Set(entries.map(x=>x.ref)).size,4);
 assert.deepEqual(entries.map(x=>x.yen),[6000,1000,3000,3000]);
 assert.equal(charges.size,4);
 const end=makeService(db,{},()=>Date.parse('2028-01-01T00:00:00+09:00'));
 assert.ok(!(await end.profile(who)).order);assert.equal(charges.size,4);
});
test('W04-19 a refunded term is distinguishable from a repurchase',async()=>{
 const {buy,refund,list}=prepaidFixture();await buy('2026-12',3);await refund(1);await buy('2026-12',3);
 const {items}=await list();
 assert.equal(items.length,2);assert.deepEqual(items.map(x=>x.state),['paid','refunded']);
 assert.notEqual(items[0].ref,items[1].ref);
});

// R2 ledger probe
test('CASE D02-10 and IP-08 scheduler keeps unresolvable and foreign-tenant deletions pending',async()=>{
 const {db,rows}=fixture();
 const origin='https://same.invalid',tenant='new';
 const row={providerPending:true,providerOrigin:origin,providerTenant:tenant};
 rows.set('closureRequests/missing',{...row});
 rows.set('closureRequests/other',{...row,providerTenant:'old',learnerId:36});
 rows.set('ippoJobs/bootstrap:new',{});
 const collection=db.collection,doc=db.doc;
 db.collection=name=>({where(key,_,val){this.key=key;this.val=val;return this},orderBy(){return this},limit(){return this},
  async get(){if(name==='ippoBindings')return {empty:true,docs:[]};
   const docs=(await collection(name).get()).docs.filter(d=>d.data()[this.key]===this.val);
   return {docs:docs.map(d=>({...d,ref:d}))}}});
 db.doc=path=>Object.assign(doc(path),{set:v=>rows.set(path,v)});
 const removed=[];
 const service=makeService(db,{origin,tenant,changes:async()=>({learners:[],cursor:null}),
  remove:async id=>removed.push(id)},()=>clock);
 await service.midnight();
 assert.deepEqual(removed,[]);
 assert.deepEqual(rows.get('closureRequests/missing'),{...row,needsReview:true,reason:'missingLearnerId'});
 console.log('CASE D02-10 pending without learner ID flagged for manual review; zero automatic deletions');
 assert.deepEqual(rows.get('closureRequests/other'),{...row,providerTenant:'old',learnerId:36});
 rows.set('closureRequests/control',{...row,learnerId:37});
 await service.midnight();
 assert.deepEqual(removed,[37]);assert.equal(rows.get('closureRequests/other').providerPending,true);
 console.log('CASE IP-08 same host, foreign tenant skipped, eligible control deletion executed once');
});
