const { test } = require('node:test');
const assert = require('node:assert/strict');
const { CloudServices, codeFromLink } = require('../build/firebase.js');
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
        order: null,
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
