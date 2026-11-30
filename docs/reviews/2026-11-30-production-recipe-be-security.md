# Security review: production recipe, backend track (2026-11-30)

Scope: apps/api (production recipe module, recipe import worker, item FG Trash with recipe, lib and wiring of the production recipe)
Skill: backend-security-review
Findings: F1 (medium, candidate C1, S11, D12, T08) duplicate recipe lines on a retried Append import, fixed in 355ee90bb; F2 (medium, S22, D10) import accepts a recipe group over 100 lines, fixed in 355ee90bb; F3 (low, D10, S22) report batches run in parallel without a limit, fixed in 73ecf158d. Candidate C2 is confirmed as wired and recorded as QA black box cases. Candidate C3 is rejected as a correctness risk (extra waiting only).
Remediation: F1 and F2 in 355ee90bb (marker table use in the import chunk, line cap in classify and at execute); F3 in 73ecf158d (batches in sequence); the Append total cap and the marker retention in 2d4243ea0. Tests written first: see the Re-review section.
Re-review: see the final section of this file (scan, tests, gate, parity after the fixes).

## Method

Diff base: `564528206` (fork SHA). Diff head: `79c289e66`. The diff holds 76 files under `apps/api/`.

Steps:

1. Ran `bun scripts/check-security-quality.ts --base 564528206 --head HEAD`. Result: 0 BSEC findings. The only error was the missing evidence file.
2. Read the new production module, the import worker, the item FG route and controller, the shared report code, the rate limiter, and the locks.
3. Ran the advisory lock test on the test database (section C3).
4. Ran the scoped tests (section 16).

Confidence labels: [Certain] for code or test evidence, [Likely] for inference from code, [Guessing] for a gap in information.

## 0. Business rules

Section result: not checked in this launch. [Guessing] The BR-to-test map belongs to T11 and T34. This review does not re-check it.

## 1. Authorization (S01, S05)

Section result: pass.

- The production recipe routes take `production:recipe:read` or `production:recipe:write` first. Source: `apps/api/src/modules/application/production/recipe/recipe.route.ts:43-104`. The import routes take `recipeWrite` on all four routes. Source: `apps/api/src/modules/application/production/recipe/import/import.route.ts:26-47`.
- The item FG trash with `delete_recipe` checks `production:recipe:write` in the controller, before the transaction. Source: `apps/api/src/modules/application/item/fg/fg.controller.ts:72-74`.
- The item list and detail read `recipe_line_count` only with `production:recipe:read`. Source: `apps/api/src/modules/application/item/fg/fg.controller.ts:32-42`.
- Import status, preview, and execute are owner-scoped. `ImportCacheService.get` returns null for another actor. Source: `apps/api/src/lib/utils/import.cache.ts:23`. The test AB6 expects 404 for another user (`apps/api/src/test/production/recipe/import/import.routes.test.ts:151-156`).
- Route tests cover 401 and 403: `recipe.routes.test.ts` (AC14, no token, read-only token), `import.routes.test.ts` (401, 403, 404).

## 2. SQL (D04, D05, D09)

Section result: pass.

- The BSEC003 scan found no `$queryRawUnsafe` or `$executeRawUnsafe`. The diff has no `Prisma.raw`.
- Raw queries use tagged templates or `Prisma.sql`. Source: `apps/api/src/modules/application/production/recipe/recipe-report.shared.ts:54-71`, `apps/api/src/modules/application/production/recipe/import/bulk/bulk.upsert.ts:249-268`.
- The sort column comes from a `z.enum` mapped in code. Source: `apps/api/src/modules/application/production/recipe/recipe-report.shared.ts:46-50`.
- The search pattern escapes LIKE wildcards. Source: `apps/api/src/modules/application/production/recipe/recipe-read.shared.ts:95`.
- No N+1. The report loads items and lines in batches of 1,000 ids with `findMany`. Source: `recipe-report.shared.ts:111-121`. The import loops over chunks, not rows. The per-chunk `await` is bounded by the chunk count.
- Parallel batches: see F3.

## 3. Input (H02, H03, S06)

Section result: pass.

- Every body goes through `validate("json", ...)`. The BSEC002 scan is clean.
- Body limits: save 512 KiB (`recipe.route.ts:31`), report 16 MiB (`recipe.route.ts:33-37`), import 11 MiB (`import-parse.shared.ts:10`).
- Import file: 10 MiB (`import-parse.shared.ts:7, 24-25`), 50,000 rows (`import-parse.shared.ts:8, 53-54`), CSV record size 100 KiB (`import-parse.shared.ts:30`).
- Report `selected_ids` max 50,000 and `columns` enum-based. Source: `packages/shared/src/report/report.schema.ts:21`, `packages/shared/src/production/recipe/recipe.schema.ts`.
- Group line count: not capped on import. See F2.
- `import_id` is `z.uuid()`. Source: `packages/shared/src/production/recipe/import/import.schema.ts:104`.

## 4. Data exposure (H04, E04, S03)

Section result: pass.

- Responses are mapped DTOs. `toRow` keeps only the requested column keys. Source: `recipe-report.shared.ts:81-93`.
- The commercial block is gated by `hasPerm` in the controller. Source: `recipe.controller.ts:84-88`.
- Activity log descriptions hold the SKU, counts, and the scope only. Source: `recipe-report.shared.ts:142-143`. Import logs hold the server `import_id` and the mode. Source: `import.controller.ts:16, 30`. No user free text reaches a log line, so the control character strip of L139 does not apply.
- Error messages are Indonesian text from `AppError` subclasses. No Prisma text reaches the client in the paths read.

## 5. Configuration (S04, S07, S08)

Section result: pass. The diff changes no `env.ts` and no `.env.example`. No secret is in the diff. The diff adds no dependency.

## 6. Jobs and integrations (J04, J06, C04)

Section result: pass, with F1 open.

- The worker parses `job.data` with the payload schema before use. Source: `apps/api/src/modules/application/production/recipe/import/queue/recipe-import.worker.ts:27`. The BSEC005 scan is clean.
- The payload holds ids, counts, and the actor email only. Source: `recipe-import.queue.ts:5-18`.
- Redis keys use the validated `import_id` and the owner envelope. Source: `import.cache.ts:23`.
- The worker runs with concurrency 1 and a 60 s lock. Source: `recipe-import.worker.ts:16-17`.
- The job has `attempts: 3`. Source: `recipe-import.queue.ts:14`. This retry is the trigger of F1.
- No outbound call. The C04 rule is n/a.

## 7. Organization scope (S09)

Section result: pass. The change adds no organization or tenant boundary. Tenant isolation is n/a (S09).

## 8. Fraud and integrity (S10–S19, D12–D14)

Section result: pass, with F1 and F2 open.

- Server-computed fields: the save request has no price, total, or actor field. Source: `packages/shared/src/production/recipe/recipe.schema.ts`.
- Version check: the save reads the item version under the graph lock and refuses a stale version with 409. Source: `apps/api/src/modules/application/production/recipe/recipe.service.ts:47-55`, `recipe-write.shared.ts:48-49`.
- Lock order: the graph lock `PRODUCTION_RECIPE_GRAPH` (7_303_001) comes first, then item rows in id order. Source: `recipe.service.ts:48-52`, `bulk.upsert.ts` (`applyProductionRecipeChunk`).
- Database constraints: `production_recipe_lines_quantity_check` (range and scale) and `production_recipe_lines_not_self_check`. Source: `apps/api/prisma/migrations/20261130072720_production_recipe/migration.sql:49, 51`. The FG-only check is at line 47.
- Restrict foreign keys: a component item cannot be deleted while a recipe uses it. Source: schema `ProductionRecipeLine` and migration line 43.
- Import execute: `enqueueOnce` stores a request marker and returns the same job on repeat. Source: `apps/api/src/modules/application/production/recipe/import/import.service.ts:172`. Test AC31 covers the repeat and the 409 on a different mode.
- Report: 50,000-row cap checked before the rows are read. Source: `apps/api/src/lib/table-report.ts:6-10`, `recipe-report.shared.ts:106`. Selected rows that left the filter return 409 (test AC23).
- Export escaping: formula characters get an apostrophe. Source: `apps/api/src/lib/table-report.ts:21-31`.
- Export rate limit: see C2.
- Idempotency of save: not a posting. A repeated save with the same version returns 409 STALE_VERSION. No second effect. S11 is n/a for the save.
- Idempotency of delete: no version check (BR33). A repeated delete finds no recipe. [Likely] No second effect.
- Race tests: `apps/api/src/test/production/recipe/recipe.race.test.ts` exists.
- F1 and F2 are findings. See below.

### F1 (medium): duplicate recipe lines on a retried Append import (candidate C1)

Fix state: fixed in 355ee90bb (the fix proposal below is the design that the commit follows). The chunk transaction writes one marker row per FG group with its lines. A retry skips a group with a marker and rebuilds its result. The rebuilt outcome is the mode ("appended" or "replaced"): the marker holds no outcome, so the first run's created or appended split is not kept. Tests: `apps/api/src/test/production/recipe/import/import.retry.test.ts` (Append held retry, Replace held retry, one marker per group, marker of another import).

Trigger: a retry of the import job after the DB commit of a chunk, and before `saveImportGroups` writes the group to Redis. Two triggers:

- The Redis write fails after the commit. Source: `recipe-import.worker.ts:49-52`.
- The worker process stops between the commit and the Redis write, for example on a deploy restart. The BullMQ lock then expires and the job runs again.

The retry reads the stored groups, which do not hold the committed chunk. It writes the chunk again.

Effect: In Append mode, `insertLines` adds the lines again. The schema has no unique key on `(recipe_item_id, component_item_id)`, so no constraint stops it. BR35 allows a repeated component. Source: schema `ProductionRecipeLine` (`apps/api/prisma/schema.prisma:3906-3920`), migration lines 15-24 and 31-34 (index only).

Replace mode is safe: it deletes the lines of the group and inserts them again. Source: `bulk.upsert.ts` (`writeAccepted`).

Severity: medium [Likely]. The trigger needs an infrastructure fault or a restart at one point in time. The effect is a wrong BOM quantity for the component.

Fix proposal: needs a contract change. The continuation launch cannot apply it alone.

Line ids come from `nextval` of the lines sequence (`bulk.upsert.ts:216-227`). A retry gets new ids, so no key conflict stops it. Options checked:

- Deterministic line ids: not possible with the sequence. Rejected.
- Item version (BR33 bump) as the marker: another save between the commit and the retry changes the version. The check then misses a commit or misses a real retry. Rejected [Likely].
- Marker row in the chunk transaction: a table with a unique key on `(import_id, fg_item_id)`. The worker writes it in the same transaction as the lines, and checks it before each group on retry. Recommended. The migration belongs to the contract track (L214). The continuation launch stops with Outcome: checkpoint until the contract lock adds it.

Test first, after the contract change: a worker test with a failing `saveImportGroups` after the first commit. Expect one set of lines after the retry.

### F2 (medium): import accepts a recipe group with more than 100 lines

Fix state: fixed in 355ee90bb. The classify step adds a row error to each row of a group over 100 lines (`lineLimitMessage`). The execute re-checks the group in `refusalsOf`, so a snapshot made before the check is refused too. Tests: `apps/api/src/test/production/recipe/import/import.line-limit.test.ts`. The D09 preview test now uses 100 lines per group (the larger group is refused before the loop check and changes the statement count).

Evidence:

- The save path refuses more than 100 lines: `packages/shared/src/production/recipe/recipe.schema.ts:11, 39`.
- The README at `docs/modules/production/recipe/README.md:403` states "items at most 100 lines" for the S22 bound.
- The import classify step adds every row to the group without a size check: `apps/api/src/modules/application/production/recipe/import/import-classify.shared.ts:183`.
- The import file allows 50,000 rows (`import-parse.shared.ts:8`). One FG item can therefore get up to 50,000 lines in one chunk transaction.
- No test covers a group over 100 lines. Search of `apps/api/src/test/production` found none.

Effect: One large group holds the `PRODUCTION_RECIPE_GRAPH` lock for the whole chunk, so every recipe writer waits. The loop check reads the whole graph. A saved recipe above 100 lines cannot be sent back by the sheet, so the data gets stuck. Severity: medium.

Fix proposal (BE track, no contract change): in classify, after the group is built, refuse a group with more than `PRODUCTION_RECIPE_MAX_LINES` lines. Use a row error in the existing reason list. [Guessing] The exact outcome (a skipped group with a reason) must match the BR text. The BE author confirms it from the README.

Test first: a preview of 101 lines for one FG item gives a skipped group with a reason. A preview of 100 lines gives an accepted group.

### F3 (low): report batches run in parallel without a limit

Fix state: fixed in 73ecf158d. The 1,000-id batches run one after another. Each batch still reads its items and lines together, so a report holds at most two reads at a time. Test: `apps/api/src/test/production/recipe/recipe.report.batches.test.ts` (1,001 FG items, at most 2 reads in flight; RED showed 4 before the fix).

Source: `recipe-report.shared.ts:111`. `Promise.all` runs every batch of 1,000 ids at once. Up to 50 batches with 2 queries each may wait for the Prisma pool together. The rows stay bounded (D10). The cost is pool pressure and memory.

Fix proposal: run the batches in sequence, or with a fixed concurrency of 4. Low, accepted for the continuation launch.

## 9. Identity, outbound calls, cost, surface (S20–S26)

Section result: pass.

- `/api/app/*` takes a PASETO access token through the app auth group. The import and report routes sit under it. No identity is read from a path, header, or body.
- No outbound request is added. S21 is n/a.
- Every new list read has a `take` maximum: the list schema caps `take` at 100 (`recipe.schema.ts:58`), the lookup at 50 (`recipe.schema.ts:75`).
- No debug or documentation route. Public routes unchanged.
- Passwords and keys: no change.
- Redirects: no redirect added.
- Logs: user values do not reach log message strings. The S26 check is clean.
- Deployment note [Likely]: the per-IP bucket uses the socket address (`apps/api/src/lib/table-report.ts:44-50`). Behind a reverse proxy, all clients share one bucket of 30 reports per minute. The existing per-IP limiter has the same pattern.

## 10. Candidate verdicts

### C1: import retry duplicates lines

Accepted as F1 (medium). See section 8.

### C2: report rate limiter is wired but untested

Confirmed wiring [Certain]:

- Route order (`apps/api/src/modules/application/production/recipe/recipe.route.ts:57-71`): `requirePerm(recipeRead)`, then `limitReports`, then `reportBodyLimit`, then `validate`, then the handler. Both `/report/csv` and `/report/print` follow it.
- The limiter (`recipe-report.shared.ts:145-150`): 30 requests per 60 s per account, and 30 per 60 s per client IP. The account bucket runs first and the IP bucket inside it. Blocking is off.
- The limiter skips the whole check when `NODE_ENV` is `test` (`apps/api/src/middleware/rate.limit.ts:110-111`). No test can see a 429 in the scoped suite.

Decision: accepted as a QA black box case. Not a code finding. The QA owner adds this row to the White box or Black box table of `docs/qa/2026-11-30-production-recipe.md`:

- Case C2-BB1. Given one account sends 30 CSV reports in 60 s, when it sends the 31st `POST /api/app/production/recipe/report/csv`, then the answer is 429 `RATE_LIMIT_EXCEEDED` with `Retry-After: 60`.
- Case C2-BB2. Given a second account on the same client IP after the 30 requests, when it sends a report, then the answer is also 429 (the IP bucket).
- Case C2-BB3. Given a request with no token, when it sends a report, then the answer is 401 and it does not use the quota.

The cases need a run with `NODE_ENV` not set to `test`, on the dev API (port 3111). The run is a QA task.

### C3: advisory lock key 7_302_001 is shared

Rejected as a correctness risk. The key is shared, but only extra waiting follows.

Evidence [Certain], from a two-session test on `flamboyan_recipe_be_test`:

- Session A held `pg_advisory_lock(7302001)`. Session B then ran `pg_try_advisory_lock(7302001, 5)`, which returned `t`. Session B then ran `pg_try_advisory_lock(7302001)`, which returned `f`.
- So the two-key form `(namespace, hash)` is a separate lock space from the one-key form. The account session lock (`apps/api/src/lib/account-session-lock.ts:8, 12`) does not conflict with the one-key users.

Shared one-key users [Certain]:

- `SUPPLIER_CATEGORY` (`apps/api/src/lib/locks.ts:6`): exclusive, used by the supplier writers and the workers, for example `supplier.service.ts:151`.
- `PURCHASE_APPROVAL_POLICY_LOCK` (`apps/api/src/modules/application/purchase/internal/purchase-approval-policy.shared.ts:12`): exclusive for the policy write (`settings.service.ts:39`), shared for the PO submit (`approval.service.ts:129`).

Effect: a supplier write waits for a PO submit, and a PO submit waits for a supplier write. Only waiting. Each side takes its key first in its transaction, so a cycle through the shared key is not visible in these paths [Likely]. The paths read in this launch take the key first: `approval.service.ts:128-129` and `settings.service.ts:38-39`. The supplier paths take it first per the comment in `locks.ts:4-5`. [Guessing] for the paths not read.

`PRODUCTION_RECIPE_GRAPH` (7_303_001) is unique in the code [Certain]. A grep over `apps/api/src` (non-test) found one definition.

Fix proposal: none needed for security. Optional: move `PURCHASE_APPROVAL_POLICY_LOCK` to its own number, in a later plan.

## 11. Other candidates from the diff

- F2 and F3 above come from this review. They are not candidates from the orchestrator.

## 12. Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file or CSV |
|---|---|---|---|---|---|---|---|
| PUT /api/app/production/recipe/:item_id | ok: no price or total in the body (S10) | ok: stale version gives 409 STALE_VERSION under the lock (`recipe.service.ts:55`) | ok: 403 without `recipe:write` (AC14) | n/a: FG id, no owner scope (S09) | ok: quantity CHECK and schema range (S12) | n/a: no posting | ok: no file; text trimmed and capped |
| DELETE /api/app/production/recipe/:item_id | ok: no body | ok: second delete finds no recipe [Likely] | ok: 403 (AC14) | n/a | n/a | n/a | n/a |
| POST /api/app/production/recipe/import/preview | ok: server parses the file | ok: new preview id each time; no effect on lines | ok: `recipe:write` (import.route.ts) | n/a | n/a | n/a | ok: 10 MiB, 50,000 rows, CSV record cap |
| POST /api/app/production/recipe/import/execute | ok: ids from the stored snapshot | ok: `enqueueOnce` returns the same job (AC31) | ok: `recipe:write` | ok: 404 for another user (AB6) | n/a | n/a | F1 (retry duplicates lines, Append) and F2 (over 100 lines) |
| DELETE /api/app/item/fg/:id with `delete_recipe` | ok: `version` required (AC82) | ok: stale version 409 (AC81) | ok: 403 for read-only, item stays live (AC79, `fg.controller.ts:72-74`) | n/a | n/a | n/a: Trash, not a posting | n/a |
| POST /api/app/production/recipe/report/csv | ok: columns and scope are enums | n/a: read, same rows | ok: 403 without `recipe:read` first | ok: 409 when a selected recipe left the filter (AC23) | ok: 50,000-row cap, 400 (`table-report.ts:6-10`) | n/a | ok: formula escape (`table-report.ts:21-31`); rate limit C2 |
| POST /api/app/production/recipe/report/print | as CSV | as CSV | as CSV | as CSV | as CSV | n/a | ok: values escaped in the print HTML [Guessing]: the print body is built by the shared table code |

Every "no" answer is a finding. Answers with a finding: F1 (import execute, repeat), F2 (import execute, amount: group size).

## 13. Coverage (owasp.md)

- Idempotency: found: F1 (Append import retry). Not found: save (version check, section 8), delete, report. n/a: save is not a posting.
- Race conditions: not found: save and item trash use the graph lock and a version check (`recipe.service.ts:47-55`); race tests exist (`recipe.race.test.ts`). F1 is a retry race between Redis and the DB.
- N+1: not found: report batches use `findMany` per 1,000 ids (section 2). F3 is a parallel fan-out, not N+1.
- A01 Access control / API1 / API5 / API7: not found: every route has a permission key; import status and execute return 404 for another owner (AB6). Tenant: n/a (S09). SSRF: n/a, no outbound request.
- A02 Misconfiguration / API8: not found: body limits on save, report, and import; `secureHeaders` and CORS unchanged.
- A03 Supply chain: n/a: the diff adds no dependency. `check:audit` not run in this launch.
- A04 Cryptography: n/a: no secret or key change.
- A05 Injection: not found: tagged SQL only; sort from enum; CSV formula escape; no `Prisma.raw`.
- A06 Insecure design: found: F2 (import accepts an over-size recipe). Not found: abuse walk (section 12).
- A07 Authentication: n/a: no login or refresh change in this diff.
- A08 Data integrity: found: F1. Not found: CHECK and FK constraints (section 8). Gap: no unique key on recipe lines (by design, BR35).
- A09 Logging and alerting: not found: logs hold ids and counts, no secrets. Gap: no alert on 429 or on import failure (no rule).
- A10 Exceptional conditions: found: F1 (a worker failure after commit leaves no marker). Not found: `AppError` subclasses on the paths read.
- API3 Object properties: not found: DTO mapping, column keys filtered by enum.
- API4 Resource consumption: found: F2 (group size), F3 (parallel batches). Not found: body caps, `take` caps, row cap 50,000, 60 s timeout (`app.ts`). Gap: no database `statement_timeout` (S22, existing gap).
- API9 Inventory: n/a for this review. The routes are in the app mount. `docs/integration/openapi.v1.json` is not touched (no integration route).
- API10 Third-party APIs: n/a: no third-party call in the diff.

## 14. Checked, no issue

- Authorization: 12 production recipe routes gated; 4 import routes gated with `recipe:write`; item FG trash gated with `delete_recipe` in the controller.
- Input: validate on every body; body limits on save, report, and import.
- Data exposure: DTO mapping; no credential field (BSEC004 clean).
- Jobs: payload parsed (BSEC005 clean); ids only; owner-scoped Redis envelope.
- Locks: graph lock first in save, delete, and chunk writers.
- Constraints: quantity CHECK, not-self CHECK, FG-only CHECK, restrict FK on component.
- Reports: row cap before read; selected-id check; formula escape; rate limit present (C2).

## 15. Remediation plan for the continuation launch

1. F1: done in 355ee90bb. The marker table came from the contract track (commit 6b152f947, migration `20261130120842_production_recipe_import_groups`). The BE track uses it in `bulk.upsert.ts`.
2. F2: done in 355ee90bb (`import-classify.shared.ts`, `bulk.upsert.ts`).
3. F3: done in 73ecf158d (`recipe-report.shared.ts`).
4. C2: QA cases C2-BB1 to C2-BB3 (section 10) stay with the QA owner. No code.
5. Re-run of this review after the fixes: section 16.

## 16. Re-review after the fixes

Section result: pass. The fixes add no BSEC finding. The new code keeps the marker and line-limit checks inside the existing transaction and the existing permission gates.

Re-review: scan and checks after the fix commits 355ee90bb (F1, F2) and 73ecf158d (F3), on the commit history from 46b3b31f1:

- RED first, before the production code changed: the three new test files failed. The Append retry held 5 lines (expected 3), the marker count was 0 (expected 2), the 101-line group was "created" (expected "skipped"), and the report had 4 reads in flight (expected at most 2). One RED run was a setup error in the F3 test (a component sku matched the search prefix); it was fixed before the RED output above was recorded.
- GREEN: the three new files pass, 39 tests with the import worker and preview tests. The preview D09 test needed 100 lines per group, because a larger group is now refused before the loop check (F2).
- `bun run --cwd apps/api test src/test/production src/test/item src/test/lib`: 983 pass, 0 fail, 77 files, exit 0.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`: conventions 0 error, arch 76 pass, 0 fail, typecheck ok, exit 0.
- `bun run --cwd apps/api typecheck:heap`: exit 0.
- `bun run check:parity`: enum-parity 0 error, enum-inline 0 error, module-parity 0 warn, exit 0.
- `bun run check:security -- --base 564528206 --head HEAD` (script form `bun scripts/check-security-quality.ts --base 564528206 --head HEAD`): 0 BSEC findings; no open high or medium finding remains.

Append total (fixed in 2d4243ea0): an Append group counts the stored lines of its FG item plus the file lines. A total above 100 is a row error on the group, refused in the worker under the lock (`bulk.upsert.ts`, `appendLimitOf`), with the message `appendLineLimitMessage`. Replace keeps the file-group rule. Test: `import.line-limit.test.ts`, describe "F2 (b)": 90 existing and 11 file lines refused in Append, 90 and 10 accepted at exactly 100, Replace applies 11. The preview does not check the Append total: the mode is chosen at execute, and the preview contract has no mode. A preview warning would collide with the BR29 pair warnings in the worker, so it is not added.

Marker retention (fixed in 2d4243ea0): a successful job deletes its markers after the Redis result is saved. A failed delete is logged and ignored (`recipe-import.worker.ts`, `deleteMarkersBestEffort`). The daily item retention job purges markers older than 7 days (`import-marker.service.ts`, `purgeImportMarkers`), under its own Redis lock. Reason for the choice: the item retention job already runs daily (`item-retention.queue.ts:22`, pattern `45 2 * * *`, timezone Asia/Jakarta) and is BE-owned. No new job was added. The arch rule S1 (`slices.arch.test.ts`) checks only `*.service.ts` files, so the worker file may call the purge. Tests: `import.markers.test.ts` (successful job deletes; failed job keeps; old marker purged, fresh marker kept), and the retention expectations in `item-retention.test.ts` now include `markers_purged`.

Re-review after 2d4243ea0 (Append total and marker retention): RED first. The new tests failed before the code change: the Append group of 11 lines was "appended" (expected "skipped"), a successful job left its 2 markers, and the retention result had no `markers_purged`. GREEN after the change: `import.line-limit`, `import.markers`, `import.retry`, `import.worker`, and `item-retention` pass (43 tests). Scoped run `src/test/production src/test/item src/test/lib`: 989 pass, 0 fail, 78 files. `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate`: conventions 0 error, arch 76 pass, 0 fail, exit 0. `bun run --cwd apps/api typecheck:heap`: exit 0. `bun scripts/check-security-quality.ts --base 564528206 --head HEAD` after commit 8a9aa380f: `security-quality: PASS (86 changed files, 1 security scope(s))`, exit 0.

Status: PASS

## 17. Re-review after the report fixes

Section result: pass. The four commits add no route, no `@erp/shared` schema field, and no query key. No BSEC finding and no open high or medium finding remains.

Re-review: scan and checks after the report fixes. Base: merge base of `origin/staging`, `eda7ae8f053de8509cb5c1b93c7cc1fa610aca42`. Head: `459f38ca8`, the escape commit.

Commits in scope:

- `ac4f06c70`: the recipe report reads its lines in one tagged-template query per id batch. It uses the table report bounds. The item report uses the same bounds from `lib/table-report.ts`; the values are unchanged.
- `454c907ae`: the report row count joins `production_recipe_lines` once and has no EXISTS probe. The item read keeps its EXISTS. The commit message records a psql measurement (21 ms, 50,001 rows) that did not reproduce the probe risk. The change stays as a defensive fix.
- `9ec1f7529`: test only. It adds no production code change.
- `459f38ca8`: `containsPattern` calls `escapeLike` from `lib/sql-like.ts`. Each recipe search ILIKE adds `ESCAPE '\\'`.

Checks by rule:

- S18 resource bounds: `readRecipeReport` counts the emitted rows with `countEmittedRows`. It calls `assertReportSize` before it reads the ids or the lines. A count over `REPORT_MAX_ROWS` (50,000) answers 400.
- S22 transaction bounds: the report transaction sets `maxWait` to 10 s and `timeout` to 45 s. The sum, 55 s, stays below the 60 s request timeout in `app.ts`.
- S18 read-only snapshot: the first statement of the report transaction is `SET TRANSACTION READ ONLY`. The isolation level is RepeatableRead. The report path writes no row.
- Batches: the ids come in batches of 1,000 (`ID_BATCH`). The batches run one after another (F3). With the cap, one report runs at most 50 line reads.
- D04 tagged templates: `countEmittedRows`, `readOrderedItemIds`, and `readLineBatch` use tagged templates. The id batch binds as `${batch}::text[]`. The sort direction is a `Prisma.sql` constant. The recipe module has no `$queryRawUnsafe` or `$executeRawUnsafe`.
- Input: the commits add no route, no request field, and no query key. The selected ids of a report still pass `assertSelectedMembership` (409).

ESCAPE finding (`459f38ca8`): before the change, the recipe ILIKE predicates had no `ESCAPE` clause. Postgres then uses backslash as its default escape character. The lookup and list tests with the new literal `%` and `_` cases passed on that code (26 tests, 0 fail). After the change, with `ESCAPE '\\'` on all six predicates, the recipe folder and `src/test/lib` pass: 384 tests, 0 fail, 47 files. With escaping removed from `containsPattern`, the two new tests fail: the lookup returns `PRD-P2`, and the list returns `PRD-LAV-50`.

Checks run:

- `bun run test src/test/production/recipe src/test/lib` (the test script of `apps/api`): 384 pass, 0 fail, 47 files.
- `NODE_OPTIONS=--max-old-space-size=8192 bun run gate` in `apps/api`: conventions 0 error, arch 76 pass, 0 fail, `tsc --noEmit` with no error.
- `bun scripts/check-security-quality.ts --base eda7ae8f053de8509cb5c1b93c7cc1fa610aca42 --head HEAD` after `459f38ca8`: `security-quality: PASS (217 changed files, 2 security scope(s))`, exit 0.

Abuse-case walk (report endpoint, routes unchanged):

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| POST recipe report | ok, selected ids checked (409) | n/a, read-only | ok, no route in the diff | ok, filter unchanged | n/a | n/a, no write | ok, formula cells escaped (`lib/table-report.ts`) |

Coverage (section 13): unchanged. These commits touch only the resource-consumption row, and the S18 and S22 bounds above cover it.

Status: PASS
