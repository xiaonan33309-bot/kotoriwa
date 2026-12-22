import { Failure, mailbox, cleanName } from './ippo.mjs';
import { Timestamp } from 'firebase-admin/firestore';
import { randomUUID } from 'node:crypto';

const day = 86400000,
  japan = 9 * 3600000;
export const month = (ms) => new Date(ms + japan).toISOString().slice(0, 7);
function bounds(ms) {
  const local = new Date(ms + japan);
  const y = local.getUTCFullYear(),
    m = local.getUTCMonth();
  return [Date.UTC(y, m, 1) - japan, Date.UTC(y, m + 1, 1) - japan];
}
function millis(t) {
  return t instanceof Timestamp ? t.toMillis() : NaN;
}
function valid(uid) {
  if (
    !uid ||
    typeof uid !== 'string' ||
    uid.length > 128 ||
    /[\/\x00-\x1f]/.test(uid) ||
    uid === '.' ||
    uid === '..'
  )
    throw new Failure('AUTH');
}
export function receipt(r, now) {
  const [first, end] = bounds(now);
  if (
    !r ||
    r.state !== 'paid' ||
    r.paymentVerified !== true ||
    r.currency !== 'JPY' ||
    r.amountJPY !== 2000 ||
    typeof r.orderId !== 'string' ||
    !r.orderId.trim() ||
    !(millis(r.paidAt) <= now) ||
    r.revoked === true
  )
    return null;
  const start = Math.max(first, Math.floor((millis(r.paidAt) + japan) / day) * day - japan);
  if (!Number.isFinite(start) || now < start || now >= end) return null;
  return {
    start,
    end,
    period: month(now),
    id: r.orderId,
    yen: r.amountJPY,
    days: (end - start) / day,
    daysInMonth: (end - first) / day,
  };
}
export function makeService(db, provider, now = Date.now) {
  const docs = (uid) => {
    valid(uid);
    return {
      profile: db.doc('profiles/' + uid),
      link: db.doc('ippoBindings/' + uid),
      paid: db.doc('memberships/' + uid + '/months/' + month(now())),
    };
  };
  const allowed = (p, r, who) => {
    if (
      !p ||
      p.blocked === true ||
      p.closure ||
      !p.sharingAt ||
      !(millis(p.sharingAt) <= now()) ||
      !receipt(r, now()) ||
      (who && p.email !== who.email)
    )
      throw new Failure('DENIED');
    return p;
  };
  async function profile(who, data = {}) {
    const { profile, paid } = docs(who.uid);
    return db.runTransaction(async (tx) => {
      const [a, b] = await tx.getAll(profile, paid);
      const old = a.data(),
        email = mailbox(who.email);
      if (old && (old.email !== email || old.blocked || old.closure)) throw new Failure('DENIED');
      const record = old ?? {
        email,
        name: cleanName(data.name ?? email.split('@')[0].slice(0, 50)),
        nick: cleanName(data.nick ?? email.split('@')[0].slice(0, 50)),
      };
      if (!old) tx.create(profile, record);
      const order = receipt(b.data(), now());
      return {
        profile: { name: record.name, nick: record.nick, email },
        order,
        consented: !!record.sharingAt,
        authTime: who.authTime,
      };
    });
  }
  async function agree(who) {
    const { profile } = docs(who.uid);
    await db.runTransaction(async (tx) => {
      const p = (await tx.get(profile)).data();
      if (!p || p.blocked || p.closure || p.email !== who.email) throw new Failure('DENIED');
      if (!p.sharingAt) tx.update(profile, { sharingAt: Timestamp.fromMillis(now()) });
    });
  }
  // Only the holder of the transaction's claim can call create. A timeout or competing
  // email needs reconciliation, even on a later trigger delivery. Never guess the ID.
  async function binding(uid, who) {
    const { profile, link, paid } = docs(uid);
    const claim = randomUUID();
    const plan = await db.runTransaction(async (tx) => {
      const [a, b, c] = await tx.getAll(profile, paid, link);
      const p = allowed(a.data(), b.data(), who);
      if (paid.id !== month(now())) throw new Failure('DENIED');
      const current = c.data();
      if (current?.state === 'enabled' && current.email === p.email) return { id: current.learnerId };
      if (current)
        throw new Failure(
          current.state === 'conflict'
            ? 'CONFLICT'
            : current.state === 'syncing'
              ? 'SYNCING'
              : 'REVIEW',
        );
      tx.create(link, {
        claim,
        state: 'syncing',
        email: p.email,
        claimedAt: Timestamp.fromMillis(now()),
      });
      return { profile: p };
    });
    if (plan.id) return { id: plan.id, created: false, period: paid.id };
    let id;
    try {
      id = await provider.create(plan.profile);
    } catch (e) {
      const state = e instanceof Failure && e.message === 'CONFLICT' ? 'conflict' : 'review';
      await db.runTransaction(async (tx) => {
        const old = (await tx.get(link)).data();
        if (old?.claim === claim && old.state === 'syncing') tx.update(link, { state });
      });
      throw new Failure(state === 'conflict' ? 'CONFLICT' : 'REVIEW');
    }
    await db.runTransaction(async (tx) => {
      const old = (await tx.get(link)).data();
      if (old?.claim !== claim || old.state !== 'syncing') throw new Failure('REVIEW');
      tx.update(link, { learnerId: id, state: 'enabled' });
    });
    return { id, created: true, period: paid.id };
  }
  async function provision(uid) {
    return (await binding(uid)).id;
  }
  async function enter(who) {
    const uid = who.uid;
    const { id, created, period } = await binding(uid, who);
    const { profile, paid, link } = docs(uid);
    if (period !== paid.id) throw new Failure('DENIED');
    async function check() {
      const [a, b, c] = await db.getAll(profile, paid, link);
      allowed(a.data(), b.data(), who);
      if (paid.id !== month(now()) || c.data()?.learnerId !== id || c.data()?.state !== 'enabled')
        throw new Failure('DENIED');
      return receipt(b.data(), now()).end;
    }
    // A bound account just passed all three checks in the transaction. Only
    // creation has a network gap before issuance. Always re-check after issuance.
    if (created) await check();
    const ticket = await provider.enter(id);
    const until = Math.min(await check(), who.authTime + 30 * day);
    if (until <= now() || ticket.expiresAt <= now() + 1000) throw new Failure('EXPIRED');
    return { ...ticket, until };
  }
  return { profile, agree, provision, enter };
}
