# Kotoriwa Firebase backend

An assigned learner can use an existing binding with a verified seat. Creating a new, billable IPPO account additionally requires the administrator-issued `kwSeat.allowProvision` claim set to `true`. Never source this flag from client input. Recovery jobs reconcile uncertain creations by tenant and the original random ID, and never open a replacement account. Investigate `needsReview` records and manual holds before making changes.

Node.js 22, Firebase Authentication, Cloud Functions v2 and Cloud Firestore. Client builds have no Firestore SDK. The database rules reject every client request, including those from signed-in users. Keep server identity permissions restricted. The Admin SDK runs on the server and is controlled by IAM.

## Contracts

The HTTPS function `kotoriwa` accepts POST JSON with an `action` and optional `data`. Email links remain the default. Assigned learners may use the password action. The server accepts a password only after Firebase authentication and an administrator-issued claim bound to the same user ID, address and learning origin. No client field can issue a seat. The other actions require a Firebase ID token or a refresh credential exchanged within the same request. The server verifies the email for standard accounts, enforces the signed assignment for managed accounts and checks revocation and original authentication time for both. Never send raw request bodies, email links, tokens or IPPO launch URLs to analytics.

- `send` requests a Firebase email sign-in link. `verify` exchanges the link code and address for a verified user. An initial profile requires explicit registration. The mobile client stores a protected refresh credential and deadline on the device. Renewal is folded into a protected call. An ordinary resume checks the deadline locally.
- `profile` returns the authenticated account. Learners receive verified time intervals and an access state. The portal may also receive a verified order summary or a pending period. The first `study` request can carry explicit consent to share. Consent is recorded only within a valid membership transaction. No endpoint accepts a client-supplied UID, IPPO learner ID or payment confirmation.
- `syncIppo` is a Firestore trigger. Only a trusted billing integration may create a confirmed monthly receipt at `memberships/{uid}/months/{YYYY-MM}`. Required values are `state=paid`, `paymentVerified=true`, `currency=JPY`, `amountJPY=1000` for Square, the matching mode and store, a nonempty `orderId` and a Firestore Timestamp `paidAt`. A refund must remove paid status or set `revoked=true`. Offline and simulated study data cannot create paid records.
- On the shared Firebase project, live billing uses `liveMemberships`, `liveSquareOrders` and `liveSquarePayments`. Set the billing mode explicitly and verify the deployed trigger path. See [cutover checks](../WEB-MEMBERSHIP.md) for legacy bindings and same-host tenant isolation.
- Mobile checkout creation has been removed. `appleVerify` and signed server notifications handle legacy intents only. The sandbox verifier retains the historical JPY 2,000 receipt amount. A legacy receipt cannot unlock production access.
- Configure App Store Server Notifications V2 for the sandbox at the HTTPS function URL plus `/apple/notifications`. Verify the signed notification and nested transaction with Apple's official Node library. Repeated deliveries are idempotent. Inspect late, conflicting and unmatched payments before resolving them. Sandbox and production must use separate trust and entitlement boundaries.
- `close` requires a verified identity authenticated within five minutes, plus an explicit confirmation. It removes the profile fields and binding, blocks re-provisioning, and calls Firebase identity deletion using the current user's own ID token. Keep the minimal revocation marker separate from financial records. A private `closureRequests` document tracks authentication cleanup and provider follow-up. Resolve outstanding items through restricted operations. Never mark IPPO records deleted until the provider confirms completion.
- For a paid month in Japan, a verified profile and explicit account sharing consent allow one learner creation. Store a random external ID before the first provider call and reuse it after an uncertain result. Never bind by matching an email. Existing v1 links retain their learner ID.
- `courses` and `course` are paid-only operations. Cache only the company course structure for 15 minutes. Render ordered lessons, then pass only the selected course ID to `study`. No media or problem content is proxied. The trusted receipt may restrict the visible course IDs. The app cannot replace these IDs. The gateway returns its configured HTTPS origin as `studyOrigin` with the ticket. The mobile client rejects a mismatched origin, a different path, or extra query parameters before opening the isolated viewer.
- `dataConsent` is separate from account sharing. Users can revoke after expiry. Only a consenting member may call `results`. Null estimates are normal. Never persist study minutes, JLPT predictions or SSO URLs.
- `syncIppo` reads the current order on settlement, reversal or refund. Persist immutable status events and confirm the returned status, including stale or duplicate responses. `midnightIppo` runs at 00:00 Asia/Tokyo, drains due bindings, retries pending provider deletions and paginates account changes with a five-minute overlap. Its 23:00 trigger skips all except month-end, when it retries already-due work only. This never shortens paid time. Provider receipt determines billing. The local response timestamp is only a reconciliation signal. Review cross-month suspensions, manual suspensions and conflicts. Never use deletion as suspension.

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

Set KOTORIWA_GATEWAY_ACCOUNT and KOTORIWA_SYNC_ACCOUNT to two dedicated service-account emails. Both require database access. The gateway also needs Firebase Auth viewer access. Only the gateway receives the Firebase Auth secret. The sync principal needs Eventarc event receiver and permission to invoke the private sync service. Keep Firestore client rules closed. The private scheduled cleanup service also needs permission to remove locked Firebase Auth accounts. The public gateway must not receive that permission.

All three Tokyo functions scale from zero to one instance each. Each request gets 256 MiB and a fractional CPU. One daily scheduler job runs with at most three retries. There is no polling, keep-alive or client database listener. There is no wake-up request. The server verifies paid status before granting access, and again after ticket issuance. Tickets are never reused. Returning learners claim a ten-second issuance window in the same transaction. Local burst protection has no timers and resets on a cold start. Retain generated container images for one day. Monitor queues before changing capacity.

The isolated viewer connects directly to IPPO. Tickets are single use and last 60 seconds. Suspensions block ticket issuance and subsequent page or answer requests. Already issued media URLs can continue playing. An active session can extend beyond 24 hours with interaction. A new ticket is required to open the viewer again. Exercise real store transactions, notifications and device behavior before release.
