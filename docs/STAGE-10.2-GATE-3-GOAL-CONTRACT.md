# Stage 10.2 — Gate 3 Goal Contract: Dedicated Admin Login

## Status and boundary

**CONTRACT OWNER APPROVED / IMPLEMENTATION NOT YET VERIFIED / GATE 3 OPEN.**
On 2026-10-16, the Owner explicitly approved this acceptance contract and its
security policies for the Admin Login work already present in the working tree.
Contract approval is not implementation acceptance and authorizes no code or
test changes, test execution, database operation, checkpoint, commit, push,
deployment, or production exposure.

Gate 2 (Admin Invitation Activation & Password Setup) is **CLOSED / OWNER
SIGNED OFF / COMMITTED LOCALLY** at
`1f7811c1cc22b383e1cba2612a6a0b083c50e5a4`. Gate 3 must not reopen or
modify that acceptance. Stage 10.2 as a whole remains in progress. The
Stage 10.2 requirements in `docs/MASTER-PLAN.md` govern this draft; the
existing Gate 2 contract does not accept Admin Login.

## Scope and mandatory acceptance criteria

1. **Dedicated portal and UI.** `/admin/login` provides an accessible,
   responsive email/password form, keyboard-operable controls, generic failure
   feedback, and no actionable link to unfinished Admin recovery. Successful
   login uses a fixed safe destination (`/admin`); untrusted callback URLs do
   not control redirects.
2. **One authentication foundation.** The dedicated `admin-credentials` Auth.js
   provider uses the existing credential store and Argon2id verification. It
   creates an Admin session only after confirming an active Credential and the
   current persisted `User.role === "admin"`; neither a JWT role claim nor the
   client form alone grants access. Nonexistent, Customer, disabled, or wrong-
   password identities receive a generic safe denial.
3. **Portal isolation.** The Customer credentials provider rejects Admin
   identities, and the Admin provider rejects Customer identities. An Admin
   session cannot become a Customer/Guest commerce session. Existing Customer
   sign-in, sign-out, session, and commerce behavior must not regress.
4. **Session authority.** `/admin` redirects unauthenticated users to
   `/admin/login`, denies authenticated non-Admins safely, and re-reads the
   persisted Admin role for authorized access. Disabled credentials, a changed
   `securityVersion`, missing/revoked Admin session records, and idle/absolute
   expiry invalidate access. The approved session policy is two hours of idle
   time and twelve hours of absolute lifetime; both boundaries and revocation
   require verification. Idle session extension in the UI requires an explicit
   user action via the "Continue admin session" button calling a server action;
   passive navigation or background heartbeats must not silently extend the idle
   window. Protected requests must not rely on client-side routing alone.
5. **Persistent rate limiting.** Login attempts use MongoDB-backed, indexed,
   atomic limits of five attempts per normalized email and twenty attempts per
   verified client IP in each fixed 15-minute window. Stored identifiers are
   keyed, purpose-separated digests, not raw email or IP values. Concurrent
   attempts, duplicate attempt identities, write conflicts, missing indexes,
   unavailable storage, and uncertain outcomes must not permit bypass or
   partial-counter decisions; uncertain cases fail closed. These thresholds
   are Owner-approved Gate 3 policy.
6. **Dedicated Login HMAC secret.** `ADMIN_LOGIN_RATE_LIMIT_HMAC_SECRET` is a
   server-only secret of at least 32 UTF-8 bytes, with no fallback to
   `AUTH_SECRET` or `NEXTAUTH_SECRET`. It must differ from both Auth.js secrets
   and `ADMIN_ACTIVATION_RATE_LIMIT_HMAC_SECRET`. Missing, short, or reused
   values fail closed before any allow decision. Preserve purpose separation
   in the email/IP digest derivation; never persist or log the raw secret.
7. **Request and error safety.** Verify Auth.js request/Origin/CSRF behavior at
   the actual Login callback boundary; reject untrusted request provenance and
   unsafe redirects. Do not expose account existence, password validity,
   session IDs, secrets, raw identifiers, or internal limiter state in UI,
   logs, or persisted records. A failed security dependency denies login.
8. **Local-only IP boundary.** The current resolver accepts a synthetic
   loopback bucket only for local development and rejects production requests;
   it does not trust arbitrary forwarded headers. Gate 3 local verification
   does **not** approve a production proxy/IP policy. Production Login remains
   unavailable or fail-closed until that policy is separately designed,
   verified, and authorized.

## Existing implementation versus evidence

The working tree already contains an untracked Login page/form, Admin Login
service, MongoDB limiter and session stores, session-activity action, document
schemas, and focused Login unit, MongoDB, and Playwright test files. `src/auth.ts`,
`src/app/admin/page.tsx`, Customer credential/session boundaries, types, and
database collection/index definitions have related local modifications.
These files, including untracked files, are Owner work and must be preserved.

This inventory is **implementation present**, not a PASS result. No Gate 3
test execution, current-build result, real Auth.js login flow, or Owner browser
acceptance is established by this draft. The browser test suite now includes
`stage-10.2-admin-login-auth-browser.spec.ts`, which defines a synthetic Admin
Auth.js login scenario, but this test has not yet been executed or accepted.
The existing MongoDB integration test (`stage-10.2-admin-login-mongo.test.ts`) is
write-capable; when required URI/DB targets are missing or mismatched, it fails
closed with a `BLOCKED` error rather than skipping. Database isolation requires
the external runner to provision a dedicated, disposable `dbpath` per run; the
direct MongoDB integration test validates target identity and cleans up its own
fixtures, but does not assert an initial `countDocuments` zero state (which the
browser spec enforces internally before inserting synthetic fixtures). No
application defect is declared solely from these unexecuted tests.

**Implementation alignment note:** the Login limiter implementation in
`src/server/admin/admin-login-rate-limit-store.ts` reads
`ADMIN_LOGIN_RATE_LIMIT_HMAC_SECRET` directly, strictly enforces a minimum length
of 32 UTF-8 bytes, and fails closed before database access if the secret is
missing, short, or identical to `AUTH_SECRET`, `NEXTAUTH_SECRET`, or
`ADMIN_ACTIVATION_RATE_LIMIT_HMAC_SECRET`. This dedicated-secret validation is
already present in the working tree and covered by focused unit tests.

## Minimum verification for a later, separately authorized gate

| Evidence | Minimum required result |
| --- | --- |
| Focused Unit/API | Existing Login tests pass, plus targeted coverage where needed for dedicated-secret fail-closed behavior, the actual Auth.js callback/Origin/request boundary, session authority, cross-portal denial, disabled/stale sessions, safe errors, and Customer regression. |
| Isolated MongoDB | Existing Login integration test runs against an independently verified disposable local replica set and `athar_stage55_test` only; verify limit boundaries, concurrency, fail-closed outcomes, session expiry/revocation, and cleanup. Database isolation requires the external runner to provision a clean, dedicated disposable `dbpath` instance (as `stage-10.2-admin-login-mongo.test.ts` validates replica-set target identity but does not internally assert a pre-test `countDocuments` zero state). Database writes need separate Owner authorization. |
| Browser | Existing Login Playwright check passes; targeted synthetic verification covers safe failure, an actual successful Auth.js authentication and protected `/admin` access, unauthorized states, fixed redirect, keyboard use, and responsive UI without real Admin provisioning. Mock-only results must be labeled as such and cannot replace actual Auth.js verification. |
| Static checks | TypeScript and focused ESLint pass on the current Gate 3 working tree. |
| Production build | One current isolated production build passes; the earlier Gate 2 build is historical evidence, not a substitute for validating subsequent Login changes. This does not authorize deployment. |
| Owner acceptance | Owner reviews the local Login browser behavior, evidence limitations, and security results, then gives explicit signoff before Gate 3 is marked CLOSED. |

No test may inherit `.env.local`, Atlas/development/production credentials, or
live email/payment secrets by default. The MongoDB test target must be proven
local and disposable before any write; checking only the database name is not
sufficient. The runner must isolate database state via a dedicated disposable
`dbpath` directory. Do not treat an unexecuted test or a synthetic test script
as proof of an actual authenticated session.

## Approved decisions and exclusions

The Owner approved the limits, session lifetimes, dedicated-secret rule, local
Auth.js request/Origin verification, disposable-MongoDB test boundary, and
synthetic real Auth.js login verification above. This approval signs the
**contract only**; it does not verify the current implementation, authorize
tests or database writes, or approve production exposure. The exact synthetic
Auth.js verification procedure and database execution require separate
authorization.

Password Recovery, MFA/passkeys, production proxy/IP enablement, deployment,
real Admin provisioning, live invitation/email, Admin Dashboard, and unrelated
application features are outside Gate 3. Improvements beyond the mandatory
criteria require their own scope decision.

**Closure rule:** Gate 3 remains OPEN until current evidence satisfies this
Owner-approved contract and the Owner separately signs off on implementation
acceptance. Contract approval alone does not close Gate 3.
