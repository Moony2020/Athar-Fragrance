# Stage 10.2 — Gate 2 Activation Verification

This file records the Gate 2 implementation test procedure. It does not
authorize deployment, production exposure, a checkpoint, commit, or push.

## Current database roles and verification boundary

- `athar_development` is the restricted local development runtime database.
  The current `/api/admin/activate` guard permits activation only in development
  with the explicit enable flag, the approved dedicated development connection,
  and exact `http://localhost:3000` site URL and allowed origin. It remains
  fail-closed in production.
- `athar_stage55_test` is the designated database for disposable MongoDB
  integration tests. The Gate 2 Mongo test and explicit test-index helper retain
  their guards for that database. Their direct repository/transaction checks do
  not require the development HTTP route to accept this test database.
- These roles must not be interchanged to make a test pass. No command in this
  document authorizes a database write, real invitation, or live email.

## Local Mongo verification boundary

The current Gate 2 integration evidence came from a separately authorized,
disposable loopback-only MongoDB replica set, not Atlas or `.env.local`.
The test refuses any database other than `athar_stage55_test`. Its temporary
activation HMAC key was synthetic and distinct from `AUTH_SECRET`. No command
in this record authorizes another database connection or test run. The Mongo
test does not enable the HTTP route, whose current runtime guard requires
`athar_development` and the additional restrictions above. Production
activation remains hard-disabled pending the separately authorized Render
proxy/IP provenance gate.

## Historical Owner browser fixture recipe — incompatible with the current server

The existing local-only helper creates a synthetic `@example.invalid` pending
invitation in `athar_stage55_test` without Brevo delivery or a pre-activation
User/Credential. Its token is returned only in the URL fragment; the helper
also has an ID-scoped cleanup operation. These properties describe the earlier
fixture procedure, not an authorization to run it now.

**Do not use the previous create → local server → activate → cleanup recipe
against the current development server.** The helper refuses databases other
than `athar_stage55_test`, while the current HTTP activation guard refuses that
database and requires `athar_development` with its dedicated connection and
exact local-origin settings. Merely setting the old enable flag and HMAC secret
cannot bridge this mismatch. Do not redirect the fixture to
`athar_development`, weaken either guard, stop the running server, or use normal
`admin:provision` as a workaround. A real-API Owner browser procedure needs a
separate design review and explicit authorization, including the allowed
database, synthetic fixture lifecycle, secret handling, and cleanup.

## Historical index setup boundary

Activation indexes are explicit operational setup, never created by a request.
The former index-creation recipe loaded `.env.local` and checked the database
name but did not prove that the server was the disposable local MongoDB
instance. That recipe is removed and is not authorized for isolated Gate 2
verification. The reported 2/2 integration result below used the separately
authorized local replica set and synthetic test environment. Any future index
setup requires its own approval and verified connection identity; production
index setup and exposure remain unauthorized.

## Security boundaries implemented

- The activation page reads the token from the URL fragment and removes the
  fragment before rendering the form; it does not persist the token.
- The API accepts only same-origin requests from a strict configured allowlist,
  caps request bodies, and emits no CORS permissions.
- Production is denied regardless of environment flags. No forwarded header is
  trusted for client-IP identification; local development uses one conservative
  synthetic loopback bucket only.
- Persistent token/IP counters and stable-attempt receipts commit atomically.
- Admin identity, credential, consumed invitation, and success audit commit in
  one Mongo transaction. A session is not created.

## Verification evidence

The following execution results were reported by the Owner from local
PowerShell/browser verification. They are not claimed as new Codex reruns:

- After the success-UI correction: Playwright activation UI 1/1 PASS;
  TypeScript PASS; ESLint PASS with 0 errors and 2 known unrelated
  `CartPage.tsx` warnings; production build PASS with 38/38 static pages.
- After the correction: Gate 1 and Stage 10.1 non-Mongo regression files
  below passed 11/11, with 0 failures and 0 skips.
- Before the correction, with no activation security/runtime path change in
  the correction: Gate 2 focused tests 8/8 PASS and Gate 2 Mongo integration
  2/2 PASS against `athar_stage55_test`.
- Owner browser activation, URL fragment removal, fixture cleanup, no
  automatic Admin session, and independent password visibility controls:
  PASS as previously observed.
- Earlier `git diff --check`: PASS. The current corrected diff is checked
  separately in the final review.

Later reported evidence for the current working-tree snapshot is separate:
the isolated Next.js production build passed with exit code 0, TypeScript
passed during the build, and static generation completed 39/39 pages. The
current Playwright activation test passed 1/1 with `page.route()` intercepting
`/api/admin/activate`, and Next MCP previously reported no compilation issues.
The mock browser test proves fragment removal, independent password visibility
controls, and non-clickable success guidance; it does **not** prove a real
activation transaction, Admin identity creation, or preservation of an existing
Customer session. The previous real-browser fixture observations and Mongo
results above remain historical evidence, not new results for this snapshot.

At the time of that review, current Owner-browser acceptance and fresh Mongo
transaction evidence were still pending. The later evidence and final Owner
decision are recorded separately below; the historical results above are not
relabeled as fresh verification. Any future real-API browser activation still
requires the separately approved, database-compatible fixture procedure
described above.

The historical dedicated Stage 10.1 Mongo test passed 1/1 against
`athar_stage55_test`. It was **not rerun** for this Gate 2 correction and is
not a fresh Gate 2 PASS. The Gate 2 Mongo 2/2 result above is separate.

## Required non-Mongo regression mapping

The Gate 2 focused 8/8 result covers the Gate 2 activation tests, not by
itself the Gate 1 and Stage 10.1 regression suites required by the Goal
Contract. The existing non-Mongo regression files are
`tests/stage-10.2-admin-provisioning.test.ts` (Gate 1) and
`tests/stage-10.1-admin-authorization.test.ts` (Stage 10.1). The Owner ran
both after the correction without the separate dedicated-Mongo files:

```powershell
node --conditions=react-server --import tsx --test tests/stage-10.2-admin-provisioning.test.ts tests/stage-10.1-admin-authorization.test.ts
```

Owner-reported result: **11/11 PASS**, 0 failed, 0 skipped. This does not
replace the historical Stage 10.1 dedicated Mongo evidence or the separate
Gate 2 Mongo evidence.

Historical record: Gate 2 Final Recheck: PASS. Owner Signoff: APPROVED. Those
decisions did not authorize staging, an implementation checkpoint, commit,
push, or production exposure. Gate 2 was not checkpointed or closed. The
then-current working-tree acceptance review remained pending; this historical
signoff is not a new PASS for later local changes. Admin Login and Recovery
remain outside Gate 2 and are not accepted by this record.

## Current working-tree Owner signoff and local closure — 2026-10-16

The Owner explicitly approved final Stage 10.2 / Gate 2 signoff for the
current implementation and authorized this documentation-only closure record.
The acceptance evidence was reported from the isolated verification runs;
these results were not rerun as part of this documentation update:

- Isolated Windows production build: exit code 0, TypeScript PASS, static
  generation 39/39, with the activation page and API in the route graph.
- Unit/API/security and Gate 1 / Stage 10.1 regression batch: 23/23 PASS.
  Focused affected-file ESLint: PASS for 17 files. The preliminary secret scan
  passed within its checked patterns, not as an exhaustive secret audit.
- Current Gate 2 Mongo integration: 2/2 PASS, 0 failed, 0 skipped, exit code 0
  on a disposable local MongoDB replica set using only `athar_stage55_test`.
  The owned process, listener, and disposable test directory were cleaned up;
  this did not test Atlas permissions or production MongoDB.
- Activation UI Playwright: 1/1 PASS with the activation API intercepted.
  Focused mocked-session Playwright: 1/1 PASS. Next MCP compilation checks
  previously reported no issues. Mocked tests are not real activation or
  authenticated-Customer-session end-to-end tests.
- Owner Browser Acceptance: PASS by the Owner's explicit confirmation.
  The Owner confirmed review of desktop presentation, mobile layout, keyboard
  usability, URL-fragment removal, and the activation error state in the local
  browser. The activation success state was verified through isolated
  Playwright testing, not the Owner's personal browser observation. The Owner
  accepted this distinction for final signoff.

Session evidence is bounded: `credentials: "omit"`, the absence of session
cookies in the activation response, the mocked browser's unchanged synthetic
Customer cookie, and the activation transaction's scoped writes support
session isolation. A live end-to-end test with an actual authenticated Auth.js
Customer session was **not performed** and is not recorded as PASS. The Owner
explicitly accepted that limitation in the final signoff.

Against the mandatory verification and sequencing criteria in the locked
`docs/STAGE-10.2-GATE-2-GOAL-CONTRACT.md`, the Owner accepted the reported
technical evidence and completed Owner-browser gate, then explicitly approved
final Gate 2 signoff. **Gate 2 status: CLOSED / VERIFIED LOCALLY / OWNER SIGNED
OFF.** This closes only Admin Invitation Activation & Password Setup; overall
Stage 10.2 remains in progress. It does not accept Admin Login or Recovery,
create a real Admin identity, authorize a live invitation or email, permit
production exposure, or authorize a checkpoint, commit, push, merge, or deploy.
