# Security Review — arrival with Surat Jalan document (BE track)

Scope: apps/api (modules/application/qc/incoming, modules/application/qc/attachment, modules/application/qc/internal, test/qc, test/setup.ts)
Skill: backend-security-review
Findings: no must-fix (high) finding. Four should-fix findings (SF1–SF4, medium or low) and two notes (N1–N2). Details below.
Remediation: SF1, SF2, SF3 (part a) fixed in `5a60fb633` (`fix(qc): SF1 SF2 SF3 create checks before file work`). SF4 fixed in
`bdb33423e` (`test(api): SF4 reset QC rows in one transaction`). `e3488c43f` fixes the SF1 route test so it clears the storage spy
that another test file installs. SF3 parts (b) and (c) are rejected or accepted as a low risk (see SF3). N1 and N2: no action.
Re-review: O7 baseline on the merged branch (2026-11-21, after the records commit `36a5c90c2`): `bun run check:security -- --base ee56c6dbd98c3d25e00cd5b3ff54f5cfe17a93c7 --head HEAD` → `security-quality: PASS (80 changed files, 2 security scope(s))`. After the CODE branch r1 fix `de4511f09` (upload replay before the cancelled guard; `src/test/qc/attachment/` 30 pass) the same command on `a6dee621c` → `security-quality: PASS (82 changed files, 2 security scope(s))`; on the finish commit: `security-quality: PASS (84 changed files, 2 security scope(s))` (two more record files, no source change). Earlier re-review lines follow.
Earlier re-review: after CODE r1 F1 (401 tests for download and delete, commit `142665404`): `bun run --cwd apps/api test src/test/qc/attachment/` (27 pass, 0 fail);
`bun run --cwd apps/api typecheck:heap` (exit 0); `bun run --cwd apps/api check:conventions` did not finish in the worker (the system stopped it for low memory); the orchestrator reran it on `5f0f801f4`: 0 error, 1 warn (R007 in `forecast/settings/settings.service.ts`, outside this change).
Earlier re-review: on HEAD `e3488c43f`, all green, run in this order:
`bun run --cwd apps/api test src/test/qc/` (180 pass, 0 fail);
`po.cancel-incoming.test.ts` (1 pass), `receipt.routes.test.ts` (17 pass), `warehouse.service.test.ts` (22 pass),
`anchor-group.qc.test.ts` (6 pass), each with `bun run --cwd apps/api test <path>`;
`bun run --cwd apps/api typecheck:heap` (0 errors);
`bun run --cwd apps/api check:conventions` (0 error, 1 warn R007 in `forecast/settings/settings.service.ts`, not in this change);
`bun run --cwd apps/api check:arch` (31 pass, 0 fail);
`bun run check:parity` (0 error, 0 warn).
`bun run check:security` and the full API gate run in the verify step of the branch, not in this launch.
Status: PASS

Diff reviewed: `git diff 9fb78626f..HEAD` (tasks T7, T24, T8, T9). Routes reviewed: 6 of the QC attachment and
incoming route files that the diff touches: `POST /qc/incoming` (changed), `POST /qc/attachment/:owner_type/:owner_slug`
(changed), `DELETE /qc/attachment/:owner_type/:owner_slug/:attachment_slug` (changed), `GET …/download`, `GET /qc/incoming`,
`GET /qc/incoming/:slug` (untouched siblings, gates re-read).

## Should fix

### SF1 — The create reads and hashes up to 100 MiB before the category permission check (S01, S22)

Where: `incoming.service.ts` `create` → `prepareArrivalFiles` runs first; the early `assertPurchaseCategory` runs after it.
Risk: an actor with `qc:incoming:create` but without the PO category receive key makes the server copy and hash the
whole body, then gets 403. The route key passes, so this is a cost amplification for a forbidden caller.
Proposed fix: look up the PO and run the early category check first, then prepare the files. The replay check stays after
the file hash (it needs the hash). Add a route test: 403 for the category-less token with a large valid body.
Disposition: ACCEPTED and fixed in `5a60fb633`. `create` checks the count and the sizes (no byte read), looks up the PO, runs the
category check, and only then reads and hashes the files. Tests: service test "a forbidden actor is refused before any file is
read (SF1)" (the `arrayBuffer` of the file is never called; also for an unknown PO) and route test "403 for a token without the
PO category key, with a large valid body and no storage call (SF1)". RED run before the fix: the service test failed with
`Expected number of calls: 0 / Received number of calls: 1`.

### SF2 — Objects are stored before the PO version and state are checked (S22, D14)

Where: `incoming.service.ts` `create`: `storeArrivalFiles` runs before the transaction that checks `expected_po_version`,
the PO status, the warehouses, and the remainder.
Risk: a stale or invalid request (wrong version, PO not receivable, no remainder) still writes up to 100 MiB to storage and
deletes it afterwards. A client that loops on such requests makes storage traffic with no effect on data.
Proposed fix: one cheap read before the put: PO `version` and `status` against the request (the transaction stays the
authority). A stale version then returns 409 with no storage call. Keep the BR2 test of the failing transaction by using a
failure that only the transaction can see (a concurrent version change) or a failing remainder check.
Disposition: ACCEPTED and fixed in `5a60fb633`. After the replay check and before the put, `create` compares the PO `version`
with `expected_po_version` (409 `STALE_VERSION`) and the PO status with the receivable statuses (400 `QC_STATE_INVALID`). The
transaction repeats every check under the PO lock and stays the authority. Tests: "a stale PO version or a PO that cannot receive
is refused before any object is stored (SF2)" (no put, no delete). The BR2 test now makes the first arrival take the whole
remainder, so only the transaction refuses the second create (`QC_QUANTITY_MISMATCH`); it asserts that two objects were stored
and both were deleted. RED run before the fix: `Expected number of calls: 0 / Received number of calls: 2`.

### SF3 — Peak memory per create is about three times the body (S22)

Where: `incoming.controller.ts` (`parseBody` holds the whole multipart body), `prepareArrivalFiles` (`arrayBuffer` copy per
file), then `storeArrivalFiles` (the buffers stay until the put ends).
Risk: one request of 100 MiB can hold 200–300 MiB. Ten parallel creates by permitted users hold 2–3 GiB. There is no
per-route rate limit and no concurrency cap on this route.
Proposed fix, smallest first: (a) release the `File` references after the buffers exist (read each file once, drop the
`File`); (b) a small in-process semaphore of 2–3 concurrent creates, answering 429 or queuing; (c) accept and record the risk
for the expected use (a few Purchase staff). Decide with the owner; the user chose the 100 MB total (A5), not the cap.
Disposition: (a) ACCEPTED and done in `5a60fb633`: each file is read once, and the service keeps only its bytes, name, size,
and hash (`ArrivalFile` has no `File` field). (b) REJECTED for this change: a semaphore and a 429 are behavior that the module
docs do not have. (c) ACCEPTED as a low risk. Remaining risk: the caller still holds the parsed `File` objects while the
service stores the buffers, so a create holds up to about twice the body (a copy per file plus the parsed body). The user set
the 100 MB total (README, A5), and the expected use is a few Purchase staff, so ten parallel 100 MB creates are not expected.
No test covers part (a): the memory effect is not observable in a unit test, and the existing create tests cover the behavior.

### SF4 — The deferred trigger makes `src/test/setup.ts` fail the whole test run after a crashed run (T04, D13)

Where: `apps/api/src/test/setup.ts:26` (`resetDatabase`) deletes `qc_attachments` before `qc_incomings` in separate statements.
Risk: an arrival with `sj_document_required = true` that a failed run leaves behind makes the preload fail with
`qc_arrival_sj_document: arrival … needs at least one active Surat Jalan file`, for every test file. This happened once in this
launch and needed a manual cleanup of the test database. `src/test/qc/qc.fixture.ts` (`cleanupQcRows`) is fixed in T8; the
preload is outside the BE ownership.
Proposed fix (owner: ARC or a plan task with `src/test/setup.ts` in its Files): wrap the QC part of `resetDatabase` in one
`prisma.$transaction`, as `cleanupQcRows` now does.
Disposition: ACCEPTED and fixed in `bdb33423e` (the plan owner gave `src/test/setup.ts` to the BE track for this one change,
plan note N8). The QC deletes of `resetDatabase` run in one `prisma.$transaction`; nothing else in the file changed. Test:
`src/test/qc/reset-database.test.ts` leaves an arrival with `sj_document_required = true` and its Surat Jalan file in the test
database, calls `resetDatabase`, and asserts that it resolves and the rows are gone; a second test does the same for an
arrival with the flag and no file. RED run before the fix: the first test failed with
`Expected promise that resolves / Received promise that rejected` (the deferred trigger refused the separate attachment delete).
The second state already passed before the fix; the trigger fires on the attachment delete, so the arrival with a file is the
state that broke the preload.

## Notes (no action required for the gate)

- N1 — `POST /qc/incoming` has no `validate("json", …)`, because the body is multipart. The controller parses the parts with the
  shared schema, as the attachment upload does. If `check:security` (BSEC002) flags it, add the route to the multipart exception
  of the checker in a task with `scripts/` in its Files; do not add a dummy validator. Disposition: no action.
- N2 — Request hashes of uploads stored before T7 have no `document_type`. A retry of a pre-deploy upload with its old key gets
  409 `IDEMPOTENCY_CONFLICT`. Browsers send a new key per submission, so the impact is a one-time retry window at deploy.
  Disposition: no action.

## Coverage (owasp.md)

Idempotency: found, passes. Create hash covers the payload and the SHA-256, name, size, type of each file; replay returns the
first arrival with no second log and no stored object; other content is 409; two parallel identical creates make one arrival
(T08 tests in `incoming.service.test.ts`). Upload hash now covers `document_type`.
Race conditions: found, passes. Delete guards read the status and count Surat Jalan files under the owner row lock the receive
also takes (AB3 parallel deletes, AB4 delete behind a held lock); the deferred trigger is the database backstop (D13).
N+1: not found. The SJ guard is one `count`; the create writes attachments with one `createManyAndReturn`; the detail still
reads attachments in one `include`. Up to five S3 puts run in parallel (`Promise.allSettled`), outside the transaction.

OWASP Top 10:2025 and API Top 10:2023, rows that this change touches:
- Broken access control / BOLA (API1): not found. Owner permission and the PO category read key are checked in the service for
  upload and delete; the create checks the category receive key in the service. 401 and 403 tests exist on the create, the
  upload, and the delete. SF1 is an ordering finding, not a bypass.
- Broken authentication (API2): n/a. No token or session code changed.
- Broken object property level authorization (API3): not found. The request cannot set owner, actor, status, `file_key`, or
  `sj_document_required`; the strict shared schemas and the route picks reject extra fields (tests: 422 on `status`, on an
  unknown part).
- Unrestricted resource consumption (API4): found: SF1, SF2, SF3. `bodyLimit` (100 MiB + 1 MiB) runs before the parse; counts
  and sizes are checked before the buffer copy; the 60 s Hono timeout stays.
- Broken function level authorization (API5): not found. No new route; the create keeps `qc:incoming:create`.
- Unrestricted access to sensitive business flows (API6): not found. A file is required for a new arrival; the receive is
  unchanged; the delete after the receive is refused (S13).
- SSRF (API7): n/a. No outbound URL from user input; storage keys are random.
- Security misconfiguration (API8, A02): not found. No env, CORS, or header change.
- Improper inventory management (API9): note: `api.md` writes `/api/app/qc/attachments/…`, the mounted path is
  `/api/app/qc/attachment/…`. Docs fix for ARC (T18).
- Unsafe consumption of APIs (API10): n/a.
- Injection (A05): not found. No raw SQL added; the title uses the SJ number as text only. Pre-existing: the activity log of
  the create and the upload carries user text; the controllers do not strip control characters (L139). Not caused by this change.
- Insecure design (A06): not found. BR1, BR2, BR6, BR7 are enforced in the service and by the trigger.
- Software and data integrity failures (A08): not found. File type is decided by magic bytes (`assertDocumentFile`) on the
  create and the upload; a disguised file is refused (tests AC15, AB6).
- Logging and alerting failures (A09): not found. Upload and delete keep their audit events and activity logs; the create writes
  one `ATTACHMENT_ADDED` event per file with the actor.
- Vulnerable and outdated components (A03): n/a. No dependency change.
- Mishandling of exceptional conditions (A10): not found. A failed put removes the objects already stored; a failed
  transaction and a replay remove all stored objects; a failed `deleteObject` logs a warning and does not hide the first error.
  Residual: a process crash between the put and the commit leaves an orphan object, as the present upload does.
- Cryptographic failures (A04), identification failures (A07): n/a.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file |
|---|---|---|---|---|---|---|---|
| POST /qc/incoming | ok: strict payload schema, server sets title, actor, flag | ok: S11, one arrival, replay stores nothing | ok (SF1 fixed: the 403 comes before any file read) | ok: PO category key | ok: count, size, total limits | n/a | ok: magic bytes, 5 files, 100 MB |
| POST /qc/attachment/:type/:slug | ok: strict fields, type enum | ok: hash covers type | ok | ok: owner lookup, 404 | ok: 50 MB, 30 active | ok: refused on CANCELLED | ok |
| DELETE /qc/attachment/:type/:slug/:file | ok | ok: replay by delete key | ok | ok | n/a | ok: locked after the receive, last SJ stays | n/a |

## Checked, no issue

- Authorization: 3 changed routes gated (`requirePerm` first, owner key in the service) with 401 and 403 route tests; the 403
  tokens are `is_system: false`.
- SQL: no raw SQL added; `Prisma.raw` unchanged (constant table names).
- Fraud and integrity: S10 (server-computed title, actor, flag), S11, S13, D12–D14 (lock order PO → Incoming → documents kept),
  D13 (trigger). Abuse cases AB1–AB6 each have a test in `src/test/qc/`.
- Test hygiene: no `.skip`, no weakened assertion. One earlier assertion changed on purpose: timelines now also hold
  `ATTACHMENT_ADDED` (two tests filter or sort it).
