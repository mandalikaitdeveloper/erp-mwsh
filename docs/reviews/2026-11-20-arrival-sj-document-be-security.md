# Security Review — arrival with Surat Jalan document (BE track)

Scope: apps/api (modules/application/purchase/tracking, modules/application/qc/incoming, modules/application/qc/attachment, modules/application/qc/internal, test/purchase/tracking, test/qc, test/setup.ts)
Skill: backend-security-review
Findings: no must-fix (high) finding. Original review: four should-fix findings (SF1–SF4) and two notes (N1–N2), all closed below. Rework review of `git diff 226114141..HEAD` (T26, T27): three should-fix findings (RW-SF1 to RW-SF3, low or medium) and three notes (RW-N1 to RW-N3), all dispositioned on 2026-11-22: RW-SF1 and RW-N2 fixed, RW-SF2 and RW-SF3 first accepted as low risks and then fixed in the debt close-out T40 (`939a4e1ba`, `55df9a23d`), RW-N1 and RW-N3 no action. No open high or medium finding. Details in "Rework 2026-11-22".
Remediation: Original review: SF1, SF2, SF3 (part a) fixed in `5a60fb633` (`fix(qc): SF1 SF2 SF3 create checks before file work`). SF4 fixed in
`bdb33423e` (`test(api): SF4 reset QC rows in one transaction`). `e3488c43f` fixes the SF1 route test so it clears the storage spy
that another test file installs. SF3 parts (b) and (c) are rejected or accepted as a low risk (see SF3). N1 and N2: no action.
Rework (dispositions of 2026-11-22, orchestrator decision):
RW-SF1 ACCEPTED and fixed in `3b2d181c4` (`fix(api): RW-SF1 cap the arrival payload part`): `tracking.controller.ts` refuses a `payload` text part over 16 KiB (`ARRIVAL_PAYLOAD_MAX_CHARS`) with 422 and path `["payload"]` before `JSON.parse`.
RW-N2 ACCEPTED and fixed in the same commit: the present answer was 500, so the controller maps a `parseBody` failure to 400 (the parse failure only).
RW-SF2 first ACCEPTED AS A LOW RISK, later FIXED in `939a4e1ba` (`fix(api): T40 RW-SF2 answer arrival access before the body is parsed`, debt close-out T40, option (b)): `arriveShipmentHandler` calls `trackingService.assertArrivalAllowed` before `parseBody`; it runs the tracking write check, the scoped PO lookup (404), and the arrival grants (403). The command repeats the checks and stays the authority.
RW-SF3 first ACCEPTED AS A LOW RISK, later FIXED in `55df9a23d` (`fix(api): T40 RW-SF3 lock parallel identical arrival requests`, debt close-out T40): a Redis `SET NX PX` lock (90 s) on PO, actor, and idempotency key wraps the store and the transaction (`incoming-arrival-lock.shared.ts`); a loser polls for the replay for at most 10 s, then answers 409 `ARRIVAL_IN_PROGRESS`; Redis down fails open.
RW-N1: no backend action; the branch review checks the web mapping. RW-N3: no action.
Re-review: Debt close-out T40, 2026-11-22, after `939a4e1ba` (RW-SF2) and `55df9a23d` (RW-SF3), all green, run in this order:
`bun run --cwd apps/api test src/test/purchase/tracking/tracking.arrival.test.ts` RED first (3 fail: a broken multipart body from a caller without the receive key or `qc:incoming:create` answered 400, an unknown PO answered 400; the 403 and 404 answers came after the parse), then GREEN (40 pass, 0 fail);
`bun run --cwd apps/api test src/test/purchase/tracking/tracking.arrival-files.test.ts` RED first (4 fail: 10 `putObject` calls for 5 parallel identical requests, no 409 under a held lock, no fail-open warning), then GREEN (23 pass, 0 fail);
`bun run --cwd apps/api typecheck:heap` (exit 0, 0 errors);
`bun run --cwd apps/api check:conventions` (0 error, 1 warn R007 in `forecast/settings/settings.service.ts`, not in this change);
`bun run --cwd apps/api check:arch` (32 pass, 1 timeout: AC28 `satellite-permission.arch.test.ts`, known slow; the file alone: 10 pass, 0 fail);
`bun run --cwd apps/api test src/test/purchase/tracking` (210 pass, 0 fail);
`bun run --cwd apps/api test src/test/qc` (206 pass, 0 fail).
`bun run check:security` and the full gates run in the verify step of the branch, not in this launch.
Re-review: Rework fix launch, 2026-11-22, after `3b2d181c4`, all green, run in this order:
`bun run --cwd apps/api test src/test/purchase/tracking/tracking.arrival.test.ts` RED first (2 fail: the 1 MiB `payload` part answered 422 with path `[]` from the strict schema, not `["payload"]`; the no-boundary request answered 500), then GREEN (36 pass, 0 fail) after the fix;
`bun run --cwd apps/api typecheck:heap` (exit 0, 0 errors);
`bun run --cwd apps/api check:conventions` (0 error, 1 warn R007 in `forecast/settings/settings.service.ts`, not in this change);
`bun run --cwd apps/api test src/test/purchase/tracking` (199 pass, 0 fail);
`bun run --cwd apps/api test src/test/qc` (206 pass, 0 fail).
`bun run check:security` and the full gates run in the verify step of the branch, not in this launch.
Re-review: Rework checkpoint on HEAD after T27 (`57d327022`), 2026-11-22, all green, run in this order:
`bun run --cwd apps/api typecheck:heap` (exit 0, 0 errors);
`NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` (check:conventions 0 error, 1 warn R007 in `forecast/settings/settings.service.ts`, not in this change; check:arch 33 pass, 0 fail; tsc exit 0);
`bun run --cwd apps/api test src/test/purchase/tracking` (197 pass, 0 fail);
`bun run --cwd apps/api test src/test/qc` (206 pass, 0 fail).
`bun run check:security` and the full gates run in the verify step of the branch, not in this launch.
Earlier re-review: O7 baseline on the merged branch (2026-11-21, after the records commit `36a5c90c2`): `bun run check:security -- --base ee56c6dbd98c3d25e00cd5b3ff54f5cfe17a93c7 --head HEAD` → `security-quality: PASS (80 changed files, 2 security scope(s))`. After the CODE branch r1 fix `de4511f09` (upload replay before the cancelled guard; `src/test/qc/attachment/` 30 pass) the same command on `a6dee621c` → `security-quality: PASS (82 changed files, 2 security scope(s))`; on the finish commit: `security-quality: PASS (84 changed files, 2 security scope(s))` (two more record files, no source change). Earlier re-review lines follow.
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

## Rework 2026-11-22 (T26, T27)

Diff reviewed: `git diff 226114141..HEAD` (T26 arrival command takes the files, T27 arrival route takes multipart; test files
and fixtures). Routes reviewed: 9 tracking routes (`tracking.route.ts`); the changed one is
`POST /purchase/tracking/:poSlug/shipments/:shipmentSlug/arrival` (multipart); the 8 siblings were re-read and keep
`requirePerm(trackingRead)` first (the `route registration structure (BSEC001)` test passes). `POST /qc/incoming` is closed
with 409 since the receipt flow and is not part of this diff.

### Should fix

#### RW-SF1 — The `payload` text part has no size cap before `JSON.parse` (S22, H03)

Where: `tracking.controller.ts` `parseArrivalParts`: `JSON.parse(payloadText)` runs on the whole text part.
Risk: the route key passes for any tracking writer, and `bodyLimit` allows 101 MiB. A caller can send a `payload` part of about
100 MiB of text. The server buffers it in `parseBody`, then `JSON.parse` builds a large object graph before the shared schema
refuses it. The valid payload has 7 short fields (under 1 KB), so the headroom is about 100,000 times.
Proposed fix: before `JSON.parse`, refuse a `payload` text longer than 16 KiB with 422 and a path of `["payload"]`. Put the cap
as a named constant next to the other part constants in the controller. Add a route test: a 1 MiB `payload` part answers 422
and the service is not called (no storage call, no arrival).

#### RW-SF2 — A caller who lacks the PO category receive key still makes the server buffer the whole body (S01, S22)

Where: `tracking.controller.ts` `arriveShipmentHandler` calls `parseArrivalParts` (`parseBody`) first. The category check is in
`tracking.service.ts` `runArriveShipment`, after the parse.
Risk: an actor with the two tracking keys and `qc:incoming:create` but without the category receive key sends a 100 MiB body
and gets 403 only after the body sits in memory. The SF1 test proves no file is read, hashed, or stored; it does not prove
that the body was not buffered. The same exposure as SF3 of the original review; the attacker is an authenticated insider.
Proposed fix, smallest first: (a) accept and record it as low, as SF3 did; (b) before `parseBody`, call a small service function
(`assertArrivalAllowed(poSlug, actor)`) that runs `assertWriteAccess`, the PO lookup, and `assertArrivalAccess`; the command
repeats the check, so the cost is one indexed PO read. Decide with the owner. The route test "403 with a large valid body makes
no storage call (SF1)" stays.

#### RW-SF3 — Parallel identical requests each store the full files before one wins (S11, S22)

Where: `tracking.service.ts` `runArriveShipment`: the replay lookup is not locked, so N identical requests all pass it, all call
`storeArrivalFiles`, and N-1 of them delete their objects after the transaction finds the replay.
Risk: a client that sends 10 identical 100 MiB requests at once makes about 1 GiB of storage writes and deletes for one effect.
The data stays correct (one arrival, AB1 and T08 tests pass); the cost is storage traffic and memory.
Proposed fix: accept as low, as api.md already says for the stale case (README → Clarifications); or take a short Redis `SET NX`
lock on actor + `idempotency_key` around the store and the transaction, released in `finally` (J-rules), and answer the loser
with the replay lookup after the lock frees. Decide with the owner; the second option adds a Redis dependency to the command.

### Dispositions (2026-11-22)

- RW-SF1: ACCEPTED, fixed in `3b2d181c4`. Tests: "422 on a payload part over 16 KiB, before JSON.parse, and the service is not called (RW-SF1)" (no `JSON.parse` of the large text, no service call, no storage call, no arrival).
- RW-SF2: ACCEPTED AS A LOW RISK on 2026-11-22; FIXED later in `939a4e1ba` (debt close-out T40). Tests: "403 before the body is parsed for a caller without the PO category receive key / qc:incoming:create: a broken multipart body answers 403, not 400 (RW-SF2, broken-body proof)" and the 404 twin for an unknown PO.
- RW-SF3: ACCEPTED AS A LOW RISK on 2026-11-22; FIXED later in `55df9a23d` (debt close-out T40). Tests in `tracking.arrival-files.test.ts`: five parallel identical requests call `putObject` for one set of files and share one arrival slug; lock released after success and after a refusal; 409 `ARRIVAL_IN_PROGRESS` after the bounded wait with the other lock untouched; fail-open on a Redis outage; a failed release does not change the answer.
- RW-N2: ACCEPTED, fixed in `3b2d181c4` (present answer was 500, now 400). Test: "a multipart request without a boundary answers 4xx, not 500, and stores nothing (RW-N2)".
- RW-N1: no backend action (the branch review checks the web mapping). RW-N3: no action.

### Notes (no action required for the gate)

- RW-N1 — The 422 of an invalid `payload` field keeps the field paths as the JSON route answered (`["idempotency_key"]`, no
  `payload` prefix), as api.md says ("as today"). The withdrawn `POST /qc/incoming` controller prefixed them with `payload`.
  The code review must check that the FE track (T30, T31) maps the unprefixed paths onto the form fields.
- RW-N2 — A multipart request with a broken boundary makes `parseBody` throw. The route test set does not cover it. The
  `errorHandler` answer for that case is not verified in this review ([Guessing]: Hono raises an `HTTPException` 400).
  Proposed fix: one route test with a `multipart/form-data` header, no boundary, and a short body; expect a 4xx and nothing stored.
- RW-N3 — A process crash between `putObject` and the commit leaves an orphan object. Accepted in api.md; the warning log names
  the key only when a delete fails.

### Coverage (owasp.md), rework

Idempotency: found, passes. The hash covers the payload and the SHA-256, name, size, and type of each file; the replay answers
before the stale and arrived guards and stores nothing; another payload or file is 409; parallel identical requests make one
arrival (RW-SF3 is a cost note). Tests: `tracking.arrival.test.ts`, `tracking.arrival-files.test.ts`.
Race conditions: found, passes. The transaction locks the PO and the shipment and checks the replay, `arrived_on`, and
`revision` again (AB1, AB2). The unlocked read before the store is only a cost guard.
N+1: not found. The attachments are one `createManyAndReturn`; the audit events are one `writeAuditEvents` call; the file reads
and puts run in parallel with a maximum of 5.

Rows that this change touches:
- Broken access control / BOLA (API1): not found. `requirePerm(trackingRead)` and `requirePerm(trackingWrite)` come first; the
  service checks `qc:incoming:create` and the PO category receive and read keys; the PO lookup is scoped by `readableCategories`
  (404 for another category). 401 test, and 403 tests per missing key (tracking write, category receive, `qc:incoming:create`,
  category read, every key).
- Broken authentication (API2), cryptographic failures (A04), identification failures (A07): n/a. No token or session code.
- Broken object property level authorization (API3): not found. The strict payload schema and the unknown-part check (422)
  refuse extra fields; the server sets title, actor, `sj_document_required`, and keys.
- Unrestricted resource consumption (API4): found: RW-SF1, RW-SF2, RW-SF3. `bodyLimit` (100 MiB + 1 MiB) runs before the parse
  (413 `DOCUMENT_FILE_TOO_LARGE`, test); counts and sizes are checked before any byte is read; the 60 s Hono timeout stays.
- Broken function level authorization (API5): not found. No new route.
- Unrestricted access to sensitive business flows (API6): not found. A Surat Jalan file is required (400
  `QC_SJ_DOCUMENT_REQUIRED`); one arrival per shipment (409).
- SSRF (API7), unsafe consumption of APIs (API10), vulnerable components (A03): n/a. No outbound URL, no dependency change.
- Security misconfiguration (API8, A02): not found. No env, CORS, or header change.
- Improper inventory management (API9): not found. The route inventory test lists the same nine routes.
- Injection (A05): not found. No raw SQL. The activity log text holds only server-owned values (slugs, the incoming code); the
  `sj_number` is not in it (L139 holds).
- Insecure design (A06): not found. BR1, BR2, BR9 hold in the command and by the deferred trigger.
- Software and data integrity failures (A08): not found. The file type is decided by its bytes (`assertDocumentFile`); keys are
  random UUIDs, not file names.
- Logging and alerting failures (A09): not found. One activity log row per first arrival, none on a replay (route test); one
  `ATTACHMENT_ADDED` audit event per file.
- Mishandling of exceptional conditions (A10): not found. Every failure after the store deletes the objects, also a replay found
  inside the transaction; a failed delete logs a warning with the key and keeps the first error (test in
  `tracking.arrival-files.test.ts`).

### Abuse-case walk, rework

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file |
|---|---|---|---|---|---|---|---|
| POST /purchase/tracking/:poSlug/shipments/:shipmentSlug/arrival | ok: strict payload, unknown part 422, server owns title, actor, flag | ok: S11 replay 200, one log, one arrival (RW-SF3 cost note) | ok: 403 per key, no storage call (SF1 test) | ok: PO scoped by category, 404 | ok: count, 50 MB, 100 MB, body limit 413 | ok: arrived shipment 409, stale revision 409 | ok: magic bytes, named part and index (RW-SF1 covers the text part) |

### Checked, no issue, rework

- Authorization: 1 changed route gated (`requirePerm` first); BSEC001 structure test updated for the multipart limit and still
  checks the order read key, write key, limit, validation.
- Test hygiene: no `.skip`, no weakened assertion. The 8 JSON route tests moved to multipart with the same assertions; the
  BSEC001 structure test now expects `limitArrivalBody()` before `validate("param"` and no `validate("json"` on the arrival.
- Controller stays thin: parsing only; the service owns every check.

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
