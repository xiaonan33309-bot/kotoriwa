// Customer data from the device cannot determine the actual product, amount,
// identity, purchase time or refund status. Use Apple's verified payload only.
import { randomUUID } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { Failure } from './ippo.mjs';
import { month, nextMonth } from './access.mjs';

export const sku = 'app.kotoriwa.ios.membership.month';
export const bundle = 'app.kotoriwa.ios';
export const appId = 6850769887;
const tokenFormat = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const signedFormat = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
function checkSignatureInput(text, limit) {
  if (typeof text !== 'string' || text.length > limit || !signedFormat.test(text))
    throw new Failure('TRANSACTION');
}
function account(p, who) {
  if (!p || p.blocked || p.closure || p.email !== who.email) throw new Failure('DENIED');
}
function validate(x, environment, now) {
  if (
    !x ||
    x.bundleId !== bundle ||
    x.productId !== sku ||
    x.environment !== environment ||
    x.type !== 'Non-Renewing Subscription' ||
    x.inAppOwnershipType !== 'PURCHASED' ||
    x.quantity !== 1 ||
    x.storefront !== 'JPN' ||
    x.currency !== 'JPY' ||
    x.price !== 2000000 ||
    typeof x.transactionId !== 'string' ||
    !/^\d{1,30}$/.test(x.transactionId) ||
    typeof x.appAccountToken !== 'string' ||
    !tokenFormat.test(x.appAccountToken.toLowerCase()) ||
    !Number.isSafeInteger(x.purchaseDate) ||
    x.purchaseDate < 1 ||
    x.purchaseDate > now + 300000 ||
    !Number.isSafeInteger(x.signedDate) ||
    x.signedDate < x.purchaseDate ||
    x.signedDate > now + 300000
  )
    throw new Failure('TRANSACTION');
}
export function billing(db, verifier, environment, now = Date.now) {
  const profile = (uid) => db.doc('profiles/' + uid);
  const slot = (uid, period) => db.doc('memberships/' + uid + '/months/' + period);
  const intent = (token) => db.doc('appleIntents/' + token);
  async function prepare(who, period) {
    const t = now();
    if (period !== month(t) && period !== nextMonth(t)) throw new Failure('PERIOD');
    const payment = slot(who.uid, period);
    const token = randomUUID();
    return db.runTransaction(async (tx) => {
      const [p, r] = await tx.getAll(profile(who.uid), payment);
      account(p.data(), who);
      const record = r.data();
      if (record?.state === 'paid' && !record.revoked) throw new Failure('ALREADY');
      if (record?.state === 'pending' && record.intent) {
        if (record.startedAt.toMillis() + 120000 > t) throw new Failure('PENDING');
        tx.update(payment, { startedAt: Timestamp.fromMillis(t) });
        return { productId: sku, period, appAccountToken: record.intent };
      }
      if (record && !['refunded', 'cancelled'].includes(record.state)) throw new Failure('REVIEW');
      tx.create(intent(token), { uid: who.uid, period, preparedAt: Timestamp.fromMillis(t) });
      tx.set(payment, { state: 'pending', intent: token, startedAt: Timestamp.fromMillis(t) });
      return { productId: sku, period, appAccountToken: token };
    });
  }
  async function apply(x, who, kind = 'PURCHASE') {
    const t = now();
    validate(x, environment, t);
    const token = x.appAccountToken.toLowerCase();
    const id = x.transactionId;
    const event = db.doc('appleTransactions/' + environment + '-' + id);
    const revoked = x.revocationDate != null || ['REFUND', 'REVOKE'].includes(kind);
    const result = await db.runTransaction(async (tx) => {
      const [req, prior] = await tx.getAll(intent(token), event);
      const target = req.data(),
        old = prior.data();
      if (!target || (who && target.uid !== who.uid) || (old && old.intent !== token))
        throw new Failure('DENIED');
      const { period, uid } = target;
      const payment = slot(uid, period);
      const [p, r] = await tx.getAll(profile(uid), payment);
      if (who) account(p.data(), who);
      const current = r.data();
      if (old?.revoked || old?.status === 'review') return old.status;
      if (prior.exists && !revoked) return 'paid';
      const row = {
        intent: token,
        period,
        amountJPY: 2000,
        paidAt: Timestamp.fromMillis(x.purchaseDate),
        signedAt: Timestamp.fromMillis(x.signedDate),
        revoked,
      };
      if (revoked) {
        tx.set(event, { ...row, status: 'refunded' });
        if (current?.intent === token && (!current.orderId || current.orderId === id))
          tx.update(payment, { state: 'refunded', revoked: true, paymentVerified: false, orderId: id });
        return 'refunded';
      }
      // Do not silently reassign a delayed or duplicate transaction to another month.
      if (
        !p.exists ||
        p.data().closure ||
        p.data().blocked ||
        current?.intent !== token ||
        current.state !== 'pending' ||
        x.purchaseDate + 300000 < target.preparedAt.toMillis() ||
        ![month(x.purchaseDate), nextMonth(x.purchaseDate)].includes(period)
      ) {
        tx.set(event, { ...row, status: 'review' });
        return 'review';
      }
      tx.set(event, { ...row, status: 'paid' });
      if (period === nextMonth(t)) tx.update(profile(uid), { nextPeriod: period });
      tx.set(payment, {
        state: 'paid',
        paymentVerified: true,
        orderId: id,
        period,
        intent: token,
        store: 'apple',
        amountJPY: 2000,
        currency: 'JPY',
        environment,
        paidAt: row.paidAt,
        revoked: false,
      });
      return 'paid';
    });
    return { status: result, transactionId: id };
  }
  async function settle(who, signed) {
    checkSignatureInput(signed, 14500);
    const x = await verifier.transaction(signed);
    return apply(x, who);
  }
  async function notify(signed) {
    checkSignatureInput(signed, 62500);
    const msg = await verifier.notification(signed);
    if (msg.notificationType === 'TEST') return;
    if (!['REFUND', 'REVOKE', 'ONE_TIME_CHARGE'].includes(msg.notificationType)) return;
    const value = msg.data?.signedTransactionInfo;
    checkSignatureInput(value, 14500);
    const x = await verifier.transaction(value);
    if (x.productId !== sku) return;
    await apply(x, null, msg.notificationType);
  }
  return { prepare, settle, notify };
}
