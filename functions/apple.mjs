import { createHash } from 'node:crypto';
import { appId, bundle, billing } from './billing.mjs';
import { Failure } from './ippo.mjs';

// Trust only Apple's public root. No signing or App Store Connect private key in this function.
const rootUrl = 'https://www.apple.com/certificateauthority/AppleRootCA-G3.cer';
const rootSha256 = '63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179';
async function loadVerifier(environment) {
  const { SignedDataVerifier } = await import('@apple/app-store-server-library');
  const res = await fetch(rootUrl, { redirect: 'error', signal: AbortSignal.timeout(7000) });
  if (!res.ok) throw new Failure('UNAVAILABLE');
  const root = Buffer.from(await res.arrayBuffer());
  if (createHash('sha256').update(root).digest('hex') !== rootSha256) throw new Failure('UNAVAILABLE');
  return new SignedDataVerifier([root], true, environment, bundle, appId);
}
export function appleBilling(db, project, load = loadVerifier) {
  // A production project must be configured explicitly, never by a request parameter.
  const environment = project === 'kotoriwa-staging' ? 'Sandbox' : undefined;
  if (!environment) throw new Failure('UNAVAILABLE');
  let ready;
  async function verify(method, jws) {
    const verifier = await (ready ??= load(environment).catch(() => {
      ready = undefined;
      throw new Failure('UNAVAILABLE');
    }));
    try {
      return await verifier[method](jws);
    } catch {
      throw new Failure('TRANSACTION');
    }
  }
  return billing(
    db,
    {
      transaction: (v) => verify('verifyAndDecodeTransaction', v),
      notification: (v) => verify('verifyAndDecodeNotification', v),
    },
    environment,
  );
}
