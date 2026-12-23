import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { makeService,month } from '../access.mjs';
import { Failure } from '../ippo.mjs';

export async function lifecycleCases(db) {
  let t=Date.parse('2026-12-31T23:59:00+09:00');
  const uid=randomUUID(), who={uid,email:'example@example.com',authTime:t};
  const profile=db.doc('profiles/'+uid), link=db.doc('ippoBindings/'+uid);
  const order=()=>db.doc('memberships/'+uid+'/months/'+month(t));
  const purchase=()=>({period:month(t),state:'paid',amountJPY:2000,currency:'JPY',
    paymentVerified:true,paidAt:Timestamp.fromMillis(t),orderId:randomUUID()});
  let granted=false,seen=0,firstCreate,removeCalls=0,failOnce=false;
  const status=[],scopes=[],logs=[];
  const c=makeService(db,{
    async create(data){ firstCreate=data.externalId;return {id:78901,status:'active',created:true}; },
    async enter(id,courseId){assert.equal(id,78901);assert.equal(courseId,17);return {href:'example',expiresAt:t+60000};},
    async courses(){return [{id:17},{id:18}]},
    async detail(id){return {id,children:[]}},
    async setCourses(id,ids){scopes.push(ids);return ids??[17,18]},
    async setStatus(id,ev){
      assert.equal(id,78901);
      status.push(ev);
      if(failOnce){failOnce=false;throw new Failure('UNCERTAIN')}
      return {result:'applied',status:ev.status};
    },
    async changes(since,cursor){logs.push([since,cursor]);return {learners:[],cursor:cursor?null:'next'};},
    async consent(id,v){granted=v;return {consent:v}},
    async results(){assert.ok(granted);seen++;return {minutes:35,prediction:null}},
    async remove(id){assert.equal(id,78901);removeCalls++}
  },()=>t);
  await c.profile(who,{register:true,name:'Demo',nick:'Test',locale:'ko'});
  await assert.rejects(c.catalog(who),/DENIED/);
  await order().set(purchase());
  assert.equal((await c.catalog(who)).courses.length,2);
  assert.equal(firstCreate,undefined);
  await c.enter(who,true,17);
  assert.equal((await link.get()).data().externalId,firstCreate);
  await assert.rejects(c.results(who),/CONSENT/);
  await c.dataConsent(who,true);
  assert.equal((await c.results(who)).results.minutes,35);
  assert.equal(seen,1);
  await order().update({visibleCourseIds:[17]}); await c.changed(uid,t);
  assert.equal((await c.catalog(who,17)).course.id,17);
  await assert.rejects(c.catalog(who,18),/COURSE/);
  t+=60000;
  await c.midnight();
  assert.equal(status[0].status,'suspended');
  await c.midnight();
  assert.equal(status.length,1);
  assert.equal(logs[0][0],logs[1][0]);
  await c.dataConsent(who,false);
  assert.equal(granted,false);
  t+=10000;
  await order().set(purchase());await c.changed(uid,t);
  assert.equal(status[1].status,'active');
  assert.deepEqual(scopes,[[17],null]);
  await assert.rejects(c.results(who),/CONSENT/);
  await order().update({revoked:true});failOnce=true;
  await assert.rejects(c.changed(uid,t),/UNCERTAIN/);
  t+=5000;await c.changed(uid,t);
  assert.equal(status[2].eventId,status[3].eventId);
  assert.equal(status[2].occurredAt,status[3].occurredAt);
  await order().set(purchase());await c.changed(uid,t);
  const future=purchase();t=Date.parse('2027-02-01T00:00:00+09:00');
  await order().set({...future,period:month(t)});
  const before=status.length;await c.midnight();assert.equal(status.length,before);
  assert.equal((await link.get()).data().entitledUntil.toMillis(),Date.parse('2027-03-01T00:00:00+09:00'));
  const out=await c.close(who,async()=>{});
  assert.equal(out.providerPending,false);assert.equal(removeCalls,1);
  assert.equal((await profile.get()).data().blocked,true);
  console.log('IPPO v2: paid directory, separate consent, expiry, renewal, refund retry, scope, reconciliation and deletion OK');
}
