import test from 'node:test';
import assert from 'node:assert/strict';
import { ippo } from '../ippo.mjs';
import { receipt } from '../access.mjs';
import { burstFilter } from '../gateway.mjs';
import { Timestamp } from 'firebase-admin/firestore';
import { randomUUID } from 'node:crypto';
const now = Date.parse('2026-12-31T23:59:45+09:00');
const origin = 'https://provider.invalid';
const token = randomUUID();
const profile = { email: 'TEST@Example.com', name: 'Rafi', nick: 'RF', extra: 'ignore' };
const emit = (data) => Response.json({ status: 200, data });
test('burst limits reject repeated use before I/O, then expire without a scheduler', () => {
  let time = now;
  const limit = burstFilter(() => time);
  limit('send', 'one', 1);
  assert.throws(() => limit('send', 'one', 1), /LIMIT/);
  limit('send', 'two', 1);
  limit('verify', 'one', 1);
  time += 60000;
  limit('send', 'one', 1);
});
test('only the three supported profile fields go to provisioning', async () => {
  const client = ippo({
    origin,
    token,
    request: async (url, opts) => {
      assert.equal(url, origin + '/api/learners');
      assert.equal(opts.redirect, 'error');
      assert.equal(opts.method, 'POST');
      assert.ok(opts.headers['X-API-Token'] === token);
      assert.deepEqual(JSON.parse(opts.body), {
        email: 'test@example.com',
        display_name: 'RF',
        first_name: 'Rafi',
      });
      return emit({ learner_id: 123, created: true, email: 'test@example.com' });
    },
  });
  assert.equal(await client.create(profile), 123);
  await assert.rejects(client.create({ ...profile, nick: 'a'.repeat(51) }), /PROFILE/);
});
test('SSO carries only the bound learner and encodes the ticket once', async () => {
  const client = ippo({
    origin,
    token,
    now: () => now,
    request: async (url, opts) => {
      assert.equal(url, origin + '/api/sso/tickets');
      assert.deepEqual(JSON.parse(opts.body), { learner_id: 99 });
      return emit({ ticket: 'a+b?%=/', expires_at: new Date(now + 60000).toISOString() });
    },
  });
  const r = await client.enter(99);
  assert.equal(r.studyOrigin,origin);
  assert.equal(new URL(r.href).searchParams.get('ticket'), 'a+b?%=/');
  assert(!JSON.stringify(r).includes(token));
  await assert.rejects(client.enter(-4), /UNBOUND/);
});
test('ambiguous creation and provider errors are sanitized and never automatically retried', async () => {
  for (const [status, expected] of [
    [400, 'PROFILE'],
    [401, 'CONFIG'],
    [403, 'DISABLED'],
    [404, 'UNBOUND'],
    [409, 'CONFLICT'],
    [429, 'LIMIT'],
    [500, 'UNCERTAIN'],
  ]) {
    let count = 0;
    const client = ippo({
      origin,
      token,
      request: async () => {
        count++;
        return new Response('private provider message', { status });
      },
    });
    await assert.rejects(client.create(profile), (e) => e.message === expected);
    assert.equal(count, 1);
  }
  const client = ippo({ origin, token, request: async () => emit({ created: false, learner_id: 7 }) });
  await assert.rejects(client.create(profile), /UNCERTAIN/);
});
test('deny past tickets, unknown identities and wrong payment details', async () => {
  const client = ippo({
    origin,
    token,
    now: () => now,
    request: async () => emit({ ticket: 'example', expires_at: new Date(now - 1).toISOString() }),
  });
  await assert.rejects(client.enter(1), /EXPIRED/);
  const r = {
    state: 'paid',
    paymentVerified: true,
    orderId: 'demo',
    currency: 'JPY',
    paidAt: Timestamp.fromMillis(now),
    amountJPY: 2000,
  };
  assert.equal(receipt(r, now).end, now + 15000);
  for (const patch of [
    { state: 'refunded' },
    { amountJPY: 1 },
    { currency: 'USD' },
    { paymentVerified: false },
    { paidAt: now },
    { revoked: true },
  ])
    assert.equal(receipt({ ...r, ...patch }, now), null);
});
