// This suite refuses to run against real projects and uses no provider credentials.
import assert from 'node:assert/strict';
import { initializeApp, deleteApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { makeService, month } from '../access.mjs';
import { gateway, identity } from '../gateway.mjs';
import { Failure } from '../ippo.mjs';
import { randomUUID } from 'node:crypto';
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
const service = makeService(db, provider);
const fn = gateway({ auth, db, service, identity: identity({ project, key: 'emulator' }) });
const email = 'mobile-' + randomUUID().slice(0, 10) + '@example.com';
let paid;
try {
  await fn({ action: 'send', data: { email }, ip: '127.0.0.1' });
  const codes = await (
    await fetch('http://' + authHost + '/emulator/v1/projects/' + project + '/oobCodes')
  ).json();
  const code = codes.oobCodes.find((d) => d.email === email)?.oobCode;
  assert.ok(code);
  const result = await fn({ action: 'verify', data: { email, code, name: 'Pilot', nick: 'Test' } });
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
  await assert.rejects(call('study', { uid, learner_id: 1234, ...record }), /DENIED/);
  const path = 'http://' + fire + '/v1/projects/' + project + '/databases/(default)/documents/';
  for (const doc of [
    link,
    'ippoBindings/' + uid,
    'profiles/' + uid,
    'profiles/other',
    'authLimits/limit',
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
    'Firebase email link login OK. All 20 direct REST reads and writes denied, including authenticated users.',
  );
  await paid.set(record);
  await assert.rejects(call('study'), /DENIED/);
  assert.equal(created.length, 0);
  await call('consent');
  await Promise.allSettled([service.provision(uid), service.provision(uid), service.provision(uid)]);
  assert.equal(created.length, 1);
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
  );
  const ticket = await measured.enter(who);
  assert.equal(postChecks, 1);
  assert.ok(ticket.href);
  await call('study', { learner_id: 999, uid: 'other' });
  assert.deepEqual(issued, [1234, 1234]);
  assert.equal(created.length, 1);
  const refreshed = await call('renew', { refreshToken: result.refreshToken });
  assert.ok(refreshed.idToken);
  hold = true;
  await assert.rejects(call('study'), /DENIED/);
  await assert.rejects(call('study'), /DENIED/);
  assert.equal(issued.length, 3);
  console.log(
    'Verified paid receipt, explicit consent, concurrent provisioning, UID binding, refresh and mid-request revocation OK.',
  );
  for (const name of ['Conflict', 'Unknown']) {
    const user = { ...who, uid: randomUUID() };
    await service.profile(user, { name, nick: 'Tester' });
    await service.agree(user);
    await db.doc('memberships/' + user.uid + '/months/' + month(now)).set(record);
    const count = created.length;
    for (let i = 0; i < 2; i++)
      await assert.rejects(service.provision(user.uid), name === 'Conflict' ? /CONFLICT/ : /REVIEW/);
    assert.equal(created.length, count + 1);
  }
  console.log('Conflicting and indeterminate account creations stop without a second call.');
} finally {
  await db.terminate();
  await deleteApp(app);
}
