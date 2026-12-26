// Disposable JST clock and a separate provider ledger. Never connects to a tenant.
import test from 'node:test';
import assert from 'node:assert/strict';
import {Timestamp} from 'firebase-admin/firestore';
import {makeService,month} from '../access.mjs';
import {Failure} from '../ippo.mjs';

const T=Date.parse('2027-01-01T00:00:00+09:00'), stamp=t=>Timestamp.fromMillis(t);
const uid='calendar', who={uid,email:'learner@example.invalid',authTime:T-86400000};
const path=p=>'memberships/'+uid+'/months/'+p;
const user='profiles/'+uid,link='ippoBindings/'+uid;
function order(period='2026-12'){
  return {state:'paid',store:'square',mode:'sandbox',period,currency:'JPY',orderId:'test-'+period,
    amountJPY:1000,paymentVerified:true,paidAt:stamp(T-86400000)};
}
function fixture(){
  const c={t:T-3600000,events:[],created:0,tickets:0,removed:0,receipts:[],allocated:new Set(),active:false};
  let clock=c.t;
  // Move an independent supplier calendar even when there is no status API call.
  Object.defineProperty(c,'t',{get:()=>clock,set:t=>{
    if(c.active){
      const at=new Date(clock+9*3600000);
      let boundary=Date.UTC(at.getUTCFullYear(),at.getUTCMonth()+1,1)-9*3600000;
      while(boundary<=t){
        c.allocated.add(new Date(boundary+9*3600000).toISOString().slice(0,7));
        const jst=new Date(boundary+9*3600000);
        boundary=Date.UTC(jst.getUTCFullYear(),jst.getUTCMonth()+1,1)-9*3600000;
      }
    }
    clock=t;
  }});
  const rows=new Map([[user,{email:who.email,name:'Demo',nick:'Sample',locale:'ja'}]]);
  const doc=p=>({path:p,id:p.split('/').at(-1),get exists(){return rows.has(p)},data:()=>rows.get(p),
    get:async()=>doc(p),update:data=>rows.set(p,{...rows.get(p),...data}),set:data=>rows.set(p,data)});
  const db={doc,getAll:async(...r)=>r,runTransaction:async fn=>fn({getAll:async(...r)=>r,get:async r=>r,
    update:(r,data)=>r.update(data),set:(r,data)=>r.set(data),delete:r=>rows.delete(r.path)}),
    collection:name=>{
      assert.equal(name,'ippoBindings');
      let ceiling=Infinity,states;
      return {where(field,op,z){if(field==='state')states=z;else assert.equal(field,'nextAt');if(op==='<=')ceiling=z.toMillis();return this},
        orderBy(){return this},limit(){return this},async get(){
          const due=states ? states.includes(rows.get(link)?.state) : rows.get(link)?.nextAt?.toMillis()<=ceiling;
          return {empty:!due,docs:due?[{...doc(link),ref:doc(link)}]:[]};
        }};
    }};
  const observe=(t,status)=>{
    if(c.active||status==='active')c.allocated.add(month(t));
    c.active=status==='active';
  };
  const provider={
    async create(p){
      c.created++;
      if(c.external!==undefined)assert.equal(c.external,p.externalId);
      else c.external=p.externalId;
      if(c.manualHold)return {id:85,status:'suspended',created:false};
      observe(c.t,'active');
      if(c.createLost){c.createLost=false;throw new Failure('UNCERTAIN')}
      return {id:85,status:'active'};
    },
    async enter(id){
      assert.equal(id,85);assert.ok(c.active);c.tickets++;
      if(c.ticketError)throw new Failure('UNCERTAIN');
      return {expiresAt:c.t+60000};
    },
    async setStatus(id,e){
      assert.equal(id,85); c.events.push(e);
      if(c.beforeResult)await c.beforeResult(e);
      if(c.busy){c.busy=false;throw new Failure('LIMIT')}
      if(c.lastAccepted>e.occurredAt)return {status:c.active?'active':'suspended',result:'stale'};
      c.lastAccepted=e.occurredAt;
      observe(c.t,e.status);c.receipts.push({received:c.t,status:e.status});
      if(c.responseAt)c.t=c.responseAt;
      if(c.lost){c.lost=false;throw new Failure('UNCERTAIN')}
      return {status:e.status,result:'applied'};
    },
    async remove(){c.removed++}
  };
  const service=makeService(db,provider,()=>c.t);
  const paid=()=>rows.set(path('2026-12'),order());
  const run=()=>service.changed(uid,c.t);
  const start=async()=>{paid();await service.enter(who,true);assert.equal(c.created,1)};
  return {c,rows,service,run,paid,start};
}
test('B01 B02 registration, payment and rejected sharing never allocate a learner until a requested handoff',async()=>{
  const {c,rows,service,run,paid}=fixture();
  for(const state of ['squarePending','refunded','review','paid']){
    rows.set(path('2026-12'),{...order(),state,paymentVerified:false});
    await service.profile(who);await run();
    await assert.rejects(service.enter(who,true),/DENIED/);
  }
  paid();await run();await assert.rejects(service.enter(who,false),/DENIED/);
  rows.get(user).sharingAt=stamp(c.t-1);await run();assert.equal(c.created,0);
  delete rows.get(user).sharingAt;c.ticketError=true;
  await assert.rejects(service.enter(who,true),/UNCERTAIN/);
  assert.equal(c.created,1);assert.deepEqual([...c.allocated],['2026-12']);
  c.t+=11000;c.ticketError=false;await service.enter(who);
  assert.equal(c.created,1);assert.equal(rows.get(user).dataConsent,undefined);
});
test('B03 an already verified next month keeps one ID active without a status call',async()=>{
  const {c,rows,start,run,service}=fixture();await start();
  rows.set(path('2027-01'),order('2027-01'));
  await service.monthEnd();assert.equal(c.events.length,0);
  c.t=T;await run();await service.enter(who);
  assert.equal(c.created,1);assert.equal(c.events.length,0);assert.ok(c.active);
  assert.deepEqual([...c.allocated],['2026-12','2027-01']);
  assert.equal(rows.get(link).nextAt.toMillis(),Date.parse('2027-02-01T00:00:00+09:00'));
});
for(const offset of [-1000,0,1000])test('B04 billing depends on provider receipt at boundary '+offset+'ms',async()=>{
  const {c,rows,start,service,run}=fixture();await start();
  await service.monthEnd();assert.equal(c.events.length,0);
  // Only a pre-existing refund can justify this pre-expiry operation.
  c.t=T-2000;rows.get(path('2026-12')).revoked=true;
  c.beforeResult=()=>{c.t=T+offset};
  await run();
  assert.equal(c.receipts[0].received,T+offset);
  assert.equal(c.events[0].occurredAt,T-2000);
  assert.equal(c.allocated.has('2027-01'),offset>=0);
  assert.equal(rows.get(link).billingCheckMonth,offset>=0?'2027-01':undefined);
  assert.equal(c.removed,0);
});
test('B04 receipt before midnight with a late response only flags reconciliation',async()=>{
  const {c,rows,start,run}=fixture();await start();
  c.t=T-2000;rows.get(path('2026-12')).revoked=true;
  c.beforeResult=()=>{c.t=T-1000};c.responseAt=T+1000;
  await run();
  assert.equal(c.receipts[0].received,T-1000);
  assert.equal(rows.get(link).suspensionObservedAt.toMillis(),T+1000);
  assert.equal(rows.get(link).billingCheckMonth,'2027-01');
  assert.deepEqual([...c.allocated],['2026-12']);
});
test('B04 expiry cannot be backdated to erase provider billing, and expired tickets cannot be reissued',async()=>{
  const {c,rows,start,service,run}=fixture();await start();
  c.t=T-1;await service.monthEnd();assert.equal(c.events.length,0);
  c.t=T;await run();await run();
  await assert.rejects(service.enter(who),/DENIED/);
  assert.equal(rows.get(link).billingCheckMonth,'2027-01');
  assert.deepEqual(c.events.map(x=>x.status),['suspended']);
  assert.equal(c.removed,0);
});
test('B05 B06 pause after refund, skip an unpaid month, then resume the same learner',async()=>{
  const {c,rows,start,run}=fixture();await start();
  rows.get(path('2026-12')).revoked=true;await run();
  rows.set(path('2026-12'),order());c.t+=1000;await run();
  rows.get(path('2026-12')).revoked=true;c.t+=1000;await run();
  c.t=T;await run();assert.equal(c.active,false);
  c.t=Date.parse('2027-02-01T00:00:01+09:00');rows.set(path('2027-02'),order('2027-02'));await run();
  assert.deepEqual([...c.allocated],['2026-12','2027-02']);
  assert.equal(c.created,1);assert.equal(c.removed,0);assert.ok(c.active);
});
test('B05 January 15 verified repurchase reuses the suspended ID even after a second pause',async()=>{
  const {c,rows,start,run}=fixture();await start();
  rows.get(path('2026-12')).revoked=true;await run();
  c.t=Date.parse('2027-01-15T12:00:00+09:00');
  const january=path('2027-01');
  rows.set(january,{...order('2027-01'),paidAt:stamp(c.t),paymentVerified:false});
  await run();assert.equal(c.active,false);assert.deepEqual([...c.allocated],['2026-12']);
  rows.get(january).paymentVerified=true;await run();
  c.t+=1000;rows.get(january).revoked=true;await run();
  c.t+=1000;rows.set(january,{...order('2027-01'),orderId:'second',paidAt:stamp(c.t)});await run();
  assert.deepEqual(c.events.map(v=>v.status),['suspended','active','suspended','active']);
  assert.equal(c.created,1);assert.equal(c.removed,0);assert.equal(rows.get(link).learnerId,85);
  assert.deepEqual([...c.allocated],['2026-12','2027-01']);
});
test('B07 future and malformed consents cannot reopen access',async()=>{
  const {c,rows,start,service,run}=fixture();await start();
  for(const bad of [stamp(c.t+86400000),true,'invalid']){
    rows.get(user).sharingAt=bad;await run();
    assert.equal((await service.profile(who)).consented,false);
    await assert.rejects(service.enter(who),/DENIED/);
    assert.equal(c.active,false);
  }
  assert.deepEqual(c.events.map(e=>e.status),['suspended']);
});
test('B08 renewal supersedes an uncertain suspension without replaying the old stop',async()=>{
  const {c,rows,start,run}=fixture();await start();
  rows.get(path('2026-12')).revoked=true;c.lost=true;
  await assert.rejects(run(),/UNCERTAIN/);assert.ok(!c.active);
  c.t+=61000;rows.set(path('2026-12'),order());await run();
  assert.deepEqual(c.events.map(v=>v.status),['suspended','active']);
  assert.notEqual(c.events[1].eventId,c.events[0].eventId);
  assert.ok(c.events[1].occurredAt>c.events[0].occurredAt);
  assert.ok(c.active);assert.equal(c.created,1);
});
test('B08 failed creation retains its external ID and receipt replays do not provision',async()=>{
  const {c,paid,service,run}=fixture();paid();c.createLost=true;
  await assert.rejects(service.enter(who,true),/SYNCING/);await run();
  assert.equal(c.created,1);c.t+=61000;await service.enter(who);
  assert.equal(c.created,2);assert.deepEqual([...c.allocated],['2026-12']);assert.equal(c.tickets,1);
});
test('B08 refund during reactivation causes a compensating suspension',async()=>{
  const {c,rows,start,run}=fixture();await start();
  rows.get(path('2026-12')).revoked=true;await run();c.t+=1000;
  rows.set(path('2026-12'),order());
  c.beforeResult=e=>{if(e.status==='active'){c.t+=1000;rows.get(path('2026-12')).revoked=true}};
  await run();
  assert.deepEqual(c.events.map(e=>e.status),['suspended','active','suspended']);
  assert.equal(c.active,false);assert.equal(c.removed,0);
});
test('B07 a reissued create response cannot reactivate an unverified manual hold',async()=>{
  const {c,rows,paid,service}=fixture();paid();c.createLost=true;
  await assert.rejects(service.enter(who,true),/SYNCING/);
  c.t+=61000;c.manualHold=true;c.active=false;
  await assert.rejects(service.enter(who),/REVIEW/);
  assert.equal(rows.get(link).state,'review');
  assert.equal(c.events.length,0);assert.equal(c.tickets,0);
});
test('B07 a stale suspension cannot claim a newer provider hold and reopen it on renewal',async()=>{
  const {c,rows,start,run}=fixture();await start();
  c.t+=1000;c.lastAccepted=c.t+1;c.active=false;
  rows.get(path('2026-12')).revoked=true;
  await assert.rejects(run(),/REVIEW/);
  assert.equal(rows.get(link).state,'review');assert.equal(rows.get(link).lastEvent,undefined);
  c.t+=11000;rows.set(path('2026-12'),order());await run();
  assert.equal(c.active,false);assert.deepEqual(c.events.map(v=>v.status),['suspended']);
});
test('B07 a renewed sharing grant postdates its suspension even on an old payment',async()=>{
  const {c,rows,service,start,run}=fixture();await start();
  c.t+=11000;delete rows.get(user).sharingAt;await run();
  c.t+=1000;await service.enter(who,true);
  assert.deepEqual(c.events.map(v=>v.status),['suspended','active']);
  assert.ok(c.events[1].occurredAt>c.events[0].occurredAt);
});
test('B09 month-end recovery retries only an already due refund with the original logical event',async()=>{
  const {c,rows,start,service,run}=fixture();c.t-=120000;await start();
  rows.get(path('2026-12')).revoked=true;c.busy=true;
  await assert.rejects(run(),/LIMIT/);await service.monthEnd();
  assert.equal(c.events.length,1);
  c.t=T-3600000;await service.monthEnd();await service.monthEnd();
  assert.equal(c.events.length,2);assert.equal(c.events[0].eventId,c.events[1].eventId);
  assert.equal(c.events[0].occurredAt,c.events[1].occurredAt);
  assert.equal(c.active,false);assert.equal(c.removed,0);
});
test('B09 month boundaries follow JST including leap years',()=>{
  for(const d of ['2027-03-01','2028-03-01','2028-01-01']){
    const t=Date.parse(d+'T00:00:00+09:00');
    assert.notEqual(month(t-1),month(t));assert.equal(month(t),d.slice(0,7));
  }
});
