# Kotoriwa Firebase backend

Node.js 22, Firebase Authentication, Cloud Functions v2 and Cloud Firestore. Client builds have no Firestore SDK. The database rules reject every client request, including those from signed-in users. Keep server identity permissions restricted. The Admin SDK runs on the server and is controlled by IAM.

## Contracts

The HTTPS function `kotoriwa` accepts POST JSON with an `action` and optional `data`. Only email sign-in and verification work without a credential. The other actions require a Firebase ID token or a refresh credential exchanged within the same request. The server checks the verified email, revocation and original authentication time. Never send raw request bodies, email links, tokens or IPPO launch URLs to analytics.

- `send` requests a Firebase email sign-in link. `verify` exchanges the link code and address for a verified user. An initial profile requires explicit registration. The mobile client keeps credentials in memory and folds renewal into the next protected call.
- `profile` returns only that user's profile and the verified order summary. The first `study` request can carry explicit consent to share. Consent is recorded only within a valid membership transaction. No endpoint accepts a client-supplied UID, IPPO learner ID or payment confirmation.
- `syncIppo` is a Firestore trigger. Only a trusted billing integration may create a confirmed monthly receipt at `memberships/{uid}/months/{YYYY-MM}`. Required values are `state=paid`, `paymentVerified=true`, `currency=JPY`, `amountJPY=2000`, a nonempty `orderId` and a Firestore Timestamp `paidAt`. A refund must remove paid status or set `revoked=true`. Offline and simulated study data cannot create paid records.
- `applePrepare` creates a private order for the current or following Japan calendar month. `appleVerify` binds an Apple-signed StoreKit 2 transaction to this order and the authenticated account. Only the configured staging project accepts sandbox purchases. Validate the App Store product, price, country, type, quantity, timestamps and environment. Keep the StoreKit transaction unfinished until delivery succeeds. User-triggered restore reconciles the server profile and unfinished transactions.
- Configure App Store Server Notifications V2 for the sandbox at the HTTPS function URL plus `/apple/notifications`. Verify the signed notification and nested transaction with Apple's official Node library. Repeated deliveries are idempotent. Inspect late, conflicting and unmatched payments before resolving them. Sandbox and production must use separate trust and entitlement boundaries.
- `close` requires a verified identity authenticated within five minutes, plus an explicit confirmation. It removes the profile fields and binding, blocks re-provisioning, and calls Firebase identity deletion using the current user's own ID token. Keep the minimal revocation marker separate from financial records. A private `closureRequests` document tracks authentication cleanup and provider follow-up. Resolve outstanding items through restricted operations. Never mark IPPO records deleted until the provider confirms completion.
- For a paid month in Japan, an unblocked profile and explicit consent allow one learner creation. The transaction claims `ippoBindings/{uid}` first. Duplicated events do not duplicate accounts. A delayed month waits for entry. On conflict or uncertain response, resolve the binding with the provider before any further creation attempt. Never reset a pending claim after a timeout without checking the provider.
- `study` rechecks current entitlement around IPPO ticket issuance, derives the learner ID from the private binding, and returns the one-time login URL and deadlines. The mobile host opens the URL in a separate viewer. The provider controls any existing remote session. No missing course endpoint, disabling endpoint or provider password login is assumed.

## Local verification

Run from the repository root with Node.js 22. Firebase CLI and a compatible Java runtime are required for the emulator suite.

```sh
npm ci --ignore-scripts --prefix functions
npm --prefix functions test
firebase emulators:exec --project demo-kotoriwa --only auth,firestore "node functions/test/emulators.mjs"
```

The emulator suite uses fake accounts, fake receipts and a provider stub. It rejects nonlocal emulator hosts and real project IDs. The production credential boundary is tested without putting any live credentials in fixtures.

## Configure a private test deployment

Enable email link sign-in in the intended project's Firebase Authentication console and authorize its default Firebase domain. Use Secret Manager for the two function secrets named `IPPO_API_TOKEN` and `KOTORIWA_AUTH_API_KEY`. Supply `IPPO_ORIGIN` as the exact HTTPS origin without a trailing slash. Keep the test and production tenants separate. Never place these credentials in Git, the app, CI variables for the public repository, or build output.

Deploy Firestore rules ahead of functions, to the intended project only. Functions require a billing-enabled project. Review IAM, quotas, unauthorized signup controls, retention of the throttling records and payment webhook verification before any public rollout. There is no public receipt-writing endpoint. Configure platform-specific email link association before release. The current connected build accepts pasted sign-in links for testing.

## Runtime limits

Set KOTORIWA_GATEWAY_ACCOUNT and KOTORIWA_SYNC_ACCOUNT to two dedicated service-account emails. Both require database access. The gateway also needs Firebase Auth viewer access. Only the gateway receives the Firebase Auth secret. The sync principal needs Eventarc event receiver and permission to invoke the private sync service. Keep Firestore client rules closed.

Both Tokyo functions scale from zero to one instance each. Each request gets 256 MiB and a fractional CPU. No scheduler, polling, keep-alive or client database listeners. There is no wake-up request. The server verifies paid status before granting access, and again after ticket issuance. Tickets are never reused. Returning learners claim a ten-second issuance window in the same transaction. Local burst protection has no timers and resets on a cold start. Retain generated container images for one day. Monitor queues before changing capacity.

The viewer connects to the provider directly. Closing it, signing out or reaching the local deadline prevents reuse in the app. Provider-side revocation of an existing session still depends on IPPO. Exercise actual store transactions, refund notifications and device behavior before submission. Review the final data disclosures against the production deployment.
