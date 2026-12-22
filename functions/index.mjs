import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { onRequest } from 'firebase-functions/v2/https';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { defineSecret, defineString } from 'firebase-functions/params';
import { Failure, ippo } from './ippo.mjs';
import { makeService, month } from './access.mjs';
import { gateway, identity } from './gateway.mjs';

initializeApp();
const db = getFirestore();
const access = defineSecret('IPPO_API_TOKEN');
const webKey = defineSecret('KOTORIWA_AUTH_API_KEY');
const origin = defineString('IPPO_ORIGIN');
const common = {
  region: 'asia-northeast1',
  minInstances: 0,
  maxInstances: 3,
  timeoutSeconds: 45,
  memory: '256MiB',
};
function api() {
  return makeService(db, ippo({ origin: origin.value(), token: access.value() }));
}
export const kotoriwa = onRequest(
  { ...common, cors: true, secrets: [access, webKey] },
  async (req, res) => {
    res.set('Cache-Control', 'no-store, private');
    res.set('Referrer-Policy', 'no-referrer');
    if (
      req.method !== 'POST' ||
      !req.is('application/json') ||
      !req.body ||
      req.rawBody.length > 16384
    ) {
      res.status(400).json({ code: 'ACTION' });
      return;
    }
    try {
      const fn = gateway({
        db,
        auth: getAuth(),
        identity: identity({ key: webKey.value(), project: process.env.GCLOUD_PROJECT }),
        service: api(),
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
          AUTH: 401,
          DENIED: 403,
          DISABLED: 403,
          UNBOUND: 403,
          CONFLICT: 409,
          EXPIRED: 410,
          LIMIT: 429,
          ACTION: 400,
        }[code] ?? 503;
      res.status(status).json({ code });
    }
  },
);
// Billing creates this private receipt only after settlement. A scheduled month is
// provisioned on first entry. The transaction in provision also protects redelivery.
export const syncIppo = onDocumentWritten(
  { ...common, document: 'memberships/{uid}/months/{period}', retry: false, secrets: [access] },
  async (event) => {
    if (event.params.period !== month(Date.now()) || event.data?.after.data()?.state !== 'paid') return;
    try {
      await api().provision(event.params.uid);
    } catch (e) {
      if (e instanceof Failure && ['CONFLICT', 'DENIED', 'REVIEW', 'SYNCING'].includes(e.message))
        return;
      throw Error('Provisioning failed. Inspect private binding state before retrying.');
    }
  },
);
