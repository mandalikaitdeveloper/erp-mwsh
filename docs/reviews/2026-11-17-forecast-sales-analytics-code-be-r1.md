# Review — forecast sales analytics — CODE be r1

Reviewed commit: c6f4c7697 (`feature/forecast-sales-analytics-be`, diff from contract SHA 203b64b76)
Reviewer: AGY CLI 1.5.7, model gemini-4-hydrogen-high, effort high, `--mode plan --sandbox`; two slices (src, test)
Builder: claude sonnet 5.5 worker; orchestrator claude-opus-5-5
Verdict: REVISE (src: 1 medium, 4 low; test: 1 medium, 3 low)
Note: the run stalled ~35 h while the host slept; both slices returned a full verdict after wake.

## Slice src — reviewer reply

```text
Verdict: REVISE
Summary: [Certain] The `sales-analytics` backend production slice (`c6f4c7697`) implements BR1–BR13, SQL parameterization (D04/D05/D09), layer boundaries (A01–A05), route gating (`forecast:read`, S01), rate limiting (S15), body limits (S06), and report caps/CSV escaping (S18) accurately against `api.md`, `data.md`, and `flow.md`. One `medium` rule violation (`D10` manual `skip` calculation instead of `GetPagination`) and four `low` findings remain.

Findings:
- id: F1
  severity: medium
  rule: D10
  path: apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.service.ts:288
  evidence: `list` computes `page: { skip: (query.page - 1) * query.take, take: query.take }` manually instead of using `GetPagination(query.page, query.take)` from `src/lib/utils/pagination.ts`. `rules.md` (D10) requires `GetPagination(page, take)`, and `rules/data.md:158` states "Never compute `skip` by hand." Direct callers passing `page <= 0` or `take <= 0` would produce negative `skip` instead of clamping to `1`.
  fix: Import `GetPagination` from `../../../../lib/utils/pagination.js` and use `const { skip, take } = GetPagination(query.page, query.take);`, passing `{ skip, take }` to `readFgRows` and returning `take` in the response.

- id: F2
  severity: low
  rule: S22, E04
  path: apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.service.ts:183
  evidence: `readFgRows` interpolates `WHERE rn > ${input.page.skip}::bigint AND rn <= ${input.page.skip + input.page.take}::bigint`. Because `QuerySalesAnalyticsSchema.page` in `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.ts:78` has `.min(1)` with no `.max()`, an authenticated caller sending a huge integer `page` (e.g., `1e18`) passes Zod (`Number.isInteger(1e18)` is true) and overflows PostgreSQL `int8` (`9223372036854775807`), triggering a DB error and HTTP `500` instead of an empty page.
  fix: Guard `input.page` in `readFgRows` (or `list`) so values exceeding safe `int4`/`int8` bounds (or beyond `Number.MAX_SAFE_INTEGER`) clamp or short-circuit to `{ rows: [], total }` after `count`, or use `LIMIT`/`OFFSET` with safe integer bounds.

- id: F3
  severity: low
  rule: G11
  path: apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.service.ts:181-235
  evidence: `readFgRows` is 55 lines (`sales-analytics.service.ts:181-235`) and `reportRows` is 54 lines (`sales-analytics.report.service.ts:60-113`), slightly exceeding the `G11` guideline of `<= 50` lines per function.
  fix: Extract the row-grouping step in `readFgRows` (lines 213-234) and the cell-mapping helpers in `reportRows` (lines 82-103) into small module-private helpers.

- id: F4
  severity: low
  rule: G14
  path: apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.report.service.ts:60
  evidence: `G14` (`rules/typescript-code.md:140`) requires a JSDoc comment on each exported service function that throws, stating which errors it throws and when. `reportRows` (`sales-analytics.report.service.ts:60`), `list` (`sales-analytics.service.ts:279`), and `summary` (`sales-analytics.service.ts:310`) lack `@throws` JSDoc entries for `ValidationError` (422), `BadRequestError` (400), and `ConflictError` (409).
  fix: Add concise English JSDoc `@throws` lines to `list`, `summary`, and `reportRows`.

- id: F5
  severity: low
  rule: S18
  path: apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.report.service.ts:131
  evidence: `reportCsv` embeds a raw invisible U+FEFF BOM character in ``Buffer.from(`﻿${lines.join("\r\n")}\r\n`, "utf8")`` instead of the explicit `\uFEFF` escape used in `issuance.service.ts:541`, which is fragile in editors and diff views. Also `resolveChannelIds` (`sales-analytics.service.ts:89-98`) returns `[]` if ever called directly with an empty array `[]`, which would fail `Prisma.join([])` in `issuanceRangeSql` (`:124`) if bypassed outside Zod's `.min(1)`.
  fix: Replace the raw BOM character with `\uFEFF` in `reportCsv`, and treat `codes.length === 0` or `channelIds.length === 0` defensively in `resolveChannelIds`/`issuanceRangeSql`.

Coverage:
- Files checked (in full):
  - `apps/api/src/modules/application/forecast/forecast.route.ts` (lines 1-183; mount at `/sales-analytics` on line 49 before `/:fg_slug` on line 169)
  - `apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.schema.ts` (lines 1-2; re-exports `@erp/shared/forecast/sales-analytics/sales-analytics.schema`, no contract drift)
  - `apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.route.ts` (lines 1-25; `requirePerm("forecast:read")`, `limitReports` 30/min, `reportBodyLimit` 16 MiB, `validate` 422, `export default`)
  - `apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.controller.ts` (lines 1-43; `getValidated`, `sendSuccess`, `csvResponse`, `logActivity` after service success on both report POSTs without user text)
  - `apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.report.service.ts` (lines 1-132; `RepeatableRead` + `SET TRANSACTION READ ONLY` + `timeout: 55_000`, `countScope` before row read, 409 `assertSelectedMembership`, 400 `assertReportSize` and period column check, `ResponseSalesAnalyticsReportSchema.parse`, formula escaping, BOM + CRLF + `TOTAL ALL` last)
  - `apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.service.ts` (lines 1-318; BR1–BR11, `resolveWindow` using `@erp/shared/lib/period-month`, `resolveChannelIds`, `scopeSql` with `deleted_at IS NULL`, `status <> 'PENDING'`, `is_others = FALSE` vs `c.slug LIKE 'hampers-%'`, `ILIKE` with escaped wildcards, `orderSql` whitelist, CTE aggregation + TS MoM)
- Requirements & references checked: `AGENTS.md`, `docs/modules/forecast/sales-analytics/{README,api,data,flow}.md`, `docs/plans/2026-11-16-forecast-sales-analytics.md` (T7–T10, N1–N7), `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.ts`, `packages/shared/src/lib/period-month.ts`, `packages/shared/src/report/report.schema.ts`, `apps/api/prisma/schema.prisma`, `apps/api/src/lib/{table-report,validator,api.response,activity-logger,errors,utils/pagination}.ts`, `apps/api/src/middleware/{permission,rate.limit}.ts`, `apps/api/src/app.ts`, `apps/api/src/modules/application/app.routes.ts`, `apps/api/src/modules/application/inventory/issuance/fg/issuance.{controller,service}.ts`, `apps/api/src/modules/application/forecast/discontinue/material/material.{route,service}.ts`, `.agents/skills/backend-dev-flow/references/rules.md`, `rules/typescript-code.md`, `rules/data.md`, `rules/owasp.md`, `backend-code-review/SKILL.md`, `backend-security-review/SKILL.md`, `docs/conventions/testing-policy.md`.
- Integrity classes (`owasp.md`):
  - Idempotency: n/a for reads and synchronous report exports (S11 applies to requests that post stock, money, or documents; all five endpoints are read-only, and report `POST`s only log an operational activity row after rendering).
  - Race conditions: not found — checked `reportRows` (`sales-analytics.report.service.ts:60-113`), which runs inside a `RepeatableRead` `SET TRANSACTION READ ONLY` transaction so `countScope`, `readFgRows`, and `readSummary` observe one consistent snapshot (e.g., an FG deleted or changed to `PENDING` mid-report cannot cause count/rows mismatch or inconsistent `total_row`).
  - N+1: not found — checked `list`, `summary`, `channels`, and `reportRows` by hand (T09). Scenario: requesting `list` with `take=100` across 24 months executes at most 1 channel lookup (`findMany`) and 1 grouped SQL CTE (`readFgRows`); `reportRows` with 50,000 rows executes 1 channel lookup, 1 `countScope`, 1 `readFgRows`, and 1 `readSummary` (no query inside any row loop).
- OWASP coverage (`owasp.md`):
  - A01 Access control / API1 / API5 / API7: not found — checked all 5 routes in `sales-analytics.route.ts:19-23` have `requirePerm("forecast:read")` first (`S01`/`BSEC001`), mounted under `/api/app` (`authenticate`, `requireActive`); no row-ownership scope applies (`S05`, global catalog/issuance read); no user-supplied URL fetch (`S21`/API7 n/a).
  - A02 Misconfiguration / API8: not found — `reportBodyLimit` enforces 16 MiB (`S06`) on both report POSTs (`sales-analytics.route.ts:16`); `timeout(60000)` in `app.ts:77` stays active; `reportRows` tx timeout is `55_000` (< 60s).
  - A03 Supply chain: n/a — no dependency or lockfile changes in this slice (`G15`/`S08`).
  - A04 Cryptography: n/a — no secrets, passwords, or token handling added (`S04`/`S25`).
  - A05 Injection: not found — all SQL uses tagged `Prisma.sql` / `$queryRaw` templates with bound parameters and escaped `ILIKE` wildcards (`sales-analytics.service.ts:100-126,184-210,239,250-256`, `D04`/`BSEC003`); sort columns map from `SalesAnalyticsSort` enum in `orderSql` (`D05`); CSV string cells escape `[=+\-@\t\r]` with `'` (`sales-analytics.report.service.ts:118`, `S18`); activity logs contain only enum/numeric metadata (`sales-analytics.controller.ts:28-29`, `S26`).
  - A06 Insecure design / API6: not found — read-only module with no client-computed totals/authority (`S10`); rate-limited reports (`S15`) and capped range/rows (`S18`).
  - A07 Authentication / API2: not found — relies on `/api/app/*` PASETO `authenticate` + `requireActive` in `app.routes.ts:19` (`S20`).
  - A08 Data integrity: not found — `reportCsvHandler` and `reportPrintHandler` call `logActivity` after service success (`S02`/`R002`); no business table writes (`S13`/`S17`/`J02` n/a).
  - A09 Logging and alerting: not found — metadata-only activity logs (`sales-analytics.controller.ts:28-29`); no `console.*` (`G03`) or secret logging (`S03`). Alerting on 5xx/auth failures has no repo rule.
  - A10 Exceptional conditions: not found in normal flows (`AppError` subclasses `ValidationError`, `BadRequestError`, `ConflictError`, `PayloadTooLargeError` used; `errorHandler` renders); see F2 (`low`) for extreme `page` integer overflow into `::bigint`.
  - API3 Object properties: not found — inputs validated via `validate` + `getValidated` (`H02`/`H03`/`BSEC002`); responses mapped via explicit SQL/Prisma `select` and typed DTOs (`H04`/`BSEC004`).
  - API4 Resource consumption: found F2 (`low`) — `take` capped at 100 (`D10`), `selected_ids` capped at 50,000, `bodyLimit` 16 MiB (`S06`), `rateLimiter` 30/min (`S15`), period capped at 24 months, GIN trigram search indexes declared (`S22`), tx timeout `55_000` < 60s; `page` has no `.max()` in schema and overflows `::bigint` in `sales-analytics.service.ts:183` (F2). Repo gap: no DB `statement_timeout` (`S22`).
  - API9 Inventory: not found for route mounting (`forecast.route.ts:49` before `/:fg_slug`, `S24` `/api/app` surface); Postman/module docs status updates are ARC T18.
  - API10 Third-party APIs: n/a — no outbound HTTP or third-party API consumption in this slice (`S23`/`C04`).

Limitations:
- Slice 2 of 2 (tests in `apps/api/src/test/forecast/sales-analytics/`) and the security evidence file (`docs/reviews/2026-11-16-forecast-sales-analytics-backend-security.md`) were not part of this `src` slice and were not inspected; therefore `T01`, `T02`, `T11`, 401/403 route tests, and `backend-security-review` evidence completion could not be verified here.
- Per the read-only file-view tool rule, no shell commands or automated gates (`check:conventions`, `check:arch`, `typecheck`, `bun test`, `check:security`, `check-parity`) were executed.
- The contract lock (`packages/shared/src/forecast/sales-analytics/`) and Prisma migration SQL (`apps/api/prisma/migrations/`) were reviewed separately before this slice and were not modified in `c6f4c7697`.
```

## Slice test — reviewer reply

```text
Verdict: REVISE
Summary: Test coverage for AC1–AC17, AB1–AB4, 401/403 authorization, and the security evidence file is largely complete and accurate, with 60 tests matching the evidence file counts. One medium test-effectiveness gap exists: the `SELECTED` report test names all FGs in the `hampers` tab in `fg_code desc` order, so it would still pass if `SELECTED` ignored `selected_ids` filtering or query sorting in `readFgRows`.

Findings:
- id: F1
  severity: medium
  rule: BR12, T01
  path: apps/api/src/test/forecast/sales-analytics/sales-analytics.report.test.ts:104-114
  evidence: `seedHampers()` (`:39-50`) creates only two FGs in the `hampers` tab (`h1` and `h2`). The test `SELECTED returns only the named FG in query order; the total row stays the whole tab` passes `selected_ids: [h2.slug, h1.slug]` and `sort_by: "fg_code", sort_order: "desc"`, asserting `["FSA-H2", "FSA-H1"]`. Because both in-tab FGs are selected and `[h2, h1]` already matches `fg_code desc`, the test would still pass if `readFgRows` omitted `slugs: selected` (`sales-analytics.report.service.ts:75`) or sorted by `selected_ids` order instead of `query` sort order.
  fix: Seed a third in-tab FG (or select only one of three, or two where `selected_ids` order `[h1.slug, h2.slug]` differs from `sort_by: "fg_code", sort_order: "desc"`) and assert that the unselected in-tab FG is excluded from `rows` while still counted in `total_row`.
- id: F2
  severity: low
  rule: BR12, S15
  path: apps/api/src/test/forecast/sales-analytics/sales-analytics.route-guard.test.ts:17-28
  evidence: `limitReports is a rateLimiter` only checks `/const limitReports = rateLimiter(/`, without asserting `maxRequests: 30` and `interval: 60` (`sales-analytics.route.ts:15`). Changing `maxRequests` to `3000` would not fail this guard test.
  fix: Assert `maxRequests: 30` and `interval: 60` in `sales-analytics.route-guard.test.ts` (and optionally middleware ordering `requirePerm` before `limitReports` and `reportBodyLimit`).
- id: F3
  severity: low
  rule: BR6
  path: apps/api/src/test/forecast/sales-analytics/sales-analytics.service.test.ts:89-105
  evidence: Positive `channel_codes` tests (`service.test.ts:97`, `report.test.ts:57`, `report.test.ts:258`) pass only a single channel code (`x.code`). Multi-channel filtering (`"FSA_X,NOPE"` at `service.test.ts:120`) is only exercised on the 422 error path, leaving multi-channel aggregation (`IN (${Prisma.join([...channelIds])})`) unverified by a 200 test.
  fix: Add a service (or route) test with three channels where `channel_codes` selects two of them and asserts the sum of those two excludes the third.
- id: F4
  severity: low
  rule: S18
  path: apps/api/src/test/forecast/sales-analytics/sales-analytics.report.test.ts:157-171
  evidence: CSV tests verify formula prefixing for string `=HYPERLINK("x")` (`:164-169`) and positive `mom_2026_02` (`50` at `:157`), but no CSV test includes a negative `mom_*` number (e.g., `-5`) to guard the `typeof value === "string"` check in `escapeCell` (`sales-analytics.report.service.ts:118`) from prefixing negative numbers as `'-5`.
  fix: Include a period with negative MoM in a `reportCsv` test and assert the numeric cell is emitted as `-5`, not `'-5`.

Coverage:
- Diff and slice files: `/tmp/forecast-sales-analytics/code-be-r1-test.diff` (lines 1-1006), `apps/api/src/test/forecast/sales-analytics/{sales-analytics.fixtures.ts, sales-analytics.service.test.ts, sales-analytics.routes.test.ts, sales-analytics.report.test.ts, sales-analytics.route-guard.test.ts}`, and `docs/reviews/2026-11-16-forecast-sales-analytics-backend-security.md`.
- Specs, plan, rules, and implementation references: `docs/modules/forecast/sales-analytics/{README.md, api.md, data.md, flow.md}`, `docs/plans/2026-11-16-forecast-sales-analytics.md`, `packages/shared/src/forecast/sales-analytics/{sales-analytics.schema.ts, sales-analytics.schema.test.ts}`, `packages/shared/src/report/report.schema.ts`, `apps/api/src/modules/application/forecast/sales-analytics/*`, `apps/api/src/modules/application/forecast/forecast.route.ts`, `apps/api/src/modules/application/forecast/discontinue/material/material.route.ts`, `apps/api/src/modules/application/inventory/issuance/fg/issuance.controller.ts`, `apps/api/src/lib/{table-report.ts, validator.ts}`, `apps/api/src/middleware/rate.limit.ts`, `apps/api/src/app.ts`, `apps/api/prisma/schema.prisma` (lines 1850-1900), `scripts/check-security-quality.ts`, `apps/api/scripts/check-conventions.ts`, `apps/api/scripts/conventions/{index.ts, r010-raw-sql-utc-now.ts}`, `.agents/skills/backend-dev-flow/references/rules.md`, `.agents/skills/backend-dev-flow/references/rules/owasp.md`, `.agents/skills/backend-code-review/SKILL.md`, `.agents/skills/backend-security-review/SKILL.md`, and `docs/conventions/testing-policy.md`.
- Requirements checked:
  - AC1–AC17 and AB1–AB4: each has automated test coverage (`AC18` / `AB5` deferred to QA black box per plan N6 because `rateLimiter` skips under `NODE_ENV=test` at `rate.limit.ts:111`).
  - 401/403 tests: verified on all 5 routes (`GET /`, `GET /summary`, `GET /channels`, `POST /report/csv`, `POST /report/print`) using an `is_system: false` token, plus 0 activity log rows on 403 for report routes.
  - Integrity & OWASP (`owasp.md`):
    - Idempotency: n/a (all 5 endpoints are reads; report POSTs write only operational activity log metadata, no stock, money, or business document).
    - Race conditions: not found (`reportRows` wraps `countScope`, `readFgRows`, and `readSummary` in a single `SET TRANSACTION READ ONLY` `RepeatableRead` transaction with `timeout: 55_000`; `SELECTED` stale membership returns 409 tested in AB4).
    - N+1: not found by hand review (`list` and `summary` each run `issuanceChannel.findMany` + 1 grouped `$queryRaw`; `reportRows` runs `issuanceChannel.findMany` + `countScope` + `readFgRows` + `readSummary`; no `await` in a row loop; no statement-count helper in repo per T09).
    - A01–A10 and API1–API10: checked via evidence file, route/controller/service code, and test assertions (A03, A04, API10 n/a; API9 Postman tracked under T18; AC18/AB5 tracked under T20; 50,000-row success path not executed in tests and noted in evidence F4).
  - Security evidence file accuracy: verified test counts (23 + 12 + 22 + 3 = 60), referenced file paths/lines, and `scripts/check-security-quality.ts` required fields (`Scope:`, `Findings:`, `Remediation:`, `Re-review:`, `Status: PASS`, `backend-security-review`).

Limitations:
- Read-only review per prompt instructions: no shell commands, tests, `check:conventions`, `check:arch`, `check:security`, `check:parity`, or `typecheck` were executed, so runtime test passes and gate outputs cited in `docs/reviews/2026-11-16-forecast-sales-analytics-backend-security.md` could not be independently re-run.
- `apps/api/prisma/schema.prisma` `FinishGood` trigram indexes and the contract migration SQL were not opened directly (contract SHA `203b64b76` is locked and reviewed separately).
```

## Dispositions

- src F1 (medium, D10) — accepted. Use `GetPagination` (`apps/api/src/lib/utils/pagination.ts`); `rules/data.md` D10 forbids a hand-made `skip`.
- src F2 (low) — accepted. A `page` past the last row short-circuits to `items: []` with the real `total`; no bound reaches SQL above the row count.
- src F3 (low, G11) — accepted. Extract helpers so each function is ≤ 50 lines.
- src F4 (low, G14) — accepted. `@throws` JSDoc on `list`, `summary`, `reportRows`.
- src F5 (low) — accepted. `﻿` escape; empty channel list handled defensively.
- test F1 (medium, T01) — accepted. The SELECTED test leaves one in-tab FG out and uses a selection order that differs from the sort.
- test F2 (low) — accepted. Assert `maxRequests: 30`, `interval: 60`.
- test F3 (low) — accepted. A 200 test with two of three channels.
- test F4 (low) — accepted. A negative MoM stays numeric in CSV.

Candidate lessons: hand-made `skip` slipped past the worker's own D10 check (the plan rule list named D10); a report test that selects every row cannot prove the selection filter.
