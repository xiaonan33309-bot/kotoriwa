// This suite refuses to run against real projects and uses no provider credentials.
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { makeService, month, receipt } from '../access.mjs';
import { gateway, identity } from '../gateway.mjs';
import { Failure } from '../ippo.mjs';
import { randomUUID } from 'node:crypto';
import { purchaseCases } from './purchase-cases.mjs';
import { lifecycleCases } from './lifecycle-cases.mjs';
const project = 'demo-kotoriwa';
const { FIRESTORE_EMULATOR_HOST: fire, FIREBASE_AUTH_EMULATOR_HOST: authHost } = process.env;
assert.equal(fire, '127.0.0.1:8387');
assert.equal(authHost, '127.0.0.1:9399');
assert.equal(process.env.GCLOUD_PROJECT, project);
process.env.FUNCTIONS_EMULATOR = 'true';
const app = initializeApp({ projectId: project });
const db = getFirestore(app),
  auth = getAuth(app),
  now = Date.now();
const created = [],
  issued = [];
let hold = false;
const provider = {
  create: async (p) => {
    created.push(p.email);
    if (p.name === 'Conflict') throw new Failure('CONFLICT');
    if (p.name === 'Unknown') throw new Failure('UNCERTAIN');
    return 1234;
  },
  enter: async (id) => {
    issued.push(id);
    if (hold) await paid.update({ revoked: true });
    return { href: 'https://provider.invalid/sso/login?ticket=example', expiresAt: Date.now() + 60000 };
  },
};
let at = now;
const clock = () => at;
const service = makeService(db, provider, clock);
const fn = gateway({ auth, db, service, now: clock, identity: identity({ project, key: 'emulator' }) });
const email = 'mobile-' + randomUUID().slice(0, 10) + '@example.com';
let paid;
try {
  await purchaseCases(db,service,clock,t=>{at=t});
  await lifecycleCases(db);
  // Same timestamp on three pages. Only the failed items may be retried.
  {
    let t=Date.parse('2027-04-01T00:00:00+09:00');
    const ids=Array.from({length:101},(_,i)=>i+1);
    const fail=new Set([1,50,51,101]), completed=[], attempts=[], retryEvents=new Map();
    const batch=db.batch(), received=new Map(), boundary=t;
    for(const id of ids)batch.set(db.doc('ippoBindings/fixture-'+String(id).padStart(3,'0')),{
      state:'enabled',learnerId:id,providerStatus:'active',nextAt:Timestamp.fromMillis(t),entitledUntil:Timestamp.fromMillis(t)
    });
    const renewed='april-renewed', inactive='april-inactive', address='control@example.invalid';
    batch.set(db.doc('ippoBindings/'+inactive),{state:'enabled',learnerId:102,providerStatus:'suspended',nextAt:null});
    batch.set(db.doc('ippoBindings/'+renewed),{state:'enabled',learnerId:103,email:address,providerStatus:'active',
      nextAt:Timestamp.fromMillis(t),entitledUntil:Timestamp.fromMillis(t)});
    batch.set(db.doc('profiles/'+renewed),{email:address,sharingAt:Timestamp.fromMillis(t-5000)});
    batch.set(db.doc('memberships/'+renewed+'/months/2027-04'),{period:'2027-04',state:'paid',amountJPY:1000,
      currency:'JPY',store:'square',mode:'sandbox',paymentVerified:true,paidAt:Timestamp.fromMillis(t-1000),orderId:randomUUID()});
    await batch.commit();
    const s=makeService(db,{
      changes:async()=>({learners:[],cursor:null}),
      setStatus:async(id,ev)=>{
        attempts.push(id);
        assert.ok(ids.includes(id));assert.equal(ev.status,'suspended');
        if(fail.delete(id)){
          retryEvents.set(id,[ev.eventId,ev.occurredAt]);
          // One accepted event loses its response; the others have not been accepted.
          if(id===51)received.set(id,{at:t+250,event:ev.eventId});
          throw new Failure(id%2===0?'LIMIT':'UNCERTAIN');
        }
        if(retryEvents.has(id))assert.deepEqual([ev.eventId,ev.occurredAt],retryEvents.get(id));
        const first=received.get(id);
        if(first)assert.equal(first.event,ev.eventId);
        else received.set(id,{at:t+id,event:ev.eventId});
        completed.push(id);
        return {result:first?'duplicate':'applied',status:ev.status};
      }
    },()=>t);
    await assert.rejects(s.midnight(),/SYNCING/);
    assert.equal(attempts.length,101);
    assert.equal(new Set(completed).size,97);
    assert.equal(received.size,98);
    t+=90000;await s.midnight();
    assert.equal(completed.length,101);assert.equal(new Set(completed).size,101);
    assert.deepEqual(attempts.slice(101),[1,50,51,101]);
    assert.equal(received.size,101);assert.equal(received.get(51).at,boundary+250);
    assert.ok([...received.values()].every(v=>v.at>=boundary && month(v.at)==='2027-04'));
    const [a,b]=await db.getAll(db.doc('ippoBindings/'+inactive),db.doc('ippoBindings/'+renewed));
    assert.equal(a.data().providerStatus,'suspended');assert.equal(b.data().providerStatus,'active');
    assert.equal(month(b.data().nextAt.toMillis()),'2027-05');
    console.log('CASE B09 simulated April receipts 98 then 101, one accepted duplicate, active renewal unchanged, inactive excluded');
    console.log('CASE B09 101 due, 97 initial, 4 mixed LIMIT/UNCERTAIN retries with stable event IDs and timestamps');
    console.log('JST expiry across three Firestore pages, 101 processed and exactly 4 retried OK.');
  }
  await fn({ action: 'send', data: { email }, ip: '127.0.0.1' });
  await assert.rejects(fn({ action: 'send', data: { email }, ip: '127.0.0.1' }), /LIMIT/);
  const codes = await (
    await fetch('http://' + authHost + '/emulator/v1/projects/' + project + '/oobCodes')
  ).json();
  const code = codes.oobCodes.find((d) => d.email === email)?.oobCode;
  assert.ok(code);
  await assert.rejects(service.profile({ uid: randomUUID(), email }), /REGISTER/);
  const result = await fn({
    action: 'verify', data: { email, code, name: 'Pilot', nick: 'Test', register: true },
  });
  assert.equal(result.order, null);
  const token = result.idToken;
  const { uid } = await auth.verifyIdToken(token);
  const who = { uid, email, authTime: now };
  const call = (action, data = {}) => fn({ action, data, token });
  const link = 'memberships/' + uid + '/months/' + month(now);
  const record = {
    state: 'paid',
    paymentVerified: true,
    amountJPY: 2000,
    currency: 'JPY',
    paidAt: Timestamp.fromMillis(now),
    orderId: 'preview',
  };
  paid = db.doc(link);
  await assert.rejects(fn({ action: 'study', data: { uid, learner_id: 1234 } }), /AUTH/);
  await assert.rejects(call('study', { uid, learner_id: 1234, acceptSharing: true, ...record }), /DENIED/);
  assert.equal((await db.doc('profiles/' + uid).get()).data().sharingAt, undefined);
  await assert.rejects(call('pay', record), /ACTION/);
  await assert.rejects(call('consent'), /ACTION/);
  const path = 'http://' + fire + '/v1/projects/' + project + '/databases/(default)/documents/';
  for (const doc of [
    link,
    'ippoBindings/' + uid,
    'profiles/' + uid,
    'profiles/other',
    'authLimits/limit',
    'memberships/' + uid + '/history/previous',
    'squareOrders/fixture',
    'squarePayments/fixture',
    'closureRequests/' + uid,
    'ippoJobs/bootstrap',
  ]) {
    for (const loggedIn of [true, false]) {
      for (const method of ['GET', 'PATCH']) {
        const response = await fetch(path + doc, {
          method,
          headers: {
            ...(loggedIn ? { Authorization: 'Bearer ' + token } : {}),
            'Content-Type': 'application/json',
          },
          body: method === 'PATCH' ? '{"fields":{}}' : undefined,
        });
        assert.equal(response.status, 403, method + ' blocked by rules');
      }
    }
  }
  console.log(
    'Firebase email link login OK. All 40 direct REST reads and writes denied, including authenticated users.',
  );
  await paid.set(record);
  await assert.rejects(call('study'), /DENIED/);
  assert.equal(created.length, 0);
  const first = await call('study', { acceptSharing: true, learner_id: 999, uid: 'other' });
  assert.ok(first.href);
  await assert.rejects(service.enter(who), /LIMIT/);
  await Promise.all([service.provision(uid), service.provision(uid), service.provision(uid)]);
  assert.equal(created.length, 1);
  assert.deepEqual(issued, [1234]);
  // A returning learner needs one transaction plus the final revocation check.
  let postChecks = 0;
  const measured = makeService(
    {
      doc: (path) => db.doc(path),
      runTransaction: (work) => db.runTransaction(work),
      getAll: (...refs) => {
        postChecks++;
        return db.getAll(...refs);
      },
    },
    provider,
    clock,
  );
  at += 11000;
  const ticket = await measured.enter(who);
  assert.equal(postChecks, 1);
  assert.ok(ticket.href);
  assert.deepEqual(issued, [1234, 1234]);
  assert.equal(created.length, 1);
  const refreshed = await fn({ action: 'profile', data: { refreshToken: result.refreshToken } });
  assert.ok(refreshed.refreshed.idToken);
  assert.equal(refreshed.order.yen, 2000);
  at += 11000;
  hold = true;
  await assert.rejects(call('study'), /DENIED/);
  await assert.rejects(call('study'), /DENIED/);
  assert.equal(issued.length, 3);
  console.log(
    'Verified paid receipt, explicit consent, concurrent provisioning, UID binding, refresh and mid-request revocation OK.',
  );
  for (const name of ['Conflict', 'Unknown']) {
    const user = { ...who, uid: randomUUID() };
    await service.profile(user, { name, nick: 'Tester', register: true });
    await db.doc('memberships/' + user.uid + '/months/' + month(now)).set(record);
    const count = created.length;
    for (let i = 0; i < 2; i++)
      await assert.rejects(service.enter(user, true), name === 'Conflict' ? /CONFLICT/ : /SYNCING/);
    assert.equal(created.length, count + 1);
    const state=(await db.doc('ippoBindings/'+user.uid).get()).data();
    assert.equal(state.state,name==='Conflict'?'conflict':'retry');
    assert.ok(state.externalId);
  }
  const race = { ...who, uid: randomUUID() };
  await service.profile(race, { name: 'Race', nick: 'Test', register: true });
  await db.doc('memberships/' + race.uid + '/months/' + month(now)).set(record);
  const count = created.length;
  const results = await Promise.allSettled([1, 2, 3].map(() => service.enter(race, true)));
  assert.equal(created.length, count + 1);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  at = receipt(record, now).end;
  await assert.rejects(service.enter(race), /DENIED/);
  console.log('Registration, concurrent first access, ticket cooldown and JST month cutoff OK.');
  console.log('Conflicting and indeterminate account creations stop without a second call.');
  at = now;
  await assert.rejects(fn({action:'close',data:{confirm:'DELETE'}}), /AUTH/);
  await assert.rejects(call('close'), /ACTION/);
  await assert.rejects(call('close',{confirm:'DELETE',uid:race.uid}), /ACTION/);
  at += 6*60000;
  await assert.rejects(call('close',{confirm:'DELETE'}), /AUTH/);
  at = now;
  const closed = await call('close',{confirm:'DELETE'});
  assert.equal(closed.providerPending,true);
  assert.equal(closed.authPending,false);
  assert.ok(closed.requestId);
  await assert.rejects(auth.getUser(uid), e => e.code==='auth/user-not-found');
  await assert.rejects(call('profile'), /AUTH/);
  await assert.rejects(call('study'), /AUTH/);
  await assert.rejects(service.profile(who,{register:true}),/DENIED/);
  assert.equal((await db.doc('ippoBindings/'+uid).get()).exists,false);
  assert.deepEqual((await db.doc('profiles/'+uid).get()).data(),{blocked:true,closure:closed.requestId});
  const queued=(await db.doc('closureRequests/'+uid).get()).data();
  assert.equal(queued.learnerId,1234);
  assert.equal(queued.email,undefined);
  assert.equal((await db.doc('profiles/'+race.uid).get()).data().nick,'Test');
  const failed = await service.close(race,async()=>{throw Error('offline')});
  assert.equal(failed.authPending,true);
  await assert.rejects(service.enter(race,true),/DENIED/);
  const retried = await service.close(race,async()=>{});
  assert.equal(retried.authPending,false);
  assert.equal(retried.requestId,failed.requestId);
  console.log('Account deletion: confirmation, recent login, isolation, revocation and recovery OK.');
  {
    const email='assigned-'+randomUUID()+'@example.invalid', password=randomUUID();
    const origin='https://learning.invalid';
    const {uid}=await auth.createUser({email,password,emailVerified:false});
    const now=Date.now;
    const service=makeService(db,{origin,create:async()=>({id:4343,status:'active'}),
      enter:async()=>({expiresAt:now()+60000,href:origin}),courses:async()=>[]},now);
    const gate=gateway({auth,db,service,studyOrigin:origin,identity:identity({project,key:'emulator'})});
    const sign=(pwd=password)=>gate({action:'password',ip:'127.0.0.1',data:{email,password:pwd,audience:'learner'}});
    await assert.rejects(sign(),/AUTH/);
    await auth.setCustomUserClaims(uid,{kwSeat:{uid,email,origin,allowProvision:true}});
    await assert.rejects(sign(randomUUID()),/AUTH/);
    const login=await sign();
    assert.equal(login.windows.length,1);
    assert.ok(login.windows[0].end>now());
    const access=await gate({action:'study',token:login.idToken,data:{audience:'learner',acceptSharing:true}});
    assert.equal(access.href,origin);
    assert.equal((await db.collection('memberships/'+uid+'/months').get()).empty,true);
    const back=await gate({action:'profile',data:{audience:'learner',refreshToken:login.refreshToken}});
    assert.deepEqual(back.windows,login.windows);
    await auth.updateUser(uid,{disabled:true});
    await assert.rejects(gate({action:'courses',token:login.idToken,data:{audience:'learner'}}),/AUTH/);
    console.log('Assigned password, no email, no order, login, SSO, refresh and disable OK.');
  }
} finally {
  await db.terminate();
  await deleteApp(app);
}
