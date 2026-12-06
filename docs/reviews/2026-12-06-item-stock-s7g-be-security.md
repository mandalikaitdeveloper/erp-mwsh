# Security review: item stock S7g, BE track (T12)

Skill: backend-security-review
Scope: apps/api (warehouse/item-stock/outlet-sales with its queue/ worker and the five `*.shared.ts` files, warehouse/item-stock/item-stock.route.ts, warehouse/item-stock/outlet/outlet.service.ts, warehouse/item-stock/stock/stock-read.shared.ts, lib/item-stock-ledger.ts, config/queue.ts, worker.ts, with their tests; diff 0cdc15964..HEAD; packages/shared and apps/api/prisma are ARC-owned and were read for the key, its dependency, and the CHECKs only)
Findings: F1 low (a late second processor of one import could replace DONE with RUNNING or FAILED; found by T11, fixed in two commits); F2 low (a repeated execute wrote one activity log row per call, not one per import; fixed); F3 low (AB40, AB42, and AB43 had no test named after them; fixed by names only); I1 to I5 info. No high or medium finding.
Remediation: F1 and F3 are fixed in commits `6b804bfe2` and `de8359d9d`. F2 is fixed in commit `d5a8edad6` (see "Dispositions"). Every finding below keeps its original text as the record of the review.
Re-review: done on the fix commits `6b804bfe2` and `de8359d9d` by the BE position (self-review, not the CODE gate). RED before FIX1: the test "three runs of the processor for one import at the same time" got `FAILED` from 2 of 3 runs instead of `DONE` with one slug (1 test failed in `s7g.races.test.ts`). GREEN after: 13 of 13 in that file, 141 of 141 in the file plus `outlet-sales/`, 1253 of 1253 in `src/test/lib/item-stock-ledger.test.ts` plus `src/test/warehouse/item-stock`. Then `bun run --cwd apps/api gate` exit 0 (conventions 0 error, arch 80 pass, typecheck clean). The fixes add no route, no dependency, no migration, no queue, and no environment variable. The scan result is in "Scan on the evidence commit". Baseline before this file existed: `Evidence is missing backend-security-review` expected; no BSEC finding is expected.
Re-review (CODE review r1, c-F1 cancel part and s-F2): done on the fix commits `a416bd482` (ARC) and `9c6505329` (BE) by the BE position (self-review, not the CODE gate). The migration `20261206061657_item_stock_s7g_cancel_request_hash` adds `cancel_request_hash` and extends the status CHECK to seven cancel columns; it adds no index and drops none. The cancel stores the hash of `["item-stock-sales-import-cancel", slug, expected_version, reason]` in its transaction; a replay compares the hash, and the same key with another hash answers 409 `IDEMPOTENCY_CONFLICT`. The cancel DTO is now read inside the transaction, so a committed cancel always reaches `logActivity`; a replay still writes no row. RED before the fix: the new test "S02: a committed cancel writes its activity log even when a read after the commit would fail" got 500 and no log row (1 fail); the cancel tests failed with 500 until the hash was stored. GREEN after: 146 of 146 in `outlet-sales/` plus `s7g.races.test.ts`, 22 of 22 in `item-stock-s7g.migration.test.ts`, `test:migration` 749 pass, `packages/shared` gate 3028 pass, `apps/api` gate exit 0. `bun run check:security` after the fix: exit 0 (`security-quality: PASS`, 53 changed files, 1 security scope). The route, the permission keys, the dependencies, the queue, and the environment variables do not change.

Re-review (F2): done on the fix commit `d5a8edad6` by the BE position (self-review, not the CODE gate). RED before the fix: two new tests in `outlet-sales.execute.test.ts` (three sequential executes, three parallel executes) counted 3 log rows instead of 1. GREEN after: 143 of 143 in `outlet-sales/` plus `s7g.races.test.ts`; typecheck exit 0. The fix adds a backend-only `created` flag to the service result; the wire contract, route, dependency, migration, queue, and environment variable do not change. `bun run check:security` after the fix: exit 0 (`security-quality: PASS`, 52 changed files, 1 security scope).
Status: PASS

Reviewer: BE position (team mode), session of 2026-12-06, an own review of own code (self-review BE, not the CODE gate). Base 7df970d8f, contract SHA a5a8cf5a9, fork SHA 0cdc15964, HEAD after the commit `fix(item-stock): s7g running never overwrites DONE`. The test slot is flamboyan_s7g_be_test, Redis 6380 index 9. No probe file was needed: the existing tests cover each path below.

## Dispositions

Section result: F1, F2, and F3 fixed. Source of the dispositions: the T11 finding for F1 (orchestrator FIX1 instruction), this review for F2 and F3.

| Finding | Disposition | Fix | RED → GREEN |
|---|---|---|---|
| F1 low | FIXED | On P2002 the worker reads the header with `id = import_id` first. A header means the import is posted: it writes DONE with the slug and returns it (flow.md → S7g Execute step 2). Only a missing header goes to `duplicateRefusal`. Every FAILED write and the RUNNING write go through `writeItemStockSalesImportStatusUnlessDone`, one Lua script that reads and sets in one step and keeps a stored DONE. | RED: 2 of 3 runs ended `FAILED`. GREEN: all 3 end `{ state: "DONE", slug }`, status DONE, one header, one movement, balance 7. The helper test (a stored DONE stays under a FAILED and a RUNNING write; any other state is replaced) failed once with the DONE check broken (mutation), then passed after the restore. The RUNNING write in the worker has no deterministic interleave test (the window is the commit of the first processor); the helper test covers the guard. |
| F2 low | FIXED | `execute` returns `{ data, created }`. `created` is true only for the `SET NX` winner. The handler logs the activity only when `created` is true; a repeat answers 202 with the stored state and writes no row (as the cancel replay does). | RED: 3 log rows after 3 executes, in both the sequential and the parallel test. GREEN: exactly 1 row. |
| F3 low | FIXED (names only) | The tests of the three cases carry the tag: `AB40, AC167 ...` (`outlet-sales.worker.test.ts`), `AB42: ...` and `AB43: ...` (`outlet-sales.routes.test.ts`). | The tests pass unchanged (names only, no RED). |

## Routes reviewed

Section result: 9 route registrations gated by `requirePerm` first; no finding on a missing key.

`outlet-sales.route.ts`, mounted at `/outlet/sales-import` before the other `/outlet` routes (`item-stock.route.ts`). The import key is `outlet:item-stock:sales-import`; it depends on `outlet:item-stock:read` in `permission-dependencies.ts`.

| Route | Gate | Limiter | Other |
|---|---|---|---|
| GET `/template` | import key | `limitTableReports` (account and IP) | header only, `no-store` |
| POST `/preview` | import key | 10 per minute per account, shared with execute and cancel | `bodyLimit` 5 MiB + 64 KiB before the body is read; the service checks 5 MiB again before parsing |
| GET `/preview/:import_id` | import key | 120 per minute | `validate("param")` UUID; owner only |
| POST `/execute` | import key | shared 10 per minute | strict body `{ import_id }` |
| GET `/status/:import_id` | import key | 120 per minute | `validate("param")` UUID; owner only |
| GET `/`, `/:slug`, `/:slug/lines` | read key | 60 per minute | `validate` on param and query; take capped |
| POST `/:slug/cancel` | read key and import key | shared 10 per minute | 16 KB `bodyLimit`; strict body |

Static paths come first, so `template`, `preview`, and `status` never match `/:slug`. Tests: 401 and 403 for the template, preview, reload (`outlet-sales.routes.test.ts`), the execute and status (`outlet-sales.execute.test.ts`), the cancel (read key only and import key only both 403), and the three reads (`outlet-sales.list.test.ts`). No public route, no integration route, no new dependency, and no new environment variable. The new queue `ITEM_STOCK_SALES_IMPORT` is registered in `QUEUES` and `worker.ts`. `bun run check:audit` is not needed.

## Authorization and scope (S01, S05)

Section result: pass.

- S01: every route has its key first. The read key covers the history of all outlets by design (BR94, BR85), so `/:slug` and `/:slug/lines` have no scope filter. A foreign slug is an IDOR only in the sense of that decision; the data is the document, the totals, and the lines, never a file or a preview.
- S05: the preview and the status live in Redis under an envelope `{ owner, data }`. `ImportCacheService.get` returns null for another requester, so a foreign `import_id` answers 404 on the preview reload, the execute, and the status. `import_id` is a random UUID from `crypto.randomUUID()` and the param schema requires a UUID (422 otherwise). Tests: `outlet-sales.routes.test.ts` (reload), `outlet-sales.execute.test.ts` ("S05: another user, an unknown id, and an expired preview answer 404", and the same for the status). A stored value that is not a status reads as 404 (E05).
- The execute and the worker take the actor from the token (`ownerOf(c)`), never from the body. The job payload holds the import id and the actor email only, parsed first (J04, J06).
- Cancel: the actor id and email come from the token; the idempotency scope is per actor (`salesImportCancelScope(actor.id)`).

## Cancel integrity (S11, D12, AB41)

Section result: pass.

- An identical retry (same scope, key, slug, and request) answers the stored import with 200 before any lock, and again after the header lock when it committed while the call waited.
- The header row is locked `FOR UPDATE`; `CANCELLED` is 409 `SALES_IMPORT_CANCELLED`; an old `expected_version` is 409 `STALE_VERSION`; the write is `updateMany` with `id`, `version`, and `status: "POSTED"` in the `where`, so the guard holds even without the lock. A lost unique on (scope, key) maps to the stored result or 409 `STOCK_POSTING_CONFLICT`.
- Locks: header, then outlets `FOR SHARE`, then items `FOR UPDATE`, then one ledger call. The ledger keeps `qty_after >= reserved_after`, so a RETURN reserved by a Retur draft refuses the whole cancel (400 `STOCK_INSUFFICIENT`, AC173).
- Tests: `outlet-sales.cancel.test.ts` (cancel, second cancel 409, same key replay, same key with another reason or on another import 409 `IDEMPOTENCY_CONFLICT`, stale version, unknown slug, extra field 422, 401 and 403) and `s7g.races.test.ts` (two cancels with different keys under the held header lock, two with one key, and a cancel against a Retur reservation in both orders).

## SQL and N+1 (D04, D05, D09, D10)

Section result: pass.

Every raw query in the diff is a tagged template: the header lock and the totals in the cancel and read files, `pg_advisory_xact_lock(hashtext(${NUMBER_LOCK}))` and the last document number read in the post file, the clock read, and the ledger helper. `grep` over the added lines finds no `$queryRawUnsafe`, no `$executeRawUnsafe`, and no `Prisma.raw`. The preview makes one query each for the outlets, the items, the active imports of the date, and the GOOD balances (no `await` in a loop over rows). The cancel reads the lines once and posts them in one ledger call. The list, the detail, and the lines run in one read-only snapshot (`beginItemStockRead`). `take` has a schema maximum.

## Input and file limits (AB43, S06, S22)

Section result: pass.

- The route refuses a body above 5 MiB + 64 KiB (`uploadLimit`) before it reads it, with 413. The handler then runs `GetUploadedFile` (MIME check and the `.xlsx` and `.xls` signature refusal) and the service checks `buffer.length > 5 MiB` before `readRows` parses. A file of only blanks and BOM answers 400 `IMPORT_FILE_EMPTY` without a copy.
- `ParseCSV` takes `maxRecords: 1 + 10,000`; a larger file stops the parse and answers 413 (S22). The cap counts data rows only and runs before any row check. `DecodeCsv` never throws.
- The sales date is a document date; a date after today (Asia/Jakarta) answers 400 `STOCK_DATE_INVALID`.
- The worker posts the whole file in one transaction with a timeout: the 10,000-row test stays under half of it (`outlet-sales.size.test.ts`, L380).
- Rate limits are set per route (table above). The limiters skip `NODE_ENV=test` (L190), so the 429 cases (AC175) are QA black-box cases, not unit tests.
- Test: `outlet-sales.routes.test.ts`, `AB43: 413 for a file of 5 MiB plus 1 byte, and for a body over the limit of the route, before it is parsed`.

## CSV and formula escaping (AB42)

Section result: pass.

The only CSV output is the template: the header `OUTLET,SKU,QTY`, written through `escapeCell` (ADR 0024), no data row. The failed rows and the preview rows go out as JSON (`failed_rows`, `rows`), not CSV, and the log lines hold the import id, the date, the document number, and counts, never a cell. A cell that starts with `=`, `+`, `-`, or `@` is shown as text and never run by the server (`AB42:` test). A leading `-` in QTY goes through `parseItemStockSalesImportQty` (a number, a customer return), not through a cell writer. A shown cell is cut to 100 characters (`shown`). If a later task adds an error CSV, it must use the ADR 0024 serializer (S7g adds none).

## Fraud and integrity (S10 to S19, D12 to D14)

Section result: pass, with F1.

- Server fields: the actor, the status, the version, the document number, the posting time, and the slug come from the server. The preview stores the outlet and item ids it resolved; the worker repeats every check under the locks (BR91).
- AB39 double posting: one job per import id (`jobId`, the same pattern as BR44); six parallel executes queue one job (`s7g.races.test.ts`); the status `SET NX` makes a repeat answer its state; the partial unique index of outlet and sales date (BR92) decides two imports of one outlet and date, with and without the item lock held; three runs of the processor for one import post once and all end DONE (F1).
- AB40 fake customer returns: a negative QTY posts RETURN IN for the absolute value; RETURN is never Tersedia (BR66) and the Warehouse counts the receipt (BR78); the import, its user, and the posting time are in the history list and the activity log (BR96). Test: `AB40, AC167` in `outlet-sales.worker.test.ts`; the Warehouse count is a QA case.
- AB41 cancel to inflate stock: required reason (1 to 500 after trim), once only (409 after), version guard, activity log row on the first success, status `CANCELLED` in the list (`outlet-sales.list.test.ts`, "a cancelled import lists as CANCELLED").
- Locks follow the documented order: outlets `FOR SHARE`, then items, then balances. `lockItemStockOutlets` and `lockItemStockItems` are the only lock calls; the execute-versus-write and the soft-delete races are tested under held locks (L381).
- The status of a failed or finished import is a fixed reason code (E04, never the raw error). The `failed` handler writes `IMPORT_FAILED` after the last attempt, through the guarded write, so it never replaces DONE.
- Database: the header holds the status CHECK (six cancel columns together), the partial unique index on the outlet rows (`is_active`), and the movement key; no schema or migration change is in this diff.
- Activity log (S02): preview writes one row (`Previewed ...`), execute writes one row (`Queued ...`), cancel writes one row on its first success (`Cancelled ...`, reason through `withoutControlChars`, S26), the worker writes one row after the commit. GETs write none (A04). A 401 or 403 writes none (`outlet-sales.routes.test.ts`).

## Findings

Section result: 3 findings (all low) and 5 informational notes. The text of each finding below is the original record.

### F1 low: a late second processor of one import could replace DONE (S11, J03, AB39)

Location: `queue/outlet-sales.worker.ts` (the P2002 handler, the RUNNING write, and the FAILED writes) and `recordItemStockSalesImportFailure`.

BullMQ restarts a stalled job, so two processors can run one import. Both pass the header check (no header yet), one commits, the other meets the partial unique index of the outlet and the date. The handler took any P2002 for a duplicate and wrote `FAILED SALES_IMPORT_DUPLICATE`, which replaced the DONE of the winner. The posting was single (the T11 test checks the data), but the user saw a failed import that had posted. The same window let the RUNNING write of the late processor replace DONE.

Risk: a user reads "failed" for a posted import, imports the file again, and the second import is refused as a duplicate, or the user cancels and re-uploads by hand and posts the sales twice after a cancel. No data is wrong in the database; the status is wrong.

Fix (done): see "Dispositions". Confidence [Pasti]: the T11 test reproduced it before the fix (RED), and the same test passes after.

### F2 low: a repeated execute writes an activity log row each time (fixed in `d5a8edad6`; text below is the original record)

Location: `outlet-sales.controller.ts` `executeSalesImportHandler`.

The handler calls `logActivity(c, "CREATE", "Queued item stock sales import ...")` after every successful call, also for a replay that answers the stored state (a double click, a retry, or a call after DONE). The cancel handler writes one row only on the first success (`replayed` flag). `execute` returns `{ import_id, state }` with no `replayed` flag.

Risk: the log shows many "Queued" rows for one import and a "Queued" row after DONE. This is noise, not a hole: the posting row of the worker is the audit of the effect. The risk is a harder audit read.

Proposed fix, if the orchestrator wants it: add `replayed` to the service result (a backend-only field) and log only the first call; test first: three executes give one row. The contract `ResponseEnqueueItemStockSalesImportDTO` does not change if the field stays out of the response. The rule text (BR94) says "execute writes the activity log" and does not say once per import. Confidence: the gap is [Pasti]; the need is [Menebak].

### F3 low: AB40, AB42, and AB43 had no test named after them (T11)

AB39 and AB41 had named tests; AB40, AB42, and AB43 were covered under AC167, a formula-cell test, and a 413 test. Fixed by names only (see "Dispositions"). AB40 stays partly a QA case (the Warehouse count).

### Informational notes (no action)

- I1: the read key covers all outlets (BR94, BR85): any holder reads every import, its totals, and its lines. This is the decided design, not a finding.
- I2: the worker does not read the permission of the actor again. A key that a role loses between the execute and the job (minutes) does not stop that one posting. The execute checked the key; the actor stays in the log.
- I3: a stored preview holds up to 10,000 entries in Redis for one hour (the TTL extends after an execute). Per owner one live preview stays unless its import has a status. The limiter of 10 per minute and the one-hour TTL bound the memory; the S22 note on `statement_timeout` is unchanged.
- I4: the `message` of a preview row and of a failed row shows the first 100 characters of a user cell without control character removal. It leaves as JSON and the web renders it as text. Log lines hold no cell.
- I5: the 429 limits (AC175) have no automated test because the limiters skip the test environment (L190). QA covers them black box.

## AB39 to AB43

| Case | Control found | Evidence | Result |
|---|---|---|---|
| AB39 Double posting | One job per import id; `SET NX` status; partial unique index per outlet and date (BR92); a ledger movement key; the loser of the index replays DONE | `s7g.races.test.ts` (AC171, AB39, six parallel executes, three processors) | pass; F1 fixed |
| AB40 Fake customer returns | RETURN IN for the absolute value, never Tersedia (BR66); the import, user, and log are visible (BR96); the Warehouse counts the receipt (BR78) | `outlet-sales.worker.test.ts` `AB40, AC167`; `outlet-sales.list.test.ts` | pass; the Warehouse count is a QA case |
| AB41 Cancel to inflate stock | Required reason, once only (409), version guard, reserved RETURN refuses the cancel, activity log, status `CANCELLED` | `outlet-sales.cancel.test.ts`, `s7g.races.test.ts` | pass |
| AB42 Formula injection | The only CSV output is a header through `escapeCell`; rows and errors are JSON; a formula cell is text | `outlet-sales.template.test.ts`, `AB42:` in `outlet-sales.routes.test.ts` | pass |
| AB43 Oversized file | Route `bodyLimit` before the body is read, the 5 MiB check before parsing, 10,000 data rows, rate limits | `AB43:` in `outlet-sales.routes.test.ts`, `outlet-sales.size.test.ts` | pass; 429 is a QA case |

## Coverage (owasp.md)

- Idempotency: not found: the execute (job id and `SET NX`) and the cancel (scope per actor, stored request, unique on scope and key) have replay, conflict, and parallel tests.
- Race conditions: not found: the header index, the locks in the documented order, and the guarded status write; held-lock and parallel tests exist (`s7g.races.test.ts`).
- N+1: not found: hand review of the preview, list, detail, lines, and cancel paths; one query per relation, no loop over rows.
- A01 Access control / API1 / API5 / API7: not found: key first on every route, owner-only Redis state, 404 for a foreign id; the cross-outlet read is decided (I1). API7: no outbound request in the diff. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found: `bodyLimit` on the upload and the cancel, no CORS or header change, `no-store` on reads.
- A03 Supply chain: n/a: the diff adds no dependency.
- A04 Cryptography: n/a: no secret, token, or key code in the diff.
- A05 Injection: not found: tagged-template SQL only, no `Unsafe`, no `Prisma.raw`; CSV output is the escaped template header.
- A06 Insecure design / API6: found: F1 (a status that hid a posted import), fixed. The abuse-case walk is below.
- A07 Authentication / API2: n/a: the diff changes no login, token, or session code.
- A08 Data integrity: found: F1 only (the status, not the data); the CHECKs and the version guard hold.
- A09 Logging and alerting: found: F2 (a log row per repeated execute); the cancel reason loses control characters; no secret in a log line.
- A10 Exceptional conditions: not found: `AppError` subclasses; the worker maps a known outcome to a fixed reason and rethrows a transient error for the retry; an unrecoverable code ends the job.
- API3 Object properties: not found: strict bodies, mapped response DTOs, no client-set owner or status.
- API4 Resource consumption: not found: the 5 MiB check, the row cap, the limiters, `take` maximums. The S22 gap (no `statement_timeout`) is unchanged.
- API9 Inventory: not found: no public or integration route is added.
- API10 Third-party APIs: n/a: the diff calls no third-party API.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other owner | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET /template | n/a | ok (limiter) | ok (403 read key only) | n/a | n/a | n/a | ok (header only, `escapeCell`) |
| POST /preview | ok (strict fields, server date check) | ok (limiter, one live preview) | ok (403) | n/a | ok (5 MiB, 10,000 rows) | n/a | ok (xlsx refused, formula as text) |
| GET /preview/:import_id | ok (UUID) | n/a | ok (403) | ok (404) | n/a | n/a | n/a |
| POST /execute | ok (strict body) | ok (F2 fixed: one log row per import; the job is single) | ok (403) | ok (404) | ok (A43 empty, BR89 errors) | ok (replays the state) | n/a |
| GET /status/:import_id | ok (UUID) | n/a | ok (403) | ok (404) | n/a | n/a | n/a |
| Worker processing | ok (payload parsed first) | ok (F1 fixed) | n/a | n/a | ok (A42 whole or nothing) | ok (header found replays DONE) | n/a |
| GET /, /:slug, /:slug/lines | ok | n/a | ok (403) | n/a (BR94, I1) | ok (take cap) | n/a | n/a |
| POST /:slug/cancel | ok (strict body, version) | ok (key, scope, stored request) | ok (403 for one key only) | n/a (BR94) | ok (RETURN reserved refuses) | ok (409 second cancel) | n/a |

## Commands and exit codes

- `bun run team:whoami`: exit 0 (mode team, positions SA, ARC, BE, FE, QA).
- `bun run --cwd apps/api test:serial src/test/warehouse/item-stock/s7g.races.test.ts`: exit 1 before FIX1 (1 fail, 11 pass), exit 0 after (13 pass, 0 fail). One mutation of the DONE check in the guarded write: exit 1 (the helper test failed), restored, exit 0.
- `bun run --cwd apps/api test:serial src/test/warehouse/item-stock/s7g.races.test.ts src/test/warehouse/item-stock/outlet-sales`: exit 0, 141 pass, 0 fail (after both fixes).
- `bun run --cwd apps/api test:serial src/test/lib/item-stock-ledger.test.ts src/test/warehouse/item-stock`: exit 0, 1253 pass, 0 fail.
- F2: `bun run --cwd apps/api test:serial src/test/warehouse/item-stock/outlet-sales/outlet-sales.execute.test.ts`: exit 1 before the fix (2 fail, 19 pass), then `bun run --cwd apps/api test:serial src/test/warehouse/item-stock/outlet-sales src/test/warehouse/item-stock/s7g.races.test.ts`: exit 0 after (143 pass, 0 fail). `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck`: exit 0. `git fetch origin main staging`: exit 0. `bun run check:security`: exit 0.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api typecheck`: exit 0.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`: exit 0 (conventions 0 error, 0 warn; arch 80 pass; typecheck clean).
- `bun run check:security`: the result is in the worker report and in the section below.

## Scan on the evidence commit

The scan runs after this file is committed: `git fetch origin main staging` and `bun run check:security -- --base "$(git merge-base "$(bun scripts/base-branch.ts)" HEAD)" --head HEAD`. Its output is in the worker report. This file changes no code, so the scan result after a later documentation-only commit stays the same.
