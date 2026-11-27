# Security review: item foundation (track be)

Task: T13 · Branch: `feature/items-fg-rm-be` · Base: fork `3a2dd7c7d` (contract lock)
Reviewed: `git diff 3a2dd7c7d..931da334d -- apps/api packages/shared scripts` (T6 `730037304`, T22 `4c197be0f`, T7 `7baa37498`, T8 `fb4359e2b`, T9 `1065be9a8`, T10 `ddb1b4699` + fix `eab58d83e`, T11 `e1a072150`, T12 `ac6b3726b`, T25 `df221eb6b`, T27 `2c719b34b`, T28 `931da334d`). 53 files, 5,863 insertions, 73 deletions.
Plan: [2026-11-27-item-foundation](../plans/2026-11-27-item-foundation.md), task T13 (launch 1: checkpoint, `8fdf2ceb9`→`6a2e52b7a`; launch 2: fixes `e34260c85`, then this update)
Module docs: `docs/modules/item/` (README Abuse cases AB1–AB6, SOP decisions; `api.md`; `flow.md`)
Rules: S01, S02, S05, S06, S10–S15, S18, S19, S22, S26, D04, D05, D09, D10, D12–D14, E04, H02–H04, J03, J04, J06, T11

Scope: apps/api (`modules/application/item/**`, `config/queue.ts`, `worker.ts`, `prisma/migrations/20261127200000_item_others_both_types`, tests under `src/test/item/`) and packages/shared (`src/item/**`) and `scripts/check-security-quality.ts`
Skill: backend-security-review
Findings: none high or medium. Six low (F1–F6) and three info (I1–I3). Details in the section Findings. Disposition: F1, F4, F5, F6, I1, I2, I3 fixed; F2, F3 accepted as is.
Remediation: commit `e34260c85` "fix(item): T13 security lows". F1 `.max(100)` on the list `search` of the base, FG, and RM item queries and the category query. F4 `withSkus` in `item-log.shared.ts`: count, as many quoted SKUs as fit in 255 characters, `dan N lainnya`. F5 `shownHeader` cuts a header at 100 characters in the two 400 messages. F6 report transaction `maxWait` 10 s + `timeout` 45 s = 55 s (below the 60 s request timeout; the 5 s margin covers the mapping and the response). I1 the worker starts every run with `emptyStatus` counters. I2 `readItemImportPreview` parses the cache with `ItemImportCacheSchema` (the BE cache schema: the shared preview response schema has no `record` field, which the worker needs); a value that fails reads as expired. I3 the lost-update tests carry `AB6`. Accepted, no code change: F2 (read key kept: the approved permission matrix `docs/modules/item/ui.md` and the RM import precedent `inventory/rm/import/import.route.ts:17`; S15: the item report and import routes follow the FG and RM routes, which have only the global limiter), F3 (README ASSUMPTION A4, accepted at Ready).
Re-review: `bun run check:security -- --base 3a2dd7c7d --head HEAD` run at HEAD `1955ca190` (fixes `e34260c85` + this file): `security-quality: PASS (57 changed files, 1 security scope(s))`, exit 0. Fix dispatch `d3bec30d6` (FG size filter by value, import header tests): the same scan at HEAD `d3bec30d6` gives `security-quality: PASS (57 changed files, 1 security scope(s))`, exit 0. Fix dispatch `11f74ee27` (CODE r1 F1, trigger `items_type_immutable` refuses a change of `items.type`): the same scan at HEAD `11f74ee27` gives `security-quality: PASS (58 changed files, 1 security scope(s))`, exit 0; `apps/api gate`, `test:migration` (440 pass, 0 fail), `test:serial src/test/item/` (295 pass), and `check:parity` exit 0. One later commit corrects this line only. Tests and gates: `apps/api gate` exit 0 (conventions 0 error, arch 74 pass, `tsc` 0); `packages/shared gate` exit 0 (2054 pass, 0 fail); `apps/api test:serial src/test/item/` exit 0 (295 pass, 0 fail); `check:parity` exit 0. See the section Check.
Status: PASS

## Routes reviewed

Count: 33 route registrations (1 category + 12 FG + 12 RM + 8 import). Every one has `requirePerm` as its first middleware, except the S01 exception in row 1. The mount `/item` in `app.routes.ts` sits behind `authenticate` and `requireActive` (unchanged chain).

| # | Route | Key | Notes |
|---|---|---|---|
| 1 | `GET /item/category` | none (S01 global lookup read) | In `GLOBAL_LOOKUP_READ_ROUTES` (`scripts/check-security-quality.ts:34`). Returns `id`, `slug`, `name` only. Owner decision N2 / ASSUMPTION A3. The route file has no other route, so no write path is open |
| 2–13 | FG (12): `GET /`, `GET /:id`, `POST /`, `PUT /:id`, `DELETE /:id`, `DELETE /:id/permanent`, `PATCH /:id/restore`, `DELETE /trash`, `PATCH /status`, `PATCH /others`, `POST /report/csv`, `POST /report/print` | `item:fg:read` for reads and reports, `item:fg:write` for create, update, status, others, `item:fg:delete` for Trash, restore, permanent delete, Clean Trash | Static paths (`/trash`, `/status`, `/others`, `/report/*`) come before `/:id` |
| 14–25 | RM (12): the same routes | `item:rm:*` | `rm.route.ts` mirrors `fg.route.ts` with the RM keys; checked line by line |
| 26–29 | FG import (4): `POST /fg/import/preview`, `GET /fg/import/preview/:import_id`, `POST /fg/import/execute`, `GET /fg/import/status/:import_id` | read, read, write, read | See F2 for the key of preview |
| 30–33 | RM import (4): the same routes | `item:rm:*` | |

The type comes from the route (`fgRoute` or `rmRoute` passes `"FG"` or `"RM"` to the service). No body or query field sets it (BR1, S10).

## Findings

No finding is high or medium. Severity: low = hardening or accepted gap with a precedent; info = observation, no change needed.

### F1 — Low — search strings have no `.max()` (S22, S06)

- Disposition: **fixed** in `e34260c85`. `.max(100)` in `item.schema.ts` and `category.schema.ts`; tests: `item.schema.test.ts` (base, FG, RM: 100 passes, 101 fails) and `category.schema.test.ts`. The route answers 422 through `validate("query", …)`.

- Path: `packages/shared/src/item/item.schema.ts:98` (`queryItemFields.search`) and `packages/shared/src/item/category/category.schema.ts:5`.
- Evidence: `search: z.string().trim().optional()`. `buildWhere` (`item.shared.ts:106-111`) binds the value into four `contains` predicates (`sku`, `name`, unit name, category name, `mode: "insensitive"`). The category list uses it on a route with no `requirePerm` (row 1). The only bound is the HTTP line limit. [Pasti] for the missing cap, read in both files.
- Impact: one request carries a very long pattern into ILIKE on `items`. The trigram indexes on `name` and `sku` (`items_name_trgm_idx`, `items_sku_trgm_idx`) help, but the unit and category branches have none. The route with no permission is open to any active account.
- Proposed fix: `.max(100)` on both `search` fields (the longest searched column is `sku`, `VarChar(100)`). Add a 422 test in `item-list.test.ts` and `category.routes.test.ts`.

### F2 — Low — import preview needs only the read key; only the global rate limit applies (S15, S22, S06)

- Disposition: **accepted as is** (orchestrator, launch 2). The preview keeps the read key: the approved permission matrix (`docs/modules/item/ui.md`) and the RM import precedent (`inventory/rm/import/import.route.ts:17`). S15: the item report and import routes follow the FG and RM routes, which have only the global limiter. No code change.

- Path: `apps/api/src/modules/application/item/import/import.route.ts:26-30` and `:36-40` (preview), `import/import.service.ts:170` (`ImportCacheService.save`).
- Evidence: `POST /{type}/import/preview` uses `item:{type}:read`. It parses up to 5 MiB, up to 10,000 rows, and stores the whole parsed preview in Redis for 1 hour. `docs/modules/item/api.md:16` documents the read key. The RM import route has the same key (`inventory/rm/import/import.route.ts:17`); the FG import route uses write (`inventory/fg/import/import.route.ts:17`). The report routes and the import routes have no own limiter. `app.ts:93-104` applies one global limiter (100 requests per 15 s per account, blocking only in production). [Pasti] for the code; [Likely] that the Redis cost per preview is in the megabytes, not measured.
- Decision recorded (S15): no route-specific limiter on report, import, or bulk routes. The FG and RM routes are the precedent: they carry the global limiter only. The item routes follow it. The gap is the same as before this branch.
- Proposed fix (owner decision, pick one): (a) accept, same as RM; (b) move preview to `item:{type}:write`, as FG, with the API doc and FE gate changed in the same commit; (c) cap the preview per account (one live preview per owner, replace on a new upload).

### F3 — Low (accepted, ASSUMPTION A4) — import in update mode restores Trash items with the write key (S01, S14)

- Disposition: **accepted as is**. README ASSUMPTION A4, accepted at Ready. No code change.

- Path: `import/bulk/bulk.upsert.ts:83-84,136-144`, `import-classify.shared.ts:17`.
- Evidence: an import row whose SKU is in Trash (same type) classifies as `restore`. The batch sets `deleted_at = NULL`. The caller needs `item:{type}:write` only. The route `PATCH /:id/restore` needs `item:{type}:delete`. [Pasti].
- Impact: an account with write and without delete restores trashed items through a CSV. Skip mode does not restore (`bulk.upsert.ts:78`).
- Why accepted: README ASSUMPTION A4 and the RM import do the same today. The restore writes the activity log through `Queued ... import` and the status counts `restored`.
- Proposed fix if the owner reverses A4: in update mode, a restore row needs `item:{type}:delete`, checked in `executeHandler` from the cached counts (`cache.restore > 0`), or restore rows become a row error for an account without the delete key.

### F4 — Low — the 255-character activity description loses SKUs of a bulk delete (S02)

- Disposition: **fixed** in `e34260c85`. `describeCleanTrash`, `describeBulkStatus`, and `describeBulkOthers` use `withSkus`: the count in the head, as many quoted SKUs as fit in 255 characters, then `dan N lainnya`. Test `item-log.test.ts` with 60 SKUs (length ≤ 255, count kept, suffix equals the SKUs not shown). Note: the logger's `[act-as …]` prefix, when present, can still cut the end of a long description (BR12); the count is at the start and survives.

- Path: `shared/item-log.shared.ts:41-51` (`describeBulkOthers`, `describeCleanTrash`, `describeBulkStatus`), `lib/activity-logger.ts:36-39`, `schema.prisma:389` (`description VarChar(255)`).
- Evidence: the descriptions list every SKU. `describeFor` cuts the text at 252 characters plus `...`. Bulk status and bulk Others take up to 500 ids. `DELETE /trash` has no cap on the number of rows. After the cut, the log does not name the SKUs of a Clean Trash that deleted them for good. [Pasti]; the cut is the documented BR12 behavior of the logger.
- Impact: a permanent, irreversible delete of many items leaves an audit row that names only the first 10–20 SKUs. Item rows have no other history (the archive holds only retention rows).
- Proposed fix: for Clean Trash, write the log in chunks (one `logActivity` per 15 SKUs), or log the count and the date range and keep the SKUs in a second row per chunk. Add a test with 100 SKUs that counts the SKUs in the stored rows.

### F5 — Low — import 400 message echoes an unbounded header (S26, S22)

- Disposition: **fixed** in `e34260c85`. `shownHeader` keeps the first 100 characters and adds `...`. Test in `import.routes.test.ts` (FG and RM): a 50,000-character header gives 400 with a message under 1,000 characters. Correction to the evidence below: `ParseCSV` refuses a record over 100 KiB (`lib/csv.ts:4`), so the echo was bounded by 100 KiB, not by the 5 MiB file. The severity stays low.

- Path: `import/import.service.ts:55-56`.
- Evidence: `Header '${header}' tidak dikenal ...` and `Header '${header}' duplikat`. The header is uppercase user text from the first CSV row. A single cell can be as long as the file (5 MiB). The message goes into the response and into `errorHandler` (`error.handler.ts` logs `err.message`). [Pasti].
- Impact: a 5 MiB response and a 5 MiB log line for one request. No data of another user leaks.
- Proposed fix: cut the header to 50 characters in the message (`header.slice(0, 50)`), and quote it with `JSON.stringify`.

### F6 — Low — report transaction timeout is longer than the request timeout (S22)

- Disposition: **fixed** in `e34260c85`. `ITEM_REPORT_TX_MAX_WAIT_MS` = 10,000 and `ITEM_REPORT_TX_TIMEOUT_MS` = 45,000 in `item-report.shared.ts`. Reason for 45 s: wait + run = 55 s, below the 60 s `timeout(60000)` of `app.ts`, so the transaction ends before Hono answers 408; the 50,000 row cap and the `count()` first keep a normal run far below 45 s. Test `item-log.test.ts`: the sum is below 60,000.

- Path: `shared/item-report.shared.ts:109` (`timeout: 120_000`), `app.ts` `timeout(60000)`.
- Evidence: the transaction may run 120 s; Hono answers 408 after 60 s but the handler and the transaction continue. S22 lists "no transaction timeout longer than the request on a request path". The issuance services have the same value (`issuance.service.ts:517`), so this is the precedent. The `count()` before the read and the 50,000 row cap (`REPORT_MAX_ROWS`) bound the work. [Pasti] for the value, [Likely] that 60 s is enough for 50,000 rows.
- Proposed fix: `timeout: 55_000`, or accept as the issuance precedent and say so in the module doc.

### I1 — Info — import counters can double count after a worker retry

- Disposition: **fixed** in `e34260c85`. `processItemImportJob` starts from `emptyStatus` on every run; it no longer resumes from the stored counts. Rows that already committed classify again as update (or skip), so the data stays the same and the counts describe the current run. Test `import.worker.test.ts` (FG and RM): a status with stale counters (`processed: 1`, `created: 1`) before the run still gives 3 rows in the database and `created: 3`; a second run of the same job gives `created: 0`, `updated: 3`, and the three counts sum to `total`. Known limit: after a retry that follows a committed batch, rows that the first attempt created show as `updated`.

- Path: `import/queue/item-import.worker.ts:71-90`.
- Evidence: a batch commits in its own transaction; the status write comes after. If the process stops between the two, the retry resumes at `status.processed` and runs the batch again. The rows then classify as `update` (the SKU now exists), so no row is lost or doubled in `items`; the `created` and `updated` counts are off by the size of one batch. Integrity of `items` is not affected. [Likely]; not tested.
- No fix required for security. Record the limit in `flow.md` if the count is shown as exact.

### I2 — Info — `ImportCacheService.get` parses the cache without a schema

- Disposition: **fixed** in `e34260c85`. `readItemImportPreview` (`import-status.shared.ts`) reads `unknown` and parses with `ItemImportCacheSchema`; `import.service.ts` and the worker use it. A value that fails the schema reads as an expired session (404). The shared preview response schema has no `record` field, so the BE cache schema is the one that fits. Test `import.worker.test.ts`: a malformed cache gives 404 for preview read and execute.

- Path: `lib/utils/import.cache.ts:19-25` (unchanged file, used by the new import).
- Evidence: `JSON.parse(raw) as CacheEnvelope<T>`. The API alone writes the key, the owner is checked, and the worker validates `job.data` with `ItemImportJobPayloadSchema` before it reads the cache (BSEC005). Redis is a trusted store here. No change needed.

### I3 — Info — AB6 has a test with no AB6 label

- Disposition: **fixed** in `e34260c85`. The test titles in `fg/routes.test.ts:291` and `rm/routes.test.ts:261` start with `AB6`.

- Path: `src/test/item/fg/routes.test.ts:291` (`answers 409 STALE_VERSION for an old version and writes no activity row`) and the same test in `rm/routes.test.ts`.
- Evidence: T11 asks that each README abuse row names a test. AB1 (`item.service.test.ts:138`), AB2, AB3, AB4 (`item-report.test.ts:133`), AB5 (`import.routes.test.ts:228`) carry their id. AB6 does not. Proposed fix: add `AB6` to the test titles and set the README Status column to `tested`.

## Checklist walk

| Area | Result |
|---|---|
| Authorization (S01, S05) | 33 routes gated as in Routes reviewed. Key matches action: read, write, delete+restore. Import execute needs write; status and preview read need read. 401 and 403 tests: `fg/routes.test.ts` (9 hits of 403), `rm/routes.test.ts` (9), `item-report.test.ts` (4), `import.routes.test.ts` (2), plus `item-status`, `item-trash`, `item-others-permanent`. The category route has a 401 test and a 200 test without a permission (`category.routes.test.ts`). The actor is `c.get("user").email` in every controller and in `actorOf`; no actor field in a body. |
| Scope and IDOR (S05) | Type is in the path. A wrong-type id is 404 in `getItem`, `updateItem`, trash, restore, permanent delete (`current.type !== type`). Bulk status and Others count an id of the other type as missing and never return its SKU (`item-status.shared.ts:31-35`). AB3 test: a token with the other type key gets 403. Import preview, status, execute are bound to the uploader: `ImportCacheService.get` returns null for another owner, then 404; a route of the other type is 404 (`stored.type !== type`). Tenant isolation: n/a (S09). |
| SQL (D04, D05, D09, D10) | Raw SQL is tagged templates only: `item-status.shared.ts:27`, `item-others.shared.ts:26`, `item-trash.shared.ts:50,64`, `bulk.upsert.ts:63,115,136`, `item-retention.service.ts:23,32,43,52`. No `$queryRawUnsafe`, no `Prisma.raw`. Arrays are bound parameters (`= ANY(${...}::text[])`, `Prisma.join`). Sort: `ITEM_SORT_KEYS` enum, `buildOrderBy` with an `id` tie-break, `compareItems` typed to the same keys. List `take` max 100 plus `withListWindow` (page × take ≤ 10,000). Category list `take` max 100. No `await` in a loop over rows: the import runs a fixed number of statements per batch of 500; the retention drains batches one after the other, 200 batches at most; the report uses `chunk` of 1,000 ids, at most 50 parallel counts inside one transaction. |
| Input (H02, H03, S06) | Every body goes through `validate("json", …)`: create and update are `.strict()`; bulk status and Others: `ids` 1–500, unique GUIDs, `.strict()`; report: `selected_ids` 1–50,000 unique GUIDs, `columns` from a type enum, `.strict()`. `bodyLimit` comes before `validate` on bulk status (512 KiB), bulk Others (512 KiB), report csv and print (16 MiB, same constant as FG/RM) and import preview (5 MiB + 64 KiB framing). The service checks the file size again (`import.service.ts:114`). No `z.coerce`. Gap: F1 (search `.max()`). |
| Data exposure (H04, E04, S03) | `mapItem` maps a fixed DTO (no hash, no token). `updated_by` is an email, same as FG and RM. Import status holds a fixed failure text (`FAILED_REASON`), never the raw error; the batch error text is logged server-side only. Activity descriptions carry `JSON.stringify` values (control characters escaped, L139) and no secret. Report logs carry type, scope, and column count, never a row value (S18). |
| Configuration (S04, S07, S08) | No new env variable, no new dependency (`git diff` of `package.json` and lock files is empty in scope). `check:audit` not needed. CORS and `secureHeaders` untouched. |
| Jobs (J03, J04, J06) | Payload = `import_id`, `type`, `mode`, `actorEmail`; parsed with `ItemImportJobPayloadSchema` before use. Retention payload is `z.strictObject({})`. `jobId` = `import_id`; the lock `item-import:<id>` and `item-retention` use `SET NX` with a Lua release in `finally`. Retention batch: lock in id order, copy to `items_archive`, delete with the same age condition. |
| Fraud and integrity (S10–S14, D12–D14) | SKU unique race (AB1): the unique key decides, `rethrowSkuTaken` maps it to 409 `SKU_TAKEN`; the import insert uses `ON CONFLICT (sku) DO NOTHING` and reports the lost row. D12: update is one conditional write on `(id, type, live, version)`; a stale version is 409 `STALE_VERSION`, a missing or wrong-type row is 404. Trash and restore are conditional writes (409 on wrong state). D14: bulk status, bulk Others, and the import lock rows in id order. Import idempotency (AB5): status created with `SET NX` plus `jobId`; a repeat answers the stored status; the mode binds at the first execute (`IMPORT_MODE_MISMATCH` 409, nothing queued); a failed enqueue removes the status. Retention vs restore: the archive step re-checks the age on the locked rows, a restore either waits or wins. Database constraints: unique `sku`, `items_type_fields_check` (migration `20261127200000`), `NOT NULL DEFAULT false` on `is_others`. The migration is data-preserving (backfill before `SET NOT NULL`). No money or stock is posted, so `idempotency_key` does not apply (S11 n/a); the create route has no key because the unique SKU gives the same guarantee. |
| Export and CSV (S18) | Cap: `count()` before any row is read, 50,000 rows, 400 `Data terlalu besar` above it; the `SELECTED` path counts per 1,000-id batch and refuses a stale selection with 409. Read-only `RepeatableRead` snapshot. Name, category, and description go through `encodeItemCsvText` (reversible marker `'ERP-TEXT:`, `/^\s*[=+\-@]/`, leading tab, CR, LF, and a value that already starts with the marker). Every other string cell gets a `'` prefix when it starts with `= + - @ TAB CR` (`escapeCell`). The import schemas decode the marker (`decodeItemCsvText`). `ItemSkuSchema` refuses a formula prefix on the way in. Report export writes an activity row (`CREATE`). |
| Rate limiting (S15) | Decision in F2: global limiter only, as the FG and RM routes. |
| Organization scope (S09) | The change adds no organization or tenant boundary and claims no isolation. |
| Identity and surface (S20, S24) | Routes sit under `/api/app/*` (PASETO only). No new public, debug, or integration route; `docs/integration/openapi.v1.json` is not affected. |
| Activity log on every mutation (S02) | Create, update, Trash, restore, permanent delete, Clean Trash, bulk status, bulk Others, report csv, report print, import execute: each controller calls `logActivity`. Import preview writes only a Redis key and has no row change; it is not logged, as the FG and RM preview. The retention worker writes `logActivityFor("system@system.local", "CLEAN", …)` when it changed rows. Gap: F4 (truncation). |

## Business rule coverage

| Rule | Evidence |
|---|---|
| BR1 (type from path) | `fg/routes.test.ts` AB2, AC3 (422 for a body `type`, stored type stays) |
| BR2 (SKU unique) | `item.service.test.ts:138` (AB1, parallel create), `SKU_TAKEN` at `:114` |
| BR7, D12, D14 (status, version, locks) | `item-status.test.ts`; `fg/routes.test.ts:291` (`STALE_VERSION`) |
| BR9, D11 (Trash and retention) | `item-trash.test.ts`, `retention/item-retention.test.ts` |
| BR10, BR23, BR24 (import, mode, duplicate SKU) | `import.routes.test.ts` (AB5 at `:228`), `import.worker.test.ts` |
| BR11, S18 (export and CSV marker) | `item-report.test.ts:133` (AB4) |
| BR14 (permission per type) | AB3 in `fg/routes.test.ts:110` and `rm/routes.test.ts:110` |
| BR20 (no SKU on update) | `RequestUpdate*ItemSchema` is `.strict()`; schema test in `item.schema.test.ts` |
| BR22, BR26 (bulk Others, permanent delete) | `item-others-permanent.test.ts` |

## Abuse-case walk

Questions: 1 tamper, 2 repeat, 3 low-privilege, 4 other scope, 5 amount, 6 posted record, 7 file or CSV.

| Endpoint | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|
| `POST /{type}` | ok: `.strict()`, type from path (S10) | ok: unique SKU, one row, AB1 (S11 n/a) | ok: 403 | n/a | ok: `min_stock` ≥ 0, `size` > 0 | n/a | ok: SKU formula prefix refused |
| `PUT /{type}/:id` | ok: `.strict()`, no `sku`, no `type` | ok: stale version is 409 | ok: 403, AB3 | ok: wrong type 404 | ok | n/a (no posted record; Trash row is 404) | ok: marker only on export |
| `DELETE /{type}/:id`, `PATCH /:id/restore` | ok | ok: wrong state 409 | ok: delete key | ok: wrong type 404 | n/a | n/a | n/a |
| `DELETE /{type}/:id/permanent`, `DELETE /{type}/trash` | ok | ok: second call 409 or count 0 | ok: delete key | ok: `type = ${type}` in the DELETE | n/a | ok: live item stays | n/a. Gap: F4 (audit cut) |
| `PATCH /{type}/status`, `PATCH /{type}/others` | ok: `.strict()` | ok: lock in id order, same result | ok: write key | ok: other-type id counts as missing | ok: 1–500 unique ids | ok: Trash id refuses the batch | n/a |
| `POST /{type}/report/csv`, `/report/print` | ok: columns from an enum | n/a (read) | ok: read key | ok: filter always has `type` | ok: 50,000 cap, `selected_ids` ≤ 50,000 | n/a | ok: marker and `'` prefix (AB4) |
| `POST /{type}/import/preview` | ok | n/a | see F2 | ok: owner-bound cache | ok: 5 MiB, 10,000 rows | n/a | ok: row schemas, header allowlist; F5 echo |
| `POST /{type}/import/execute` | ok: `.strict()`, mode enum | ok: `SET NX` + `jobId`, mode bound (AB5) | ok: write key; see F3 for restore rows | ok: other owner 404, other type 404 | n/a | n/a | ok |
| `GET /{type}/import/preview/:id`, `/status/:id` | n/a | n/a | ok: read key | ok: owner and type bound | n/a | n/a | n/a |

## Coverage (owasp.md)

- Idempotency: n/a for `idempotency_key`: no stock, money, or document is posted. Checked: SKU unique key with `rethrowSkuTaken` (create), conditional writes (update, Trash, restore), `SET NX` + `jobId` + bound mode (import execute, AB5, J03). Replay and parallel tests: `item.service.test.ts:138`, `import.routes.test.ts:228`.
- Race conditions: not found. Checked: AB1 parallel SKU, D12 version write, D14 id-ordered row locks in bulk status, bulk Others, import and retention, retention vs restore age re-check, `ON CONFLICT (sku) DO NOTHING` in the import insert, `skipDuplicates` for the master units, sizes, and categories, and one retry on a master `slug` race (`retryOnMasterSlugRace`).
- N+1: not found. Hand review (T09: no statement-count helper): import = fixed statements per batch of 500; list = one `findMany` and one `count` with `include`; report = count first, then `findMany` with `include`, batches of 1,000 ids; bulk = one `SELECT … FOR UPDATE` and one `updateMany`.
- A01 Access control / API1 / API5 / API7: not found. Checked: 33 routes (S01 exception only for `GET /item/category`, on the allowlist), key per action, type in the path with 404 for another type, owner-bound import cache, no user URL fetched (API7 n/a: no outbound call).
- A02 Misconfiguration / API8: not found. Checked: `bodyLimit` before `validate` on bulk, report, and import routes; CORS and `secureHeaders` untouched; no new env variable; no debug route. The gap F2 (limits per account) is the same as the FG and RM routes.
- A03 Supply chain: n/a. No dependency, `package.json`, or lock file changed in scope.
- A04 Cryptography: n/a. No secret, key, or password handled. The job payload holds an email and ids only.
- A05 Injection: not found. Checked: tagged-template SQL only (BSEC003), no `Prisma.raw`, sort from an enum, CSV marker and `'` prefix (S18, AB4), `JSON.stringify` of user values in activity text (L139), user text not in a log message string. Finding F5 (header echoed in an error message, bounded impact).
- A06 Insecure design / API6: found: F2 (import preview as a read action with no per-account cap), F3 (restore through import with the write key, accepted by A4). Abuse-case walk done for every mutating endpoint; AB1–AB5 have a test, AB6 has an unlabeled test (I3).
- A07 Authentication / API2: n/a. No login, refresh, token, or credential change. Identity per group: `/api/app/*` takes a PASETO token only.
- A08 Data integrity: found: F4 (audit text cut at 255 characters for a bulk permanent delete). Checked: activity log on every mutation (S02), retention keeps an archive row before the delete, `items_archive` has no update path. Gap: no outbox, so the queued import job can be lost after a commit (J02); the execute path removes the status when the enqueue fails and re-queues a `queued` status on a repeat.
- A09 Logging and alerting: not found. Checked: no secret in a log; user values in `JSON.stringify` or metadata; the worker logs the raw error server-side and stores a fixed reason; the retention run logs counts. Alerting on 5xx and auth failures has no rule; none added.
- A10 Exceptional conditions: not found. Checked: `ConflictError`, `NotFoundError`, `BadRequestError`, `PayloadTooLargeError` only; Prisma P2002 maps to `SKU_TAKEN`; no hand-thrown 500; a failed batch rolls back as a whole and becomes row errors; the lock is released in `finally` on every path.
- API3 Object properties: not found. Checked: `.strict()` on create, update, bulk, report, execute, and the query schemas; the RM query refuses FG filters (`size_id`, `gender`); `mapItem` has a fixed field list; server sets `version`, `updated_by`, timestamps, and `type`.
- API4 Resource consumption: found: F1 (search has no `.max()`), F6 (transaction timeout 120 s over a 60 s request), F2 (preview cost). Checked: `take` ≤ 100 and window ≤ 10,000; `ids` ≤ 500; `selected_ids` ≤ 50,000; report rows ≤ 50,000 with a `count()` first; import 5 MiB and 10,000 rows; 60 s request timeout. Gap: no database `statement_timeout` (S22, as before).
- API9 Inventory: not found. Checked: no public or integration route added; the mount point `/api/app/item` is the only new prefix.
- API10 Third-party APIs: n/a. The change adds no outbound call (no Sheets, no exchange-rate, no S3).

## Check: `bun run check:security`

Run 1, before this file existed (Base `3a2dd7c7d`, head `931da334d`), exit 1:

```
$ bun scripts/check-security-quality.ts --base "3a2dd7c7d" --head HEAD
EVIDENCE Security evidence file is required for changed backend/frontend scope
security-quality: FAIL (0 finding(s), 1 evidence error(s))
```

Launch 1, run 1: 0 BSEC findings. The one evidence error was this file.

Run 2, after this file was committed (`8fdf2ceb9`), exit 0:

```
$ bun scripts/check-security-quality.ts --base "3a2dd7c7d" --head HEAD
security-quality: PASS (54 changed files, 1 security scope(s))
```

Launch 2 run, at HEAD `1955ca190`, exit 0:

```
$ bun scripts/check-security-quality.ts --base "3a2dd7c7d" --head HEAD
security-quality: PASS (57 changed files, 1 security scope(s))
```

Other checks of launch 2, each with its exit code: `NODE_OPTIONS=--max-old-space-size=8192 bun run --cwd apps/api gate` 0 (conventions 0 error, arch 74 pass, `tsc` clean); `bun run --cwd packages/shared gate` 0 (2054 pass, 0 fail); `bun run --cwd apps/api test:serial src/test/item/` 0 (295 pass, 0 fail); `bun run check:parity` 0 (enum-parity 0 error, module-parity 0 warn).
