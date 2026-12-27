import { Failure, mailbox } from './ippo.mjs';
import { billingPaths, billingMode } from './access.mjs';
import { Timestamp, FieldPath } from 'firebase-admin/firestore';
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
    if (!result.ok) throw new Failure(result.status===429?'LIMIT':
      result.status===408 || result.status>=500 ? 'UNAVAILABLE' : 'AUTH');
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
    password: async (email, password) => {
      const r = await call('accounts:signInWithPassword', { email, password, returnSecureToken: true });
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
    // Self-service deletion only. Never grant a public gateway admin user-deletion permissions.
    remove: async (idToken) => {
      await call('accounts:delete', { idToken });
    },
  };
}
// A bounded, disposable burst filter ahead of Auth and Firestore. No timers,
// background jobs, raw addresses or credentials. Durable limits live in Firestore.
export function burstFilter(now = Date.now) {
  const counts = new Map();
  let start = now();
  return (kind, value, limit) => {
    if (now() - start >= 60000) {
      counts.clear();
      start = now();
    }
    const key = createHash('sha256').update(kind + ':' + value).digest('hex');
    const n = counts.get(key) ?? 0;
    if (n >= limit || (!n && counts.size >= 4096)) throw new Failure('LIMIT');
    counts.set(key, n + 1);
  };
}
// Learning clients only need server-verified intervals. Web account responses stay unchanged.
export function learningView(value) {
  const {profile,authTime,consented,dataConsent,order,upcoming,accessState}=value;
  const windows=[value.assignedWindow,order,upcoming,value.extraWindow].filter(Boolean).map(({start,end})=>({start,end}));
  return {profile,authTime,consented,dataConsent,windows,...(accessState ? {accessState} : {})};
}
export function gateway({ db, auth, identity, service, store, checkout, studyOrigin, studyTenant=null, now = Date.now, burst = burstFilter(now) }) {
  const principal = async (token) => {
    if (!token) throw new Failure('AUTH');
    const t = await auth.verifyIdToken(token, true).catch(err => {
      if(['auth/argument-error','auth/invalid-id-token','auth/id-token-expired','auth/id-token-revoked',
          'auth/user-disabled','auth/user-not-found','auth/invalid-argument'].includes(err?.code)) return null;
      throw new Failure('UNAVAILABLE');
    });
    if (
      !t?.uid || !t.email || t.auth_time * 1000 > now() + 30000 ||
      !Number.isFinite(t.auth_time) ||
      t.auth_time * 1000 + 30 * 86400000 <= now()
    )
      throw new Failure('AUTH');
    const who = { email: mailbox(t.email), uid: t.uid, authTime: t.auth_time * 1000 };
    // Only Firebase Admin can issue this claim. Bind a seat to one identity
    // and learning tenant. A copied claim or a changed address cannot enroll.
    if (t.kwSeat !== undefined) {
      if (!studyOrigin || t.kwSeat?.origin !== studyOrigin || (t.kwSeat?.tenant??null)!==studyTenant || t.kwSeat.uid !== who.uid ||
          t.kwSeat.email !== who.email || t.firebase?.sign_in_provider !== 'password') throw new Failure('AUTH');
      return { ...who, assigned: true, canProvision: t.kwSeat.allowProvision === true };
    }
    if (t.email_verified !== true) throw new Failure('AUTH');
    return who;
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
    if (!['send', 'verify', 'password', 'profile', 'study', 'close', 'appleVerify',
      'orders', 'squareCheckout', 'courses', 'course', 'dataConsent', 'results'].includes(action)) throw new Failure('ACTION');
    if (action === 'send') {
      const email = mailbox(data.email);
      burst('send', ip, 20);
      burst('address', email, 1);
      await throttle(email, ip);
      return identity.send(email, data.locale);
    }
    if (action === 'password') {
      if (token || data.audience !== 'learner' ||
          Object.keys(data).some(k => !['email','password','audience'].includes(k)) ||
          typeof data.password !== 'string' || data.password.length < 6 || data.password.length > 256)
        throw new Failure('AUTH');
      const email = mailbox(data.email);
      burst('password-source', ip, 12);
      burst('password-account', email, 5);
      const tokens = await identity.password(email, data.password);
      const who = await principal(tokens.idToken);
      if (!who.assigned || who.email !== email) throw new Failure('AUTH');
      const result = await service.profile(who);
      return { ...tokens, ...learningView(result) };
    }
    if (action === 'verify') {
      const email = mailbox(data.email);
      burst('verify', ip, 60);
      burst('code', email, 5);
      const tokens = await identity.verify(email, data.code);
      const who = await principal(tokens.idToken);
      if (who.assigned || who.email !== email) throw new Failure('AUTH');
      const learner=data.audience==='learner';
      const result=await service.profile(who,learner?{}:data,!learner);
      return { ...tokens, ...(learner?learningView(result):{...result,billingMode:billingMode(),checkoutEnabled:!!checkout}) };
    }
    if (!token && !data.refreshToken) throw new Failure('AUTH');
    burst('access', ip, 120);
    let refreshed;
    if (!token) {
      if (typeof data.refreshToken !== 'string') throw new Failure('AUTH');
      burst('refresh', data.refreshToken, 4);
      refreshed = await identity.renew(data.refreshToken);
    }
    const who = await principal(refreshed?.idToken ?? token);
    if (who.assigned && (['orders','squareCheckout','appleVerify'].includes(action) ||
        (action !== 'close' && data.audience !== 'learner'))) throw new Failure('DENIED');
    burst(action, who.uid, action==='course'?30:6);
    if (action === 'close') {
      if (data.confirm !== 'DELETE' || (data.audience !== undefined && data.audience !== 'learner') ||
          Object.keys(data).some(k => !['confirm','refreshToken','audience'].includes(k)))
        throw new Failure('ACTION');
      if (now() - who.authTime > 300000 || who.authTime > now() + 30000) throw new Failure('AUTH');
      return service.close(who, () => identity.remove(refreshed?.idToken ?? token));
    }
    if(action==='orders'){
      const profile=(await db.doc('profiles/'+who.uid).get()).data();
      if(!profile||profile.blocked||profile.closure||profile.email!==who.email)throw new Failure('DENIED');
      if(data.before!==undefined && (typeof data.before!=='string'||!/^\d{4}-(0[1-9]|1[0-2])(?:\.\d{13}\.[A-Za-z0-9_-]{1,128})?$/.test(data.before)))throw new Failure('ACTION');
      const prefix=billingPaths().months+'/'+who.uid+'/';
      // A single-field period index also has a descending document ID tie-breaker.
      // Querying only the document key in descending order fails on the emulator.
      let q=db.collection(prefix+'months').orderBy('period','desc');
      if(data.before)q=q.startAfter(data.before.slice(0,7));
      const rows=await q.limit(13).get();
      const all=rows.docs.map(doc=>({doc,key:doc.id+'~'}));
      if(profile.hasOrderHistory){
        let past=db.collection(prefix+'history').orderBy('period','desc').orderBy(FieldPath.documentId(),'desc');
        if(data.before)past=past.startAfter(data.before.slice(0,7),data.before.includes('.')?data.before:data.before+'~');
        const archived=await past.limit(13).get();
        all.push(...archived.docs.map(doc=>({doc,key:doc.id})));
        all.sort((a,b)=>a.key>b.key?-1:a.key<b.key?1:0);
      }
      // Page by the scanned month keys. Continuation months share the first month's order.
      const items=all.slice(0,12).filter(({doc})=>!doc.data().termStart||doc.data().termStart===doc.id.slice(0,7)).map(({doc})=>{
        const row=doc.data();
        return {period:doc.id.slice(0,7),ref:row.orderId??row.squareOrder??'',state:row.state,
          duration:row.duration??1,
          yen:row.totalJPY??row.amountJPY??(row.state==='squarePending'?1000:null),
          timestamp:row.paidAt?.toMillis()??row.startedAt?.toMillis()??null};
      });
      return {items,before:all.length>12?all[11].doc.id:null};
    }
    if(action==='squareCheckout'){
      if(!checkout)throw new Failure('DISABLED');
      if(data.accept!==true)throw new Failure('ACTION');
      if(Object.keys(data).some(k=>!['accept','period','duration'].includes(k)))throw new Failure('ACTION');
      return checkout().prepare(who,data.period,data.duration);
    }
    if (action === 'appleVerify') {
      if (!store) throw new Failure('UNAVAILABLE');
      const payment = await store().settle(who, data.signedTransaction);
      return { payment, ...await service.profile(who), ...(refreshed ? {refreshed} : {}) };
    }
    let result;
    switch(action) {
      case 'profile':
        {
          const state = data.audience!=='learner' && data.reconcile && checkout
            ? await checkout().reconcile(who,data.reconcile) : null;
          result=await service.profile(who,{},data.audience!=='learner');
          if (state) result.checkoutState=state;
          if(data.audience!=='learner'){
            result.billingMode=billingMode();
            result.checkoutEnabled=!!checkout;
          }
        }
        if(data.audience==='learner') result=learningView(result);
        break;
      case 'courses': result=await service.catalog(who); break;
      case 'course':
        if (!Number.isSafeInteger(data.courseId) || data.courseId<1) throw new Failure('ACTION');
        result=await service.catalog(who,data.courseId); break;
      case 'dataConsent': result=await service.dataConsent(who,data.value,data.acceptSharing===true); break;
      case 'results': result=await service.results(who); break;
      case 'study': result=await service.enter(who,data.acceptSharing===true,data.courseId); break;
    }
    return refreshed ? { ...result, refreshed } : result;
  };
}
