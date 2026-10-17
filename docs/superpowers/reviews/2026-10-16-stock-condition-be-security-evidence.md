# Stock condition BE track — security evidence (S06R)

Scope: apps/api stock ledger and document-file helpers, inventory RM/FG/outlet stock readers and writers, RM/FG stock import pipeline, FG reject API, stock-condition documents API, warehouse stock_role, PO destination, legacy receipt (S03–S06)
Skills: backend-security-review, rbac-permissions, backend-import-pipeline
Findings: 9 findings (0 high, 0 medium, 9 low). Seven are fixed (SEC-BE-01, 02, 03, 05, 07, 08, 09). Two are accepted risks with follow-up issues (SEC-BE-04, SEC-BE-06).
Remediation: The continuation launch (S06R Langkah 3) applied each accepted fix with its own test and commit; see "Remediation and re-review (S06R Step 3)".
Re-review: `bun run check:security -- --base 248fab61 --head HEAD` reports 0 code findings; the api gate, the S03–S06 verification paths, and the migration tests pass at the fixed HEAD.
Status: PASS

## Context

| Item | Value |
| --- | --- |
| Plan | [stock condition plan](../plans/2026-10-16-inventory-stock-condition-plan.md), TASK S06R Langkah 1 |
| Owner | BE executor claude:claude-opus-5-5, Orca task task_75709f38ca86, dispatch ctx_aced41120e46 |
| Execution mode | 1 (FULL), executor orchestrated-pipeline |
| Reviewed range | 248fab61..a38ce4fa (contract commit cdbb4d5a) |
| Commits | 75d6cd0f (S03), 89710d92 (S04), 10694f35 (S05), a38ce4fa (S06) |
| Review method | Manual checklist review of the diff with backend-security-review; automated scan `bun scripts/check-security-quality.ts --base 248fab61 --head HEAD` |

## Automated scan

Command (cwd root): `bun scripts/check-security-quality.ts --base 248fab61 --head HEAD`.
Result: exit 1, 9 findings (7 × BSEC001, 2 × BSEC005) and 1 evidence error.
This file resolves the evidence error only after the status becomes PASS.
Log: `.superpowers/pipeline/reports/logs/s06r-security-scan.log`.

## Checklist result

| Area | Result |
| --- | --- |
| §1 Authorization per route | Each new route has a permission check (reject: read + reject, reject, reverse-reject; stock-condition: stock-condition:read). Route tests prove 401 and 403 with `is_system: false`. A read-only outlet user gets 403 on reject. The scanner cannot see middleware stored in variables (SEC-BE-01). |
| §2 Database safety | All raw SQL uses tagged templates with parameters. `Prisma.raw` occurs only for constant table names in `TABLES` of `lib/stock-ledger.ts`, keyed by `MovementEntityType`. Sort keys come from `z.enum`. The advisory lock and the LIKE prefix for document numbers use server values only. |
| §3 Input validation | Every route uses `validate()`. The multipart upload parses fields with the shared schema in the controller (term-document precedent). Reject requests are strict objects; the server sets the conditions, the actor, and the status. |
| §4 Data exposure | Responses do not contain `file_key`, prices, or PO references. Unknown errors return the generic 500 envelope. Actor emails appear in `created_by` and `uploaded_by`, as the contract defines. |
| §5 File upload | The body limit (50 MiB + 1 MiB) applies before parsing. Magic bytes must agree with the declared MIME before S3. The S3 key is `stock-condition-documents/<document id>/<uuid>.<detected extension>`, not the file name. The download uses a presigned URL with an RFC 5987 file name. A failed metadata write deletes the orphan object. |
| §6 Queue and worker | Workers parse `job.data` with the payload schema. The worker validates CONDITION from the Redis cache again. Redis keys use the validated `import_id`. The scanner does not recognize the parse call (SEC-BE-02). |
| Idempotency and concurrency | Scopes include the server actor ID, so a key never replays another actor's result. Replay lookups run before version and balance checks. Unique keys resolve concurrent identical requests as replays. Ledger locks: parent entity, then balance rows in a stable order. |

## Findings

| ID | Severity | Category | File:line | Finding | Proposed fix |
| --- | --- | --- | --- | --- | --- |
| SEC-BE-01 | Low | Authorization gate (tooling) | apps/api/src/modules/application/inventory/fg/stock/reject/reject.route.ts:43-68 | The routes use `readPerm`, `rejectPerm`, and `reversePerm` variables. Authorization works (route tests prove 403), but `check:security` rule BSEC001 cannot see the middleware and fails the CI gate (7 findings). | Write `requirePerm(PERMISSIONS.inventory.<key>)` inline on each route and remove the three variables. Rerun the scanner and `reject.routes.test.ts`. |
| SEC-BE-02 | Low | Queue validation gate (tooling) | apps/api/src/modules/application/inventory/rm/stock/import/queue/rm-stock-import.worker.ts:22-24,130; apps/api/src/modules/application/inventory/fg/stock/import/queue/fg-stock-import.worker.ts:22-24,133 | The worker parses the payload with `Schema.parse(\n job.data,\n )`. BSEC005 does not match a trailing comma, so it reads the `safeParse(job.data).data?.import_id` in the `failed` handler as unvalidated use. The pattern existed before; S05 brought the files into the diff. | Write `Schema.parse(job.data)` on one line. In the `failed` handler, assign the `safeParse` result to a variable and read `result.success`/`result.data`. Rerun the scanner and the worker tests. |
| SEC-BE-03 | Low | Error handling / data integrity | apps/api/src/lib/stock-ledger.ts:117-123 | The ledger inserts a first balance row without `ON CONFLICT`. If a future writer creates the same row outside the parent lock, the raw unique violation returns a generic 500, not 409 `STOCK_POSTING_CONFLICT` (contract §12). All current writers take the parent lock. | Map a unique violation from the ledger insert (Prisma P2002 or driver code 23505) to `ConflictError("…", "STOCK_POSTING_CONFLICT")`. Add a test that inserts the row in a second connection between the lock and the insert. |
| SEC-BE-04 | Low | Availability | apps/api/src/modules/application/inventory/fg/stock/reject/reject.service.ts:85-98 | `nextDocumentNumber` takes a transaction advisory lock per prefix and month. The lock stays held while the transaction waits for stock locks, so one slow posting delays all reject documents of that month. | Allocate the number from a dedicated counter row with `INSERT … ON CONFLICT … RETURNING` (pattern of `purchase_document_sequences`) in a later S01-owned migration, or set an explicit `$transaction` timeout and record the accepted risk. |
| SEC-BE-05 | Low | Correctness / availability | apps/api/src/modules/application/inventory/fg/stock/reject/reject.service.ts:53-61 | `resolveOccurredOn` compares the date with today in Asia/Jakarta, but `assertWithinCorrectionWindow` uses the UTC month. From 00:00 to 07:00 WIB on the first day of a month, a reject or a reverse for today returns 400 ("bulan depan"). | Compute the current period for the window in Asia/Jakarta (one helper for the date limit and the window), and add a test with a fixed clock at 00:30 WIB on the first day of a month. |
| SEC-BE-06 | Low | Resource abuse | apps/api/src/modules/application/inventory/fg/stock/reject/reject.service.ts:346-393 | The limit of 30 counts active attachments only. A user with reject and reverse-reject can repeat upload and delete without limit. Each cycle keeps a 50 MiB object in S3 because the tombstone keeps the object. | Count tombstones toward a hard cap per document (for example 90), or add a rate limit on the upload route. Record the S3 retention job that removes objects of tombstoned attachments. |
| SEC-BE-07 | Low | Queue input trust | apps/api/src/modules/application/inventory/rm/stock/import/queue/rm-stock-import.worker.ts:71-92; apps/api/src/modules/application/inventory/fg/stock/import/queue/fg-stock-import.worker.ts:74-95 | The worker validates CONDITION from the Redis cache again, but it uses `qty`, `barcode`/`code`, and `location` from the cache without a second parse. A changed cache entry can write a negative or fractional quantity until the database CHECK stops it with a 500 in the worker. | Parse each cached row with `RMStockImportRowSchema` / `FGStockImportRowSchema` in the worker and skip invalid rows with a warning. |
| SEC-BE-08 | Low | Performance (non-security) | apps/api/src/modules/application/warehouse/warehouse.service.ts:58-73 | The stock_role lock check reads `rm_stocks`, `fg_stocks`, and `stock_movements` by `location_id`. No index starts with `location_id`, so each role change scans these tables. Only users with the warehouse write permission can start it. | Add indexes that start with `location_id` in a later S01-owned migration, or accept the risk for this admin action. |
| SEC-BE-09 | Low | Performance (non-security) | apps/api/src/modules/application/inventory/fg/stock/reject/reject.service.ts:278-320; apps/api/src/modules/application/inventory/stock-condition/stock-condition.service.ts:79-123 | List filters and sorts use `occurred_on`, which has no index on `stock_condition_documents` (SOP database rule). | Add `@@index([occurred_on])` (or `[entity_type, occurred_on]`) in a later S01-owned migration. |

## Out of scope and notes

- The FE track (apps/web) has its own evidence file (S08R).
- The warehouse route does not apply `validateWarehouseStockRole` with `.superRefine`, because `warehouse.route.ts` is outside the BE ownership of S05. The service and the database CHECK enforce the rule. This is not a finding.
- The scanner run and this review use the committed content at a38ce4fa. No source file changed in this launch after a38ce4fa.

## Checkpoint

Outcome of S06R Langkah 1: checkpoint. The continuation launch closes the row (below).

## Coordinator disposition (S06R Step 2)

Source: coordinator dispatch ctx_40f96201bce6 (task task_3c9eb048b970), applied through receiving-code-review.

| ID | Disposition | Required action |
| --- | --- | --- |
| SEC-BE-01 | Accepted | Write `requirePerm(PERMISSIONS.inventory.<key>)` inline on each reject route and remove the three variables. `reject.routes.test.ts` stays green (401/403 cases). |
| SEC-BE-02 | Accepted | Write a one-line `Schema.parse(job.data)` in both import workers. The `failed` handler assigns the `safeParse` result to a variable and reads `result.success`/`result.data`. |
| SEC-BE-03 | Accepted | Map a unique violation from the first-row insert in `lib/stock-ledger.ts` (Prisma P2002 or driver code 23505) to `ConflictError` with code `STOCK_POSTING_CONFLICT` (contract §12). RED first with a forced violation. |
| SEC-BE-04 | Accepted risk (low) | Reject documents are low volume. The coordinator files a follow-up issue. No code change. |
| SEC-BE-05 | Accepted | In `reject.service.ts`, compute the "not after today" limit and the correction-window period in Asia/Jakarta through one helper. Do not change `assertWithinCorrectionWindow` or `currentPeriodMonth` in the RM/FG stock services. RED first with a fixed clock at 00:30 WIB on the first day of a month. |
| SEC-BE-06 | Accepted risk (low) | The abuse needs the reject and reverse-reject permissions and costs only storage. The coordinator files a follow-up issue. No code change. |
| SEC-BE-07 | Accepted | Parse each cached row in both workers with `RMStockImportRowSchema` / `FGStockImportRowSchema` and skip invalid rows with a warning. RED first with a tampered cache row (negative qty). |
| SEC-BE-08 | Accepted | Add indexes that start with `location_id` on `rm_stocks`, `fg_stocks`, and `stock_movements` where none exists, in migration `20261016050000_stock_condition_indexes`, with matching `@@index` entries. Index only. |
| SEC-BE-09 | Accepted | Add `(occurred_on)` and `(entity_type, occurred_on)` indexes on `stock_condition_documents` in the same migration. Index only. |

The Status changes to PASS only after `bun run check:security` passes for apps/api.

## Remediation and re-review (S06R Step 3)

Owner: BE executor claude:claude-opus-5-5, task task_3c9eb048b970, dispatch ctx_40f96201bce6.

| ID | Status | Fix location | Test | Commit |
| --- | --- | --- | --- | --- |
| SEC-BE-01 | Fixed | apps/api/src/modules/application/inventory/fg/stock/reject/reject.route.ts:39-63 (inline `requirePerm` per route; variables removed) | reject.routes.test.ts 401/403 cases green; scanner BSEC001 = 0 | 87487ac1 |
| SEC-BE-02 | Fixed | rm-stock-import.worker.ts:23 and :139-142; fg-stock-import.worker.ts:23 and :142-145 | import and worker tests green; scanner BSEC005 = 0 | a4d8cc79 |
| SEC-BE-03 | Fixed | apps/api/src/lib/stock-ledger.ts:95-103 (`isUniqueViolation`) and :131-141 (`STOCK_POSTING_CONFLICT`) | stock-ledger.test.ts "first-row conflict": RED raw 23505 error, GREEN 409 | 7dc5c35a |
| SEC-BE-04 | Accepted risk (low) | No change | — | — |
| SEC-BE-05 | Fixed | apps/api/src/modules/application/inventory/fg/stock/reject/reject.service.ts:53-73 (`jakartaCalendar`, `resolveOccurredOn`) and :236 (reverse) | reject.service.test.ts fixed clock 2026-11-30T17:30Z: RED "Bulan di luar jangkauan koreksi", GREEN | b5f1d3d1 |
| SEC-BE-06 | Accepted risk (low) | No change | — | — |
| SEC-BE-07 | Fixed | rm-stock-import.worker.ts:73-99; fg-stock-import.worker.ts:76-102 | worker.test.ts tampered row (QTY -5): RED CHECK violation 23514, GREEN skipped with a warning | af6b5a58 |
| SEC-BE-08 | Fixed | apps/api/prisma/migrations/20261016050000_stock_condition_indexes/migration.sql; schema.prisma:932 (fg_stocks), :954 (rm_stocks); stock_movements already had a location_id index | stock-condition.migration.test.ts index test: RED, GREEN after migrate deploy on the test slot | 40515927 |
| SEC-BE-09 | Fixed | same migration; schema.prisma:1040-1041 | same test | 40515927 |

Re-review command (cwd root): `bun run check:security -- --base 248fab61 --head HEAD`.
Before the status update: 0 code findings and 1 evidence error (status). After the status update: PASS.
