const { test } = require('node:test');
const assert = require('node:assert/strict');
const { CloudServices, codeFromLink } = require('../build/firebase.js');
const { connectedScreen, mockOffer, DAY } = require('../build/domain.js');
const { screens } = require('../build/screens.js');
const { randomUUID } = require('node:crypto');
const cfg = {
  endpoint: 'https://gateway.invalid/kotoriwa',
  host: 'https://provider.invalid',
  authHost: 'test.firebaseapp.com',
};
const email = 'learner@example.com';
const action = 'https://' + cfg.authHost + '/__/auth/action?mode=signIn&oobCode=demo';
test('only the configured Firebase action domain supplies login codes', () => {
  assert.equal(codeFromLink(action, cfg.authHost), 'demo');
  assert.equal(
    codeFromLink(
      action.replace('test.firebaseapp.com', 'test.firebaseapp.com.evil.invalid'),
      cfg.authHost,
    ),
    '',
  );
  assert.equal(codeFromLink(action.replace('signIn', 'resetPassword'), cfg.authHost), '');
});
test('mobile never sends UID or learner ID, coalesces simultaneous entries, and fails closed', async () => {
  const calls = [];
  let wrong = false;
  const adapter = new CloudServices(cfg, async (url, opts) => {
    assert.equal(url, cfg.endpoint);
    const { action, data } = JSON.parse(opts.body);
    calls.push(action);
    if (action === 'verify')
      return Response.json({
        profile: { email, name: 'demo', nick: 'test' },
        authTime: Date.now(),
        idToken: randomUUID(),
        refreshToken: randomUUID(),
        order: { ...mockOffer(Date.now(), 0), id: 'paid' },
        consented: true,
      });
    assert.equal(action, 'study');
    assert.deepEqual(data, {});
    return Response.json({
      href: (wrong ? 'https://other.invalid' : cfg.host) + '/sso/login?ticket=sample',
      expiresAt: Date.now() + 60000,
      until: Date.now() + 600000,
    });
  });
  assert.equal((await adapter.ippo.open('C01')).kind, 'reauth');
  await adapter.account.verify(email, action);
  const [first, second] = await Promise.all([adapter.ippo.open('L05'), adapter.ippo.open('L05')]);
  assert.equal(first.kind, 'hosted');
  assert.equal(second.kind, 'hosted');
  assert.deepEqual(calls, ['verify', 'study']);
  wrong = true;
  assert.equal((await adapter.ippo.open('L05')).kind, 'error');
  await assert.rejects(adapter.billing.create(), /UNAVAILABLE/);
  await adapter.account.signOut();
  assert.equal((await adapter.ippo.open('L05')).kind, 'reauth');
});

test('guest and unpaid accounts cannot navigate to learning or start a ticket request', async () => {
  const calls = [];
  const adapter = new CloudServices(cfg, async (_, opts) => {
    const body = JSON.parse(opts.body);
    calls.push(body.action);
    assert.equal(body.action, 'verify');
    return Response.json({
      profile: { email, name: 'demo', nick: 'test' }, authTime: Date.now(),
      idToken: randomUUID(), refreshToken: randomUUID(), order: null, consented: false,
    });
  });
  const targets = Object.keys(screens).filter(id => /^(H01|L|C|F|D05|D08|D12|D13)/.test(id));
  for (const target of targets) assert.equal(connectedScreen(target, adapter.user), 'A01');
  assert.equal((await adapter.ippo.open('C01', true)).kind, 'reauth');
  await adapter.account.verify(email, action);
  for (const target of targets) assert.equal(connectedScreen(target, adapter.user), 'H02');
  assert.equal((await adapter.ippo.open('F04', true)).kind, 'denied');
  assert.equal(connectedScreen('M01', adapter.user), 'M01');
  assert.equal(connectedScreen('M07', adapter.user), 'H02');
  assert.equal(adapter.catalog.categories.length, 0);
  assert.deepEqual(calls, ['verify']);
});
test('sharing and credential renewal accompany the next ticket with no extra call', async () => {
  const calls = [];
  const adapter = new CloudServices(cfg, async (_, opts) => {
    const body = JSON.parse(opts.body);
    calls.push(body.action);
    if (body.action === 'verify')
      return Response.json({
        profile: { email, name: 'demo', nick: 'test' }, authTime: Date.now(),
        idToken: randomUUID(), refreshToken: randomUUID(),
        order: { ...mockOffer(Date.now(), 0), id: 'order' }, consented: false,
      });
    assert.equal(body.action, 'study');
    assert.equal(body.data.acceptSharing, true);
    assert.equal(typeof body.data.refreshToken, 'string');
    assert(!opts.headers.Authorization);
    return Response.json({
      refreshed: { idToken: randomUUID(), refreshToken: randomUUID() },
      href: cfg.host + '/sso/login?ticket=example',
      expiresAt: Date.now() + 59000,
      until: Date.now() + DAY,
    });
  });
  await adapter.account.verify(email, action);
  assert.equal((await adapter.ippo.open('C01')).kind, 'denied');
  adapter.renewAt = 0;
  const grant = await adapter.ippo.open('C01', true);
  assert.equal(grant.kind, 'hosted');
  assert(!adapter.needsConsent);
  assert(grant.until <= adapter.user.sessionUntil);
  assert.equal(connectedScreen('F03', adapter.user), 'H01');
  assert.equal(connectedScreen('H01', adapter.user, grant.until + 32 * DAY), 'S02');
  adapter.user.sessionUntil = Date.now() - 1;
  assert.equal((await adapter.ippo.open('C01')).kind, 'reauth');
  assert.deepEqual(calls, ['verify', 'study']);
});
