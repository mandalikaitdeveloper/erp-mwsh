# Security review: item stock opening import "Saldo Awal", BE track (T14)

Skill: backend-security-review
Scope: apps/api (warehouse/item-stock/import with queue/, item-stock.route.ts, lib/csv.ts, config/queue.ts, worker.ts; diff `e29d616db..875a6d38e`, 30 files, `packages/shared` unchanged)
Findings: F1 medium (a CSV of 5 MiB is parsed to the end before the row cap: about 440 MB and 0.5 s of event loop per request, S22, API4); F2 low (no cap on stored previews per account, Redis memory, S22); I1 to I7 info, no action required. No high finding.
Remediation: none in this launch. The security launch fixes nothing. The proposed fixes are in "Findings". The continuation launch applies F1 and F2, adds the tests, and updates this file.
Re-review: open until the continuation launch. Commands of this launch: `bun run check:security` (0 code findings, 1 evidence error: this file was missing), the 15 import and csv test files (233 pass, 0 fail), `bun run --cwd apps/api typecheck:heap` (exit 0). See "Commands and exit codes".

Reviewer: BE position (team mode), session of 2026-12-02. HEAD `875a6d38e`. Code was read only. No source file changed. Probes ran from `/tmp/item-stock-s7d/` only.

## Findings

Section result: 0 high, 1 medium, 1 low, 7 info. Confidence labels follow `AGENTS.md`.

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
- API4 Unrestricted Resource Consumption: found (F1 medium, F2 low, I6). Body 5 MiB, 10,000 data rows, template count check, `take` for the template, concurrency 1 on the queue, rate limits on every route. The parse before the row cap and the preview count in Redis are the gaps.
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
| POST `/{fg,rm}/import/preview` | ok (no qty, date, actor field; S10) | ok (no effect, a new preview only; see F2) | ok (403) | ok (Warehouse STANDARD and live only) | ok (qty rules in the row text, TOO_LARGE) | n/a | 🟡 F1 (parse inside the byte limit); ok for formula cells and wrong headers |
| GET `/{fg,rm}/import/preview/:import_id` | n/a | n/a | ok (403) | ok (404 for another owner or type, S05) | n/a | n/a | n/a |
| POST `/{fg,rm}/import/execute` | ok (body is `import_id` only) | ok (one job, one effect, 202 with the stored state) | ok (403) | ok (404 for another owner or type) | ok (rows come from the stored preview, fingerprint checked) | ok (BR43 refuses a live balance or any movement; no overwrite) | n/a |
| GET `/{fg,rm}/import/status/:import_id` | n/a | n/a | ok (403) | ok (404) | n/a | n/a | n/a |

## Commands and exit codes

Run from the worktree root. Test slot: database `flamboyan_s7d_be_test`, Redis 6380 index 14.

1. `bun run team:whoami` → exit 0 (team mode; the session holds BE).
2. `git fetch origin main staging` → exit 0.
3. `bun run check:security -- --base "$(git merge-base "$(bun scripts/base-branch.ts)" HEAD)" --head HEAD` → exit 1 before this file existed: `0 finding(s), 1 evidence error(s)` (evidence file required). The continuation launch reruns it on the commit that holds the updated file.
4. `NODE_ENV=test bun test --serial --timeout 60000 src/test/warehouse/item-stock/import src/test/lib/csv.test.ts` (from `apps/api`) → exit 0, 233 pass, 0 fail, 15 files.
5. `bun run --cwd apps/api typecheck:heap` → exit 0.
6. `git diff --stat e29d616db..HEAD -- apps/api/src/lib/item-stock-ledger.ts apps/api/src/modules/application/warehouse/item-stock/stock apps/api/prisma` → empty.
7. Probes: `bun /tmp/item-stock-s7d/bench.ts` (F1) and `bun /tmp/item-stock-s7d/size.ts` (F2) → exit 0.

Status: OPEN (F1 medium is open; the continuation launch applies the fix and sets PASS)
