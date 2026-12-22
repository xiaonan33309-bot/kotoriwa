# Kotoriwa Firebase backend

Node.js 22, Firebase Authentication, Cloud Functions v2 and Cloud Firestore. Client builds have no Firestore SDK. The database rules reject every client request, including those from signed-in users. Keep server identity permissions restricted. The Admin SDK runs on the server and is controlled by IAM.

## Contracts

The HTTPS function `kotoriwa` accepts POST JSON with an `action` and optional `data`. Only email verification and renewal use unverified requests. The other actions require a Firebase ID token as the bearer credential. The server checks the verified email, revocation and original authentication time. Never send raw request bodies, email links, tokens or IPPO launch URLs to analytics.

- `send` requests a Firebase email sign-in link. `verify` exchanges the link code and address for a verified user. `renew` exchanges a refresh token. The mobile client keeps tokens in memory and refreshes on demand.
- `profile` returns only that user's profile and the verified order summary. `consent` records consent for sharing the learner profile. No endpoint accepts a client-supplied UID, IPPO learner ID or payment confirmation.
- `syncIppo` is a Firestore trigger. Only a trusted billing integration may create a confirmed monthly receipt at `memberships/{uid}/months/{YYYY-MM}`. Required values are `state=paid`, `paymentVerified=true`, `currency=JPY`, `amountJPY=2000`, a nonempty `orderId` and a Firestore Timestamp `paidAt`. A refund must remove paid status or set `revoked=true`. The payment integration is pending. A mock purchase cannot write receipts or create provider accounts.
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
