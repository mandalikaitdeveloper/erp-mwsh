# Security review: item stock opening import "Saldo Awal", BE track (T14)

Skill: backend-security-review
Scope: apps/api (warehouse/item-stock/import with queue/, item-stock.route.ts, lib/csv.ts, config/queue.ts, worker.ts; diff `e29d616db..875a6d38e`, 30 files, `packages/shared` unchanged)
Findings: F1 medium (a CSV of 5 MiB is parsed to the end before the row cap: about 440 MB and 0.5 s of event loop per request, S22, API4); F2 low (no cap on stored previews per account, Redis memory, S22); I1 to I7 info (I4 fixed on request); I8 info (found while fixing F1: a data row behind many blank lines made the response schema fail; resolved by the contract fix `02b720dc8` and BE commit `69281858b`). No high finding.
Remediation: all fixed in commit `91f9f2493`. F1: `ParseCSV` takes `maxRecords` and stops one record above the cap. F2: one live preview per owner and item type, with a pointer key. I4: an unreadable stored preview reads as missing. I8: resolved in `69281858b` after the contract fix `02b720dc8` (the BE 413 workaround is removed). I1, I2, I3, I5, I6, I7: no action (info). See "Remediation".
Re-review: after the CODE review be r1 fix on `9b5b93d79` (the `failed` handler counts `posted` from the movements of the import; three test changes): the import and csv test files (255 pass, 0 fail, 17 files), `bun run --cwd apps/api typecheck:heap` (exit 0), `check:conventions` (0 error, 0 warn), `check:arch` (80 pass), and `git fetch origin main staging` then `bun run check:security -- --base "$(git merge-base "$(bun scripts/base-branch.ts)" HEAD)" --head HEAD` → exit 0, `security-quality: PASS (49 changed files, 1 security scope(s))`. Before that, on `69281858b` (merge `ad6768038` of the contract fix): 250 pass, 16 files, PASS (48 changed files, 1 security scope(s)). Earlier on `91f9f2493`: 292 pass, `check:arch` 80 pass, check:security PASS (47 files). See "Remediation" and "Commands and exit codes".

Reviewer: BE position (team mode), session of 2026-12-02. Security launch on HEAD `875a6d38e` (code read only; evidence commit `d62638f72`). Continuation launch on `d62638f72`: fix commit `91f9f2493`. Probes ran from `/tmp/item-stock-s7d/` only.

## Findings

Section result: 0 high, 1 medium, 1 low, 7 info at the security launch (I8 was added in the continuation launch, below the table). The table keeps the text of the security launch; the section "Remediation" gives the result of each row. Confidence labels follow `AGENTS.md`.

| ID | Severity | Rule | Path:line | Scenario | Proposed fix |
|---|---|---|---|---|---|
| F1 | Medium | S22, API4, D10 | `import.service.ts:81-89` (`parseCsv`), `import.service.ts:94-123` (`readRows`), `lib/csv.ts:19-42` (`ParseCSV`) | **[Certain]** The row cap (`rows.length > ITEM_STOCK_IMPORT_MAX_ROWS`, line 121) runs after `ParseCSV` returned every record. The body limit lets a file of 5 MiB through. A file with the header `SKU,QTY` and then `,` lines holds 2,621,437 records. Each record is an array, so the parse is large. I ran `ParseCSV` on such a file (`/tmp/item-stock-s7d/bench.ts`): 463 ms with the event loop blocked, and +439 MB RSS. A file of `a,1` lines (1,310,719 records) took 324 ms and +214 MB. Blank-cell rows are not data rows (BR46), so the cap never counts them. The route budget is 10 requests per minute per account, but the limiter counts requests, not concurrency. **[Likely]** Ten parallel uploads of one account use about 4 GB in the API process. Any holder of `warehouse:item-stock:{fg,rm}:write` can then stop the API for every user. The code makes no check before the parse, and no test covers it. | Stop the parse early. In `ParseCSV` add an option `maxRecords` and pass it to csv-parse as `to` (or throw from `on_record` with a typed error). In `parseCsv` use a bound of `ITEM_STOCK_IMPORT_MAX_ROWS + 1` data records plus a fixed allowance for blank rows (for example 2 × the cap, 20,001 records in all). Above the bound, answer 413 `PayloadTooLargeError` before any row array exists. Keep the blank-row rule below the bound. Also read the header with `DetectCsvDelimiter` first (it already stops at the first line), and pass `buffer` without the extra `toString` copies at line 95. **Tests (`import.routes.test.ts`, `csv.test.ts`):** a 5 MiB file of `,` lines answers 413 and `ParseCSV` with `maxRecords` stops at the bound; 10,000 data rows with 5,000 blank lines between them still answer 200. Add the case to the AB18 row of the README (new abuse case: many blank or tiny rows inside the byte limit). |
| F2 | Low | S22, API4 | `import-preview.shared.ts:50-51`, `import.service.ts:219`, `import.route.ts:21-27` | **[Likely]** Each preview stays in Redis for 3,600 s. A preview of 10,000 rows is about 1.06 MB as JSON (probe `/tmp/item-stock-s7d/size.ts`: 10,000 `ERROR` rows with a short SKU; a 100-character SKU gives about 2 MB). One account may send 10 previews per minute, so 600 previews live in one hour: 0.6 to 1.2 GB of Redis memory from one account. Redis also holds the BullMQ queues, the locks, and the rate-limit counters. **[Guessing]** The effect depends on the `maxmemory` policy of the server, which this repo does not set. With `noeviction`, a full Redis refuses queue writes for every module. The caller needs a write key, and the TTL bounds it, so I rate it low. The same pattern exists in the other import caches; I did not review them. | Keep one live preview per account and item type: store the key of the latest preview in `item-stock-import:latest:<type>:<owner>` and `DEL` the older preview when a new one saves (skip the delete while its status is `QUEUED` or `RUNNING`). Or lower the preview budget to 3 per minute. Test: two previews of one account leave one live `preview:` key. |
| I1 | Info | S11 | `import-chunk.shared.ts:21`, `:147-153` | The idempotency scope is the fixed text `ITEM_STOCK_IMPORT`. S11 asks for scope (operation + actor). The key is the UUIDv5 of a random `import_id` and the item, and the request hash holds the `import_id`, the type, the Warehouse, and the fingerprint. The `import_id` is known only to the owner of the preview, so two actors cannot meet on one key. A foreign key row would give `IDEMPOTENCY_CONFLICT`, never a second posting. | None. Optional: add the actor email to the hashed text of `itemStockImportRowKey` if a later change makes `import_id` guessable. |
| I2 | Info | S25 | `item-stock-import.worker.ts:118-169` | The worker posts as `actor_email` and does not read the account again. A user who loses the write key or is suspended after the execute still gets the posting if the job runs. The window is the queue wait plus at most 3 attempts (5 s and 10 s backoff). The execute already checked the key. | Accept. State it in the QA white-box row. |
| I3 | Info | E04, J05 | `item-stock-import.worker.ts:127-131`, `:176-180` | When another import holds the Warehouse lock at the job start, the attempt throws a plain error. After 3 attempts (about 15 s) the status is `FAILED` with the text "Baris yang sudah diposting tetap tersimpan", although no row posted. The execute refuses a held lock with 409 first, so this is a rare race. No data is wrong: the user can preview again. | Optional: use a separate fixed `failed_reason` for a lock that never freed ("Import lain untuk gudang ini masih berjalan. Unggah file lagi.") and a longer backoff. Needs a docs change in `ui.md` → Messages. |
| I4 | Info | E05 | `import-preview.shared.ts:54-59`, `lib/utils/import.cache.ts:21` | `ImportCacheService.get` calls `JSON.parse` without a guard. `readItemStockImportStatus` catches it, but `readItemStockImportPreview` does not. A corrupt Redis value would give a 500 on preview reload and execute. A caller cannot write that value. | Optional: wrap the read in `try/catch` and return `null`, as the status read does. |
| I5 | Info | S18, FS03 | `import.service.ts:136`, `:157` | The preview and status responses return the first 100 characters of the SKU cell as typed, so `=SUM(A1)` comes back as text. The API sends JSON only, and the import has no CSV export of the rows. The web layer must show it as text. | None for BE. `frontend-security-review` of the FE track checks the render. |
| I6 | Info | S22 | `import.route.ts:28-34` | `GET /preview/:import_id` returns up to about 2 MB. The budget is 120 per minute per account, so one account can pull up to 240 MB per minute. It needs a write key and an own preview. | Accept. |
| I7 | Info | S18, A04 | `import.controller.ts:22-26` | The template is a read with no activity log row (decision A04). It holds SKUs only. It has an account budget and an IP budget (30 per minute) and a count check before the read (10,000). | None. |

| I8 | Info | E04, H03 | `import.service.ts:119-126` (`readRows`), `packages/shared/src/warehouse/item-stock/import/import.schema.ts:80,111` | **[Certain]** Found while the F1 test ran. The response contract holds `row_number` at 10,001 or less. The number is the physical line of the file, so blank lines count. A file with 9,000 data rows and 1,500 blank lines between them has a data row on line 10,500. `ResponseItemStockImportPreviewSchema.parse` then fails and the preview answered 500. The contract belongs to ARC, so BE cannot raise the bound. | **Resolved.** ARC raised the bound of `row_number` in the preview and status row schemas to `ITEM_STOCK_IMPORT_MAX_LINE_NUMBER` (= the byte limit) in `02b720dc8`. BE removed its 413 workaround in `69281858b`. The 413 now holds only for more than 10,001 records (F1) or more than 5 MiB. See "Remediation" 4. |

## Remediation

Section result: F1, F2, I4, I8 (BE part) fixed in commit `91f9f2493`. I1, I2, I3, I5, I6, I7 stay as info with no action. Test-first: the RED run came before the code change (L107). On the code of `d62638f72`: `csv.test.ts` did not load (`CsvRecordLimitError` was not exported), and 7 tests of `import.limits.test.ts` failed (the 5 MiB case, the first blank-line case, both F2 cases, both I4 cases). The blank-line case failed on a 500 from the response schema, not on the missing cap: this is I8. The other limits tests passed because the old code already did their job (10,001 rows → 413, a blank file → 400 `IMPORT_FILE_EMPTY`, the preview of another type or owner stays). GREEN: 292 pass, 0 fail.

1. **F1 (fixed).** `ParseCSV` has a new option `maxRecords` (header included, blank lines are not records). It passes `to: maxRecords + 1` to csv-parse, so the parser stops one record above the cap, and it throws `CsvRecordLimitError` when the file holds more. `parseCsv` in the service passes `1 + ITEM_STOCK_IMPORT_MAX_ROWS` and maps the error to the existing 413 `PayloadTooLargeError` ("Berkas terlalu besar. Maksimal 5 MB dan 10.000 baris."). The probe of F1 (5 MiB of `,` lines) now takes 5 ms and +9 MB RSS (was 463 ms and +439 MB). `readRows` no longer copies the file to a string to test for a blank file: `isBlankFile` reads the bytes. The other callers of `ParseCSV` pass no option and keep the old behavior (`csv.test.ts`, the item import route test, and the FG, RM, and issuance import tests stay green). Tests: `csv.test.ts` (5 cases: exact cap, one above, early stop with at most 11 visited records, blank lines are free, no option), `import.limits.test.ts` (5 MiB of `,` lines → 413 and no preview key; 10,000 data rows + 5,000 trailing blank lines → 200; 9,000 data rows + 1,000 interleaved blank lines → 200; 10,001 data rows → 413; a blank file → `IMPORT_FILE_EMPTY`).
   **Behavior change.** A row of empty cells (`,`) is a record, so it counts toward the cap of 10,001 records. Before, only data rows counted and any number of such rows was allowed. A line with no character, or with spaces only, is still not a record. The README row AB18 and `api.md` → Request rules describe "10,000 data rows"; ARC adds "a file of more than 10,001 records, header included, answers 413 too" in T24.
2. **F2 (fixed).** `saveItemStockImportPreview` stores the preview, then swaps the pointer `item-stock-import:latest:<type>:<owner email>` with one `SET ... EX 3600 GET` (the TTL of the preview) and returns the previous import id. The service removes the older preview unless a status key of that import exists (`hasItemStockImportStatus`: QUEUED, RUNNING, DONE, or FAILED). The removal is cleanup: a Redis error is logged as a warning and never fails the new preview. Tests (`import.limits.test.ts`): a second preview of one owner and type → the first import id answers 404 on reload and the key is gone, only the second key lives; the pointer holds the latest id with a TTL between 3,500 and 3,600 s; a preview whose import was executed stays with its status; the preview of another type or another owner stays. **ARC records the pointer key and the rule "one live preview per owner and item type" in `data.md` → Import state (T24).**
   **Known limit.** Two previews of one account that run at the same moment leave one live preview: the later `SET` wins and deletes the other. The user who double-clicks gets a 404 on the reload of the lost one and uploads again. No data is wrong.
   **Race with an execute.** An execute reads the preview (step 1) and creates its status (step 5). A new preview of the same account in between can remove the old preview before the status exists. The worker then ends the job with `ITEM_STOCK_IMPORT_PREVIEW_MISSING` and the status reads `FAILED` with the text "Pratinjau tidak ditemukan atau sudah kedaluwarsa." No row posts. Five existing tests created two previews of one account and type and used both; they now use a second account (`import.e2e`, `import.execute`, `import.routes`, `import.race`) or read the first preview before the second (`import.fingerprint`). The e2e case "a second preview taken before the first execute is skipped by the worker" keeps its check (BR43 skip in the worker) with two accounts.
3. **I4 (fixed).** `readItemStockImportPreview` catches the `JSON.parse` error of `ImportCacheService.get` and returns null, as the status read does. The reload and the execute answer 404 `IMPORT_NOT_FOUND`; the worker ends with `UnrecoverableError("ITEM_STOCK_IMPORT_PREVIEW_MISSING")`. The schema check (`safeParse`) was already there. Tests: both cases in `import.limits.test.ts`.
4. **I8 (resolved).** First (`91f9f2493`): BE answered 413 when the last data row was on a line above 10,001, because the contract bound was 10,001. Then ARC changed the contract in `02b720dc8` (merge `ad6768038`): `row_number` is bounded by `ITEM_STOCK_IMPORT_MAX_LINE_NUMBER`, equal to the byte limit. BE removed the guard in `69281858b`. The row number is the real physical line. Tests-first (`import.limits.test.ts`), RED on the merged code with the guard: 9,000 data rows with 1,500 blank lines between them → expected 200 and a last row number of 10,501, got 413; one data row behind 100,000 blank lines → expected 200 and row number 100,002, got 413. GREEN after the removal: 250 pass, 0 fail. The case "10,001 data rows → 413" (F1 cap) stays and passes.
5. **I1, I2, I3, I5, I6, I7 (no action).** The orchestrator accepted them as info: the risk is low and a fix would need a design change (I3 needs a new text in `ui.md`).

## Coverage (owasp.md)

- Idempotency: not found. The execute is idempotent by `import_id` (Redis `SET NX` status, BullMQ `jobId`, compare-and-delete lock). Each row stores scope + key + `request_hash` in the ledger transaction. A repeat answers 202 with the stored state; a worker retry counts earlier rows as posted. Tests: `import.execute.test.ts`, `import.worker.retry.test.ts`, `import.race.test.ts`. See I1.
- Race conditions: not found. The worker takes the Warehouse `FOR SHARE`, then the items `FOR UPDATE` in id order, then repeats the key lookup and the BR43 query under those locks. Adjust uses the same helpers and order (`stock.service.ts:416-417`), so an adjust and an import of one item cannot both pass BR43. Tests: `import.race.test.ts` (AC69, AC86, AC89, AB17).
- N+1: not found. One item query per preview, one BR43 query per preview and per chunk, one `postItemStockEntries` per chunk. No `await` in a row loop (the chunk loop awaits one transaction per 500 rows, by design).
- A01 Broken Access Control: not found. 10 of 10 routes have `requirePerm` of their type as first middleware. Tests: 401, 403 with the read key, 403 with the key of the other type (`is_system: false`), 404 for a foreign or other-type `import_id`. No SSRF path.
- A02 Security Misconfiguration: not found. `bodyLimit` on the upload (5 MiB + 64 KiB) runs before the multipart read. CORS and `secureHeaders` untouched. No debug route. See F1 for the parse cost inside the limit.
- A03 Supply Chain: n/a. No dependency changed (`bun run check:audit` not needed).
- A04 Cryptographic Failures: n/a. No secret, token, or credential in the diff (BSEC004 clean).
- A05 Injection: not found. The two raw SQL statements are tagged templates with bound arrays (`import-preview.shared.ts:43-46`, BSEC003 clean). The sort is fixed. The template escapes SKU cells with `escapeCell`. The SKU check refuses formula starts. The activity log texts hold only the type, the `import_id` (a GUID by `validate`), and the Warehouse slug read from the database.
- A06 Insecure Design: not found. The server computes the posting time, the actor, the posting group, and the keys. The request has no qty, price, date, or actor field. The abuse-case walk is below.
- A07 Authentication Failures: n/a. No login, token, or password path changed. The routes sit under `/api/app/*` (PASETO only, S20).
- A08 Software or Data Integrity Failures: not found. Posted movements have no update or delete path in this diff. The preview fingerprint is rebuilt at each attempt and bound to the request hash. Preview and execute write the activity log; the reads write none (A04). The diff leaves the ledger, the adjust module, and `apps/api/prisma` untouched (empty `git diff --stat`).
- A09 Logging and Alerting: not found. The worker logs fixed texts and error messages; the status holds a fixed `failed_reason`, never the raw error (E04). No body field with a secret.
- A10 Exceptional Conditions: found, info (I3, I4). Errors are `AppError` subclasses; the worker maps defects to `UnrecoverableError`; the lock and the status are freed on every error path by compare-and-delete (L364).
- API1 BOLA: not found. The preview and the status carry the owner email; a foreign owner and the other type read as missing (404). Tenant: n/a (S09).
- API2 Broken Authentication: n/a. See A07.
- API3 Property Level: not found. Strict request schemas (`.strict()`), mapped response DTOs, no internal field (`item_id`, owner, and the fingerprint stay in Redis).
- API4 Unrestricted Resource Consumption: found, fixed (F1 medium, F2 low; I6 stays info). Body 5 MiB, 10,001 records, template count check, `take` for the template, concurrency 1 on the queue, rate limits on every route, one live preview per owner and type. The parse stops at the record cap (5 ms and +9 MB for the file of F1, was 463 ms and +439 MB).
- API5 Function Level: not found. One key per type and action; no new key (A15); no role read from the request.
- API6 Sensitive Business Flows: not found. The template, preview, execute, and status have rate limits (30, 10 shared, 120 per minute). NODE_ENV=test skips them (L190), so no test hits them: AC75 stays a QA black-box row.
- API7 SSRF: n/a. The change makes no outbound request.
- API8 Security Misconfiguration: not found. See A02.
- API9 Inventory: not found. The routes are `/api/app/warehouse/item-stock/{fg,rm}/import/*`, none is public, none is an integration route.
- API10 Unsafe Consumption: n/a. No third-party response.

## Checked, no issue

- Business rules (checklist 0): BR41 to BR47 and the rows AC64 to AC75, AC84, AC86 to AC89, AB16 to AB19 each name at least one test in `apps/api/src/test/warehouse/item-stock/import/` (grep of the row ids). AC85 is a UI row for the FE track. No BR has no test.
- Authorization: 10 routes gated. No self-service route and no global lookup read. The actor comes from `c.get("user").email`, never from the body.
- SQL: 2 tagged-template statements; `take` on the template read; one query per step; no `Unsafe` call.
- Input: the preview body goes through `GetUploadedFile` and `RequestPreviewItemStockImportSchema` (`.strict()`, slug max 255); the execute body and the param go through `validate`. `z.coerce` is not used.
- Data exposure: responses go through `ResponseItemStockImport*Schema.parse`. The status `failed_reason` is a fixed text.
- Jobs: the worker parses `job.data` first (J06, BSEC005). The payload holds `import_id`, type, and actor email only (J04). The lock has a TTL of 900 s, is renewed after each chunk, and is freed on success and on final failure.
- Configuration: no new env variable, no new dependency.
- Organization scope (S09): the change adds no tenant boundary and claims no isolation between deployments.
- Fraud and integrity: BR43 holds under the item locks; an import never adds to a live balance; the ledger is unchanged. S13: no update or delete path on movements.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET `/{fg,rm}/import/template` | n/a | n/a | ok (403, S01) | n/a | n/a | n/a | ok (escapeCell, 10,000 cap) |
| POST `/{fg,rm}/import/preview` | ok (no qty, date, actor field; S10) | ok (no effect except a new preview; the older one of the owner and type goes, F2 fixed) | ok (403) | ok (Warehouse STANDARD and live only) | ok (qty rules in the row text, TOO_LARGE) | n/a | ok (F1 fixed: the parse stops at 10,001 records; a data row behind blank lines keeps its physical row number, I8 resolved); ok for formula cells and wrong headers |
| GET `/{fg,rm}/import/preview/:import_id` | n/a | n/a | ok (403) | ok (404 for another owner or type, S05) | n/a | n/a | n/a |
| POST `/{fg,rm}/import/execute` | ok (body is `import_id` only) | ok (one job, one effect, 202 with the stored state) | ok (403) | ok (404 for another owner or type) | ok (rows come from the stored preview, fingerprint checked) | ok (BR43 refuses a live balance or any movement; no overwrite) | n/a |
| GET `/{fg,rm}/import/status/:import_id` | n/a | n/a | ok (403) | ok (404) | n/a | n/a | n/a |

## Commands and exit codes

Run from the worktree root. Test slot: database `flamboyan_s7d_be_test`, Redis 6380 index 14.

1. `bun run team:whoami` → exit 0 (team mode; the session holds BE).
2. `git fetch origin main staging` → exit 0.
Security launch (on `875a6d38e`):

3. `bun run check:security -- --base "$(git merge-base "$(bun scripts/base-branch.ts)" HEAD)" --head HEAD` → exit 1 before this file existed: `0 finding(s), 1 evidence error(s)` (evidence file required).
4. `NODE_ENV=test bun test --serial --timeout 60000 src/test/warehouse/item-stock/import src/test/lib/csv.test.ts` (from `apps/api`) → exit 0, 233 pass, 0 fail, 15 files.
5. `bun run --cwd apps/api typecheck:heap` → exit 0.
6. `git diff --stat e29d616db..HEAD -- apps/api/src/lib/item-stock-ledger.ts apps/api/src/modules/application/warehouse/item-stock/stock apps/api/prisma` → empty.
7. Probes: `bun /tmp/item-stock-s7d/bench.ts` (F1) and `bun /tmp/item-stock-s7d/size.ts` (F2) → exit 0.

Continuation launch (fix commit `91f9f2493`):

8. RED: `bun run --cwd apps/api test:serial src/test/lib/csv.test.ts src/test/warehouse/item-stock/import/import.limits.test.ts` → exit 1 (the csv test file did not load; 7 fail, 4 pass in `import.limits.test.ts`).
9. GREEN: `bun run --cwd apps/api test:serial src/test/warehouse/item-stock/import/ src/test/lib/csv.test.ts src/test/item/import/import.routes.test.ts` → exit 0, 292 pass, 0 fail, 17 files. The first GREEN try failed 5 tests that created two previews of one account and type; they were changed as listed in "Remediation" F2.
10. `bun run --cwd apps/api typecheck:heap` → exit 0.
11. `bun run --cwd apps/api check:conventions` → exit 0, `0 error, 0 warn`.
12. `bun run --cwd apps/api check:arch` → exit 0, 80 pass, 0 fail.
13. `git diff --stat e29d616db..HEAD -- apps/api/src/lib/item-stock-ledger.ts apps/api/src/modules/application/warehouse/item-stock/stock apps/api/prisma` → empty (on `91f9f2493`, and again on `69281858b`). The same for `packages` was empty on `91f9f2493`. After the merge it lists only the ARC contract fix `02b720dc8` (`import.schema.ts`, `import.schema.test.ts`); BE wrote nothing there.
14. Probe after the fix: `bun /tmp/item-stock-s7d/bench2.ts` → `413 path`, 5 ms, +9 MB.
15. `git fetch origin main staging` → exit 0, then `bun run check:security -- --base "$(git merge-base "$(bun scripts/base-branch.ts)" HEAD)" --head HEAD`: exit 0, output `security-quality: PASS (47 changed files, 1 security scope(s))`, with this file in the working tree. The orchestrator reruns it on the commit that holds this file (O7).

I8 continuation (fix commit `69281858b`, on the merge `ad6768038`):

16. RED: `bun run --cwd apps/api test:serial src/test/warehouse/item-stock/import/import.limits.test.ts` → exit 1 (2 fail, 10 pass: the two blank-line cases answered 413).
17. GREEN: `bun run --cwd apps/api test:serial src/test/warehouse/item-stock/import/ src/test/lib/csv.test.ts` → exit 0, 250 pass, 0 fail, 16 files.
18. `bun run --cwd apps/api typecheck:heap` → exit 0. `bun run --cwd apps/api check:conventions` → exit 0, `0 error, 0 warn`.
19. `git fetch origin main staging` → exit 0, then `bun run check:security -- --base "$(git merge-base "$(bun scripts/base-branch.ts)" HEAD)" --head HEAD` → exit 0, `security-quality: PASS (48 changed files, 1 security scope(s))`, with this file in the working tree. The orchestrator reruns it on the commit that holds this file (O7).

## ADR 0024 delta (T31)

Skill: backend-security-review
Scope: apps/api, branch `feature/item-stock-opening-import-csv-be`, forked from the T30 commit `325d9839f`: `lib/csv.ts` (`DecodeCsv`, `DetectCsvDelimiter(text)`; `ParseCSV` unchanged), `lib/get.file.ts` (option `excelCompat`), `warehouse/item-stock/import/import.{controller,service}.ts`, and their tests. `packages/shared`, `apps/web`, and the other CSV import modules are unchanged.
Findings: 0 high, 0 medium, 0 low; 3 info (D1, D2, D3).
Reviewer: BE position (team mode), T31 launch of 2026-12-02. Probe: `/tmp/item-stock-s7d/t31-probe.ts`.

Section result: PASS. The change is the S7d opt-in of ADR 0024 §1, §2, and §5. The wire contract, the routes, the permission keys, and the Redis state do not change.

| ID | Severity | Rule | Path | Result |
|---|---|---|---|---|
| D1 | Info | S06, S19 | `get.file.ts` | **Upload gate.** The gate is an options argument with the default `excelCompat: false`. Only `import.controller.ts` (`preview`) passes `true`. `rg -n "excelCompat" apps/api/src` lists `get.file.ts`, the S7d controller, and tests. The 11 other callers of `GetUploadedFile` keep the old type list and take no byte check. The order is: multipart type, size (`MAX_FILE_BYTES` and the 413 status), type, size of the file, then the bytes. The check of the bytes `50 4B 03 04` runs after the size check, so an oversized file never reaches it. **[Certain]** Mutation run (N5): the default set to `true` fails 2 default cases of `get.file.test.ts`; restored, 11 pass. The check reads the first four bytes of a buffer that already exists, so it adds no copy. |
| D2 | Info | S22, API4 | `import.service.ts` (`readRows`) | **Resource bound of the decode.** The body limit and `ITEM_STOCK_IMPORT_MAX_BYTES` keep a file at 5 MiB. The worst decode is Windows-1252: one byte (`0x80` is the euro sign) becomes 3 UTF-8 bytes, so the re-encoded buffer is at most 15 MiB. **[Certain]** Probe: a file of 5 MiB of `0x80` decodes in 22 ms (+10 MB RSS) to 15.00 MiB. UTF-16 LE gives fewer bytes than the file. The text and the UTF-8 buffer live for one request. `ParseCSV` still stops at `maxRecords` and refuses a record above 100 KiB, now measured on the decoded bytes: a record of 40,000 Windows-1252 bytes (120,000 after the decode) answers 400 `IMPORT_FILE_INVALID`. Probe: a 5 MiB file of `,` lines stops at 10,001 records in 3 ms (+5 MB); the F1 bound still holds. |
| D3 | Info | E04, E05 | `csv.ts` (`DecodeCsv`) | **A decode that never throws.** UTF-16 LE with a BOM uses a non-fatal decoder. UTF-8 uses a fatal decoder inside `try`; any failure falls back to the Windows-1252 decoder, which maps every byte. Tests: a lone lead byte, `ff ff 80 81`, a cut 3-byte sequence, and an empty buffer do not throw; a preview of unexplained bytes answers 400, never 500. Probe: 5 MiB of byte noise decodes in 12 ms with no throw. |

Checks with no finding:

- **No leak in `XLSX_NOT_SUPPORTED`.** The message is the fixed text "File Excel (.xlsx) tidak didukung. Simpan sebagai CSV." and the code is fixed. It holds no file name, size, byte, or path. The answer is 400 before any parse, before any Redis write, and before `logActivity` (the route test counts zero preview keys and zero activity rows). A `.xlsx` is never opened or unzipped (no ZIP parse, so no zip-bomb path).
- **Type refusal unchanged.** `application/pdf` with `excelCompat: true` still answers the old 400. The gate trusts neither the type nor the extension as proof of CSV: the bytes check only adds a refusal. A file with another binary signature (for example a PDF sent as `text/csv`) reaches the parse as before and fails there with `IMPORT_FILE_INVALID` or a header error.
- **No change to authorization.** `requirePerm`, `validate`, the owner scope of the preview, and the activity log of the preview are unchanged. The actor still comes from the token.
- **Header and cell injection.** The unknown-column text still shows at most 100 characters of the decoded cell (`shown`, S22). The decoded text goes into JSON responses only; a formula cell stays text (I5).
- **Delimiter detection** reads the header record once, with no regular expression and no backtracking (linear, no ReDoS).
- **Dependencies and config:** none added; no new env variable. `ParseCSV` has no changed hunk (`git diff 325d9839f..HEAD -- apps/api/src/lib/csv.ts`).
- **Tenant scope (S09):** no organization boundary added.

Note (not a finding): Bun 1.4.5 sets the type of a multipart file part from the extension of its file name (a part named `stock.csv` reads as `text/csv` whatever the part header says). The route and `get.file` tests carry the type in the file name for that reason (`.xls` for `application/vnd.ms-excel`, `.bin` for `application/octet-stream`). The gate code reads `file.type` and does not depend on this.

Commands (run from the worktree root; test slot `flamboyan_s7d_be_test`, Redis 6380 index 14):

1. `bun run team:whoami` → exit 0.
2. RED: `bun run --cwd apps/api test:serial src/test/lib/csv.test.ts src/test/lib/get.file.test.ts src/test/warehouse/item-stock/import/import.preview.test.ts src/test/warehouse/item-stock/import/import.routes.test.ts` → exit 1 (`csv.test.ts` did not load: `DecodeCsv` not exported; 18 fail in the other files).
3. GREEN: the same four files plus `src/test/item/import/import.routes.test.ts` → exit 0, 207 pass, 0 fail, 5 files.
4. Mutation (N5): default of `excelCompat` set to `true` → `get.file.test.ts` exit 1 (2 fail, 9 pass); restored → exit 0 (11 pass).
5. `bun run --cwd apps/api typecheck:heap` → exit 0. `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` → exit 0 (`0 error, 0 warn`; `check:arch` 80 pass; `tsc` clean).
6. `bun /tmp/item-stock-s7d/t31-probe.ts` (from `apps/api`) → exit 0 (D2, D3 numbers).
7. `git fetch origin main staging`, then `bun run check:security -- --base "$(git merge-base "$(bun scripts/base-branch.ts)" HEAD)" --head HEAD` → result in the position report of the T31 launch.

Status: PASS
