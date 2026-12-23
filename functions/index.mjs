import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { onRequest } from 'firebase-functions/v2/https';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { setTimeout as wait } from 'node:timers/promises';
import { defineSecret, defineString } from 'firebase-functions/params';
import { Failure, ippo } from './ippo.mjs';
import { makeService, month } from './access.mjs';
import { burstFilter, gateway, identity } from './gateway.mjs';
import { appleBilling } from './apple.mjs';

initializeApp();
const db = getFirestore();
const access = defineSecret('IPPO_API_TOKEN');
const webKey = defineSecret('KOTORIWA_AUTH_API_KEY');
const origin = defineString('IPPO_ORIGIN');
const gatewayAccount = defineString('KOTORIWA_GATEWAY_ACCOUNT');
const syncAccount = defineString('KOTORIWA_SYNC_ACCOUNT');
const common = {
  region: 'asia-northeast1',
  minInstances: 0,
  maxInstances: 1,
  cpu: 'gcf_gen1',
  concurrency: 1,
  timeoutSeconds: 45,
  memory: '256MiB',
};
let service;
function api() {
  return service ??= makeService(db, ippo({ origin: origin.value(), token: access.value() }));
}
const burst = burstFilter();
let payments;
const store = () => payments ??= appleBilling(db, process.env.GCLOUD_PROJECT);
export const kotoriwa = onRequest(
  {
    ...common,
    serviceAccount: gatewayAccount,
    cors: ['null', 'https://kotoriwa.invalid'],
    secrets: [access, webKey],
  },
  async (req, res) => {
    res.set('Cache-Control', 'no-store, private');
    res.set('Referrer-Policy', 'no-referrer');
    if (req.path === '/apple/notifications') {
      if (req.method !== 'POST' || !req.is('application/json') || req.rawBody.length > 65536
          || typeof req.body?.signedPayload !== 'string') {
        res.status(400).end();
        return;
      }
      try {
        burst('notifications',req.ip,30);
        await store().notify(req.body.signedPayload);
        res.status(200).end();
      } catch (e) {
        res.status(e instanceof Failure && e.message==='TRANSACTION' ? 400 : 503).end();
      }
      return;
    }
    if (
      req.method !== 'POST' ||
      !req.is('application/json') ||
      !req.body ||
      typeof req.body.action !== 'string' ||
      (req.body.data !== undefined &&
        (!req.body.data || typeof req.body.data !== 'object' || Array.isArray(req.body.data))) ||
      req.rawBody.length > 16384
    ) {
      res.status(400).json({ code: 'ACTION' });
      return;
    }
    try {
      const fn = gateway({
        db,
        burst,
        auth: getAuth(),
        identity: identity({ key: webKey.value(), project: process.env.GCLOUD_PROJECT }),
        service: api(),
        store,
      });
      const value = await fn({
        action: req.body.action,
        data: req.body.data,
        token: req.get('Authorization')?.match(/^Bearer ([^\s]+)$/)?.[1],
        ip: req.ip,
      });
      res.status(200).json(value);
    } catch (e) {
      const code = e instanceof Failure ? e.message : 'UNAVAILABLE';
      const status =
        {
          PROFILE: 400,
          REGISTER: 403,
          AUTH: 401,
          DENIED: 403,
          CONSENT: 403,
          COURSE: 404,
          DISABLED: 403,
          UNBOUND: 403,
          CONFLICT: 409,
          SYNCING: 409,
          TRANSACTION: 400,
          PERIOD: 400,
          ALREADY: 409,
          PENDING: 409,
          EXPIRED: 410,
          LIMIT: 429,
          ACTION: 400,
        }[code] ?? 503;
      res.status(status).json({ code });
    }
  },
);
// Use the live receipt, not the payload of a delayed or replayed event.
export const syncIppo = onDocumentWritten(
  {
    ...common,
    serviceAccount: syncAccount,
    document: 'memberships/{uid}/months/{period}',
    retry: false,
    secrets: [access],
  },
  async (event) => {
    if (event.params.period !== month(Date.now())) return;
    if (![event.data?.before.data(),event.data?.after.data()].some(r=>r?.state==='paid')) return;
    // Bound costs. One short retry here, deferred work is drained by the daily job.
    for(let attempt=0;attempt<2;attempt++){
      try {
        await api().changed(event.params.uid, Date.parse(event.time));
        return;
      } catch (e) {
        if (e instanceof Failure && ['CONFLICT','DENIED','REVIEW','UNBOUND','PROFILE'].includes(e.message)) return;
        if(attempt || !(e instanceof Failure && ['UNCERTAIN','SYNCING','LIMIT'].includes(e.message)))
          throw Error('Membership synchronization pending.');
        await wait(1200);
      }
    }
  },
);
export const midnightIppo = onSchedule({
  ...common, serviceAccount:syncAccount, secrets:[access], timeoutSeconds:1500,
  schedule:'0 0 * * *', timeZone:'Asia/Tokyo', retryCount:3, minBackoffSeconds:90,
},async () => {
  try { await api().midnight(); }
  catch { throw Error('IPPO reconciliation pending.'); }
});
