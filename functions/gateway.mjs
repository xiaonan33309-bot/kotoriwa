import { Failure, mailbox } from './ippo.mjs';
import { Timestamp } from 'firebase-admin/firestore';
import { createHash } from 'node:crypto';

export function identity({ key, project, request = fetch }) {
  if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project) || !key) throw new Failure('CONFIG');
  const emulator = process.env.FUNCTIONS_EMULATOR === 'true' && process.env.FIREBASE_AUTH_EMULATOR_HOST;
  if (emulator && !/^127\.0\.0\.1:[0-9]+$/.test(emulator)) throw new Failure('CONFIG');
  async function call(path, data, locale = 'en', refresh = false) {
    const base = refresh ? 'securetoken.googleapis.com' : 'identitytoolkit.googleapis.com';
    const url =
      (emulator ? 'http://' + emulator + '/' : 'https://') +
      base +
      '/v1/' +
      path +
      '?key=' +
      encodeURIComponent(key);
    const result = await request(url, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      headers: {
        'Content-Type': refresh ? 'application/x-www-form-urlencoded' : 'application/json',
        'X-Firebase-Locale': /^(zh-CN|ja|vi|en|ko|bn|th|es|de)$/.test(locale) ? locale : 'en',
      },
      body: refresh ? new URLSearchParams(data) : JSON.stringify(data),
    });
    if (!result.ok) throw new Failure(result.status === 429 ? 'LIMIT' : 'AUTH');
    return result.json();
  }
  return {
    send: async (email, locale) => {
      await call(
        'accounts:sendOobCode',
        {
          requestType: 'EMAIL_SIGNIN',
          email,
          canHandleCodeInApp: true,
          continueUrl: 'https://' + project + '.firebaseapp.com/',
        },
        locale,
      );
      return { ok: true };
    },
    verify: async (email, code) => {
      if (typeof code !== 'string' || !code || code.length > 2048) throw new Failure('AUTH');
      const r = await call('accounts:signInWithEmailLink', { email, oobCode: code });
      return { idToken: r.idToken, refreshToken: r.refreshToken };
    },
    renew: async (refreshToken) => {
      if (typeof refreshToken !== 'string' || !refreshToken || refreshToken.length > 4096)
        throw new Failure('AUTH');
      const r = await call(
        'token',
        { grant_type: 'refresh_token', refresh_token: refreshToken },
        'en',
        true,
      );
      return { idToken: r.id_token, refreshToken: r.refresh_token };
    },
  };
}
export function gateway({ db, auth, identity, service, now = Date.now }) {
  const principal = async (token) => {
    if (!token) throw new Failure('AUTH');
    const t = await auth.verifyIdToken(token, true).catch(() => null);
    if (
      !t?.email_verified ||
      !t.uid ||
      !Number.isFinite(t.auth_time) ||
      t.auth_time * 1000 + 30 * 86400000 <= now()
    )
      throw new Failure('AUTH');
    return { email: mailbox(t.email), uid: t.uid, authTime: t.auth_time * 1000 };
  };
  async function throttle(email, ip) {
    const keys = ['address:' + email, 'source:' + ip].map((v) =>
      db.doc('authLimits/' + createHash('sha256').update(v).digest('hex')),
    );
    await db.runTransaction(async (tx) => {
      const docs = await tx.getAll(...keys);
      for (let i = 0; i < keys.length; i++) {
        const prev = docs[i].data();
        const same = prev && prev.end.toMillis() > now();
        if (same && prev.sent >= (i ? 20 : 1)) throw new Failure('LIMIT');
        tx.set(keys[i], {
          end: same ? prev.end : Timestamp.fromMillis(now() + 60000),
          sent: same ? prev.sent + 1 : 1,
        });
      }
    });
  }
  return async ({ action, data = {}, token, ip }) => {
    if (action === 'send') {
      const email = mailbox(data.email);
      await throttle(email, ip);
      return identity.send(email, data.locale);
    }
    if (action === 'verify') {
      const email = mailbox(data.email);
      const tokens = await identity.verify(email, data.code);
      const who = await principal(tokens.idToken);
      if (who.email !== email) throw new Failure('AUTH');
      return { ...tokens, ...(await service.profile(who, data)) };
    }
    if (action === 'renew') {
      const tokens = await identity.renew(data.refreshToken);
      await principal(tokens.idToken);
      return tokens;
    }
    const who = await principal(token);
    if (action === 'profile') return service.profile(who);
    if (action === 'consent') {
      await service.agree(who);
      return { ok: true };
    }
    if (action === 'study') return service.enter(who);
    throw new Failure('ACTION');
  };
}
