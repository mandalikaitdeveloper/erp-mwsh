# Security review — item UI revisions, backend track (T8, T9)

Skill: backend-security-review
Scope: apps/api (modules/application/item/import, modules/application/item/issuance/import, modules/application/item/issuance (report limiter, route), modules/application/item/shared/item-report.shared.ts; test/item/import, test/item/issuance, test/item/item-report.test.ts, test/item/purchase); contract read only: packages/shared/src/item (lock 95073ac96)
Findings: no high and no medium finding. Two low findings: L1 (unbounded active-channel read in the template) and L2 (no activity log on the template download). Both are accepted (low).
Remediation: L1 and L2 accepted (low), no code change.
Re-review: head be7c6be1c (T8 ebfea0dc7 and T9 be7c6be1c), dispositions recorded, no code change. Checks: read-only walk of the diff `git diff 078b01d79..HEAD -- apps/api`. `check:security` was not run in the worker, by instruction.

## Commits and method

Commits under review, on top of the contract lock 078b01d79:

- ebfea0dc7 (T8): the import ignores DESCRIPTION; the reports drop it.
- be7c6be1c (T9): the issuance import template download.

Production files changed: 9 files (import bulk upsert, import schema, import service, issuance import controller, route, and service, issuance report shared, issuance route, item report shared). Test files changed: 8 files, one new (`import.template.test.ts`).

Read before the walk:

- `.agents/skills/backend-security-review/SKILL.md` (full).
- `.agents/skills/backend-dev-flow/references/rules/security.md` (full; rules S01–S26).
- `.agents/skills/backend-dev-flow/references/rules/owasp.md` (full; the report block is filled below).
- `docs/modules/item/ui-revisions/README.md` (BR5, BR7, BR13, AC18–AC20, AC34–AC38, AB1–AB6) and `api.md`.
- `docs/reviews/2026-11-29-item-purchase-csv-be-security.md` (format reference).

Method: read each changed file and each test file of the diff. List the routes of the touched route files. Walk the checklist sections 0 to 9 of the skill. Fill the OWASP block and the abuse-case walk. No code or test file changed.

## Findings

### L1 — The multi template reads every active channel with no `take` (Low)

Result: accepted (low), no code change.

Disposition (orchestrator, 2026-11-30): accepted (low). The channel list is a small master list that only admins create. Each active channel adds one column. No cap.

Rule: S22, D10, API4. Confidence: [Likely] for the code path; [Likely] that the impact is small.

Evidence:

- `apps/api/src/modules/application/item/issuance/import/import.service.ts:320` calls `prisma.issuanceChannel.findMany({ where: { is_active: true }, ... })` with no `take`.
- The item read at `import.service.ts:313-318` has `take: cap + 1`.
- `issuance_channels.code` is `VarChar(40)` and unique (`schema.prisma:2405`). The channel list is global master data. Only users with a master key create channels.

Scenario: a table with many active channels widens each row. The file holds up to 50,000 rows with one comma per channel. At 100 channels the file is about 5 MB. A channel list that large needs master-data write access, so an import-key holder cannot cause it.

Proposed fix: add `take` with a fixed maximum, for example 200, and answer 422 when more channels exist. Or accept the risk, because the channel list is admin-controlled and small.

### L2 — The template download writes no activity log (Low)

Result: accepted (low), no code change.

Disposition (orchestrator, 2026-11-30): accepted (low). The template is a read. A04 covers writes, and `api.md` decides "Activity log: None". BR13 and `import.controller.ts:58` state "a read, so no activity log".

Rule: S18, S02, A04. Confidence: [Certain] for the code path; [Likely] that it matters little.

Evidence:

- `apps/api/src/modules/application/item/issuance/import/import.controller.ts:60-64` (`templateHandler`) calls no `logActivity`.
- S18 asks a report export to write `logActivity(c, "CREATE", "Report <module>: csv, scope=...")`.
- The file holds SKUs and channel codes only: no name, price, stock, or personal data. The route needs the `import` key.

Scenario: an actor with the import key downloads the full eligible SKU list of a type, up to 50,000 rows, and no audit row shows it. The rate limit (30 per minute per account and per IP) bounds the speed only.

Proposed fix: either record the accepted risk in BR13 (the file holds SKUs only), or log one `CREATE` row "Template import issuance <type>: <mode>" in `templateHandler`. The second option changes BR13.

## Checked, no issue

- Authorization (S01): the two new routes `GET /fg/import/template` and `GET /rm/import/template` (`import.route.ts:25` and `:31`) have `requirePerm(item.fgIssuanceImport)` and `requirePerm(item.rmIssuanceImport)` as the first middleware. Each type has its own key (BR14). The file now has 10 route registrations and 10 `requirePerm` calls. The issuance route, report limiter, and item report files add no route. Tests: 401 without a token, 403 with the read, write, and export keys of the type, 403 with the import key of the other type (`import.template.test.ts`, AC37, AB1, AB2). The 403 tokens have `is_system: false` (`mint` sets it).
- Middleware order: `requirePerm`, then `limitReports`, then `validate("query", ..., 400)`, then the handler. A caller without the key never reaches the rate limiter or the item query.
- Input (H02, S06): the query schema is `z.object({ mode: z.enum(...) }).strict()` (`packages/shared/src/item/issuance/import/import.schema.ts:89`). A bad mode, a missing mode, and an extra field give 400. The route takes no body and no path parameter.
- Identity (S20): the actor comes from the PASETO token under `/api/app`. The handler reads no identity from the query. The type comes from the route constant (`templateHandler("FG")`).
- Rate limit (S15): `limitReports` runs two limiters, 30 per minute per account and 30 per minute per client IP. The IP identity comes from `getConnInfo` through `clientIpIdentity`, not from `X-Forwarded-For`. The template shares both counters with the issuance reports (N3). Both limiters are skipped when `NODE_ENV=test` (L190). A wiring test checks the route text and the namespaces. Moving the limiter into `issuance-report.shared.ts` changes no limit value.
- Export cap (S18, AB3): the item query uses `take: cap + 1` with `cap = REPORT_MAX_ROWS` (50,000). More than the cap answers 422 `ValidationError` with a fixed message and builds no CSV. Three tests cover the cap, cap + 1, and the `take` value.
- Item scope: `type`, `deleted_at: null`, and for RM `is_others: true` (issuance BR3). Sorted by `sku` with a unique index. Select is `sku` only. No other column leaves.
- CSV and formula escape (S18, AB4): every cell, the header included, passes `escapeCell`. A SKU with a comma is quoted (test "cells"). Channel codes pass the same escape. The BOM is added after the escape (L187). The item SKU schema blocks a leading formula character.
- File name (S26): `Content-Disposition` comes from `TEMPLATE_FILE_MODE` and the lowercase type, both code constants. No user text enters a header.
- SQL (D04, D05): the change adds Prisma `findMany` calls only. The bulk upsert change removes the `description` array and column from two tagged-template statements. The `unnest` column lists and `AS t(...)` lists have the same length in both statements. A grep of the added lines finds no `$queryRawUnsafe`, no `Prisma.raw`, no `as any`.
- N+1 (D09): the template runs two reads (items and channels) in `Promise.all`. No query runs per row. The import preview and the worker keep their fixed statements.
- BR7 and AB6: `checkHeaders` accepts the ignored header (`ITEM_CSV_IGNORED_COLUMNS`). The preview drops the ignored header's cell before the row schema, so a formula cell or a 10,000-character cell is never parsed, cached, or returned. A duplicate DESCRIPTION header is still refused by the `seen` check. The header error text uses `shownHeader` (100 characters). The record schema, the bulk insert, and the bulk update never carry `description`. The update path keeps the stored description (test AC19). Tests: AC18, AC19, AB6 with a formula and with 10,000 characters, and a create from an old file.
- Cache compatibility: the preview cache entry is parsed with a zod object that strips unknown keys, so an old cached entry that holds `description` does not reach the worker as data. The worker never reads the field.
- Report change (BR7, AC20): `cellOf` has no `description` case. The report request schema is read only here (contract lock). Tests: the CSV and the print hold no description, and a request with `columns: ["sku", "description"]` answers 422.
- Data exposure (H04, E04): the template holds SKUs and channel codes. No supplier, price, or stock data. The error message for the cap is a fixed string.
- Logs (S03, S26): no logger call added. No user value in a message string.
- Idempotency, race, posted records (S11, S13, D12, D14): the change adds no write endpoint. The template is a read. The import write path loses one column and keeps its locks, version raise, and owner check.
- Dependencies and environment: no `package.json`, lock file, or env file changed.
- Organization scope (S09): no organization boundary added or claimed.

Section result: PASS — no high or medium finding. L1 and L2 are low and accepted.

## Coverage (owasp.md)

- Idempotency: n/a. The change adds no stock, money, or document POST. The template is a GET. The import execute path is unchanged and keeps its `SET NX` status (checked in the previous review).
- Race conditions: not found. Checked: the template is a read with no check-then-act. The import update statement keeps `version = i.version + 1` under the item locks. The removed `description` column adds no new lock or write path.
- N+1: not found (hand review; ERP has no statement-count helper, T09). Template: one item read and one channel read, in parallel. Import: fixed statements per batch.
- A01 Access control / API1 / API5 / API7: not found. 2 new routes with `requirePerm` of their own type key. 401, 403, and cross-type 403 tests. No URL fetch in the diff. Tenant isolation: n/a (S09).
- A02 Misconfiguration / API8: not found. No CORS, header, env, or debug change. No new body (the template is a GET). The upload limit of the preview route is unchanged.
- A03 Supply chain: not found. No dependency change.
- A04 Cryptography: n/a. The diff holds no secret, token, password, or cookie code.
- A05 Injection: not found. Prisma and tagged-template SQL only. CSV cells escaped, header included. File name from constants. No user text in a log or header.
- A06 Insecure design / API6: found L2 (no audit row for a bulk SKU list, low). Otherwise not found: the abuse walk below has no "no" answer. The server decides the item scope and the channel list.
- A07 Authentication / API2: not found. No auth code changed. The new routes sit under `/api/app` with the access token only.
- A08 Data integrity: found L2 (same row, low). Otherwise not found: the import never writes `description`, so an old file cannot overwrite a stored description. Pre-existing gap: no outbox (J02).
- A09 Logging and alerting: not found. No new log line. No alerting rule exists; this is reported as is. L2 covers the missing activity row.
- A10 Exceptional conditions: not found. The cap error is a `ValidationError` with a fixed message. A bad query gives 400 through `validate`. No internal text leaves.
- API3 Object properties: not found. The query schema is strict. The response is a CSV of fixed columns. The report and import schemas lose `description` and gain no field.
- API4 Resource consumption: found L1 (no `take` on the channel read, low). Otherwise not found: the item read has `take: cap + 1`, the 50,000 row cap holds, the rate limit is 30 per minute per account and per IP, the 60 s timeout is unchanged. The ignored DESCRIPTION cell is dropped before parsing (AB6). The gap in S22 (no `statement_timeout`) is pre-existing.
- API9 Inventory: not found. Two app routes added; they are not integration routes, so the OpenAPI document needs no change. `api.md` lists the route. The Postman collection was not checked here; the QA track owns it.
- API10 Third-party APIs: n/a. The diff holds no outbound call.

## Abuse-case walk

| Endpoint | 1 tamper | 2 repeat | 3 low-priv | 4 other scope | 5 amount | 6 posted | 7 file/CSV |
|---|---|---|---|---|---|---|---|
| GET `/item/issuance/{fg,rm}/import/template` | ok (strict query; type from the route; no body) | ok (read; rate limit 30 per minute) | ok (403 without the import key of the type, AB1) | n/a (global master data, S09) | ok (cap 50,000, 422 above, AB3; L1 for channels) | n/a (read) | ok (cells escaped, AB4; BOM after escape) |
| POST `/item/{fg,rm}/import/preview` and `/execute` | ok (access and actor from the token) | ok (unchanged, SET NX) | ok (unchanged keys) | ok (owner-scoped cache and status) | ok | n/a (item master) | ok (DESCRIPTION cell ignored, AB6) |
| POST `/item/{fg,rm}/report/csv` and `/report/print` | ok (`description` key answers 422) | n/a | ok (unchanged keys) | n/a | n/a | n/a | ok (no description cell; escape unchanged) |

Test labels: AC18, AC19, AC20, AC34–AC37, AB1–AB4, and AB6 appear in `import.worker.test.ts`, `item-report.test.ts`, and `import.template.test.ts`. This review read those tests in full. AC38 is a QA black-box row. The QA track (T11 of the plan) owns the rule-to-test map.

Section result: PASS — the abuse walk has no "no" answer. L1 and L2 are low findings with proposed fixes.

Status: PASS
