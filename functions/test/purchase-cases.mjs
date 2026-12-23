import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { month, nextMonth } from '../access.mjs';
import { billing, bundle, sku } from '../billing.mjs';
import { Failure } from '../ippo.mjs';

// Emulators only. This double stands in for Apple's verifier, never for the
// durable access checks. No private key, store credentials or live merchant.
export async function purchaseCases(db, service, getTime, setTime) {
  const start = getTime();
  const now = Date.parse('2026-12-31T14:59:30.000Z');
  setTime(now);
  const who = { uid: randomUUID(), email: 'sandbox@example.invalid', authTime: now };
  const other = { ...who, uid: randomUUID(), email: 'other@example.invalid' };
  for (const u of [who, other])
    await service.profile(u, { name: 'Store', nick: 'Sandbox', register: true });
  let payload = {},
    type = 'ONE_TIME_CHARGE';
  const signed = 'demo.signed.transaction';
  const verifier = {
    transaction: async (s) => {
      if (s !== signed) throw new Failure('TRANSACTION');
      return payload;
    },
    notification: async (s) => {
      if (s !== 'demo.signed.notice') throw new Failure('TRANSACTION');
      return { notificationType: type, data: { signedTransactionInfo: signed } };
    },
  };
  const pay = billing(db, verifier, 'Sandbox', getTime);
  assert.equal(month(now), '2026-12');
  assert.equal(nextMonth(now), '2027-01');
  assert.equal(pay.prepare, undefined);
  // Simulate receipts left by older releases, without an endpoint to start a new purchase.
  async function historicIntent(user, period) {
    const appAccountToken = randomUUID();
    const at = Timestamp.fromMillis(now);
    const batch = db.batch();
    batch.create(db.doc('appleIntents/' + appAccountToken), { uid:user.uid, period, preparedAt:at });
    batch.create(db.doc('memberships/' + user.uid + '/months/' + period), {
      state:'pending', intent:appAccountToken, startedAt:at
    });
    await batch.commit();
    return { appAccountToken };
  }
  const options = await historicIntent(who, month(now));
  const base = {
    transactionId: '1234567890',
    appAccountToken: options.appAccountToken,
    bundleId: bundle,
    productId: sku,
    quantity: 1,
    inAppOwnershipType: 'PURCHASED',
    storefront: 'JPN',
    purchaseDate: now,
    signedDate: now,
    currency: 'JPY',
    price: 2000000,
    type: 'Non-Renewing Subscription',
    environment: 'Sandbox',
  };
  for (const bad of [
    { environment: 'Production' },
    { bundleId: 'bad' },
    { productId: 'wrong' },
    { storefront: 'USA' },
    { price: 2000 },
    { currency: 'USD' },
    { quantity: 2 },
    { purchaseDate: now + 86400000 },
    { transactionId: 'invalid/id' },
  ]) {
    payload = { ...base, ...bad };
    await assert.rejects(pay.settle(who, signed), /TRANSACTION/);
  }
  payload = base;
  await assert.rejects(pay.settle(other, signed), /DENIED/);
  await assert.rejects(pay.settle(who, 'not-signed'), /TRANSACTION/);
  await assert.rejects(pay.notify('fake.apple.notification'), /TRANSACTION/);
  assert.equal((await service.profile(who)).order, null);
  const paid = await Promise.all([
    pay.settle(who, signed),
    pay.settle(who, signed),
    pay.notify('demo.signed.notice'),
  ]);
  assert.equal(paid[0].status, 'paid');
  assert.equal((await service.profile(who)).order.yen, 2000);
  const upcoming = await historicIntent(who, nextMonth(now));
  payload = { ...base, transactionId: '1234567891', appAccountToken: upcoming.appAccountToken };
  await pay.settle(who, signed);
  assert.equal((await service.profile(who)).upcoming.period, '2027-01');
  assert.equal((await service.profile(who)).upcoming.start, now + 30000);
  payload = base;
  type = 'REFUND';
  await pay.notify('demo.signed.notice');
  assert.equal((await service.profile(who)).order, null);
  assert.equal((await pay.settle(who, signed)).status, 'refunded');
  await assert.rejects(service.enter(who, true), /DENIED/);
  const late = await historicIntent(other, month(now));
  setTime(now + 30001);
  const rollover = await service.profile(who);
  assert.equal(rollover.order.period, '2027-01');
  assert.equal(rollover.upcoming, null);
  payload = {
    ...base,
    transactionId: '1234567892',
    appAccountToken: late.appAccountToken,
    purchaseDate: getTime(),
    signedDate: getTime(),
  };
  assert.equal((await pay.settle(other, signed)).status, 'review');
  assert.equal((await service.profile(other)).order, null);
  setTime(start);
  console.log(
    'Apple simulated verified fixtures: binding, amount, region, environment, duplicate, refund, delayed approval and JST rollover OK',
  );
}
