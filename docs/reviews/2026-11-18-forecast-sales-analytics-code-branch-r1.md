# Review — forecast sales analytics — CODE branch r1

Reviewed commit: 6315080c6 (`git diff origin/main...HEAD`, after the track merges and the merge of origin/main 5d6424968)
Reviewer: AGY CLI 1.5.7, model gemini-4-hydrogen-high, effort high, `--mode plan --sandbox`; nine slices
Verdict: REVISE (s1: 1 medium; s7: 1 low; s8: 3 low; s9: 2 medium; s2–s6: APPROVED)
Note: the first launch did not start any reviewer (zsh did not split the slice list; flow §8.1); the rerun through a bash script is this round.

## Slice 1 — reviewer reply

```text
Verdict: REVISE
Summary: [Certain] The migration SQL (`finish_goods` GIN trigram indexes), `forecast.route.ts` mount order before `/:fg_slug`, contract naming/strictness/pagination limits (`D10`, `H01`, `H06`, `H07`), and both security evidence files (`Scope`, `Findings`, `Remediation`, `Re-review`, `Status: PASS`, and all 17 `owasp.md` rows) are compliant. One `medium` resource-consumption defect (`S22`, OWASP API4) exists in the shared contract: `channelCodes` in `sales-analytics.schema.ts` has no `.max()` on its raw `z.string()` before `.split(",")`, leaving JSON report bodies up to 16 MiB able to trigger a multi-million-element array allocation before the 100-code pipe check rejects it.

Findings:
- id: F1
  severity: medium
  rule: S22
  path: packages/shared/src/forecast/sales-analytics/sales-analytics.schema.ts:26-38
  evidence: `channelCodes` defines `z.string("Kode channel harus berupa teks").trim().min(1, "Kode channel wajib diisi").transform((value) => value.split(",").map((code) => code.trim())).pipe(z.array(channelCode)...)` without `.max(...)` on the outer `z.string()`. Rule `S22` (`rules/security.md:363`) requires `.max()` on every string and array in `@erp/shared` request schemas. While `apps/api/src/middleware/sanitizer.ts:5,15` caps `GET` query parameter strings at 2,000 characters, `QuerySalesAnalyticsReportSchema` (`sales-analytics.schema.ts:224`) reuses `channelCodes` inside the JSON body of `POST /report/csv` and `POST /report/print`, where `reportBodyLimit` (`sales-analytics.route.ts:16`) permits up to 16 MiB (`REPORT_MAX_BODY_BYTES`) and `sanitizer.ts` does not bound JSON body string lengths. Scenario: an authenticated `forecast:read` caller sends `{ "scope": "ALL", "query": { "channel_codes": ",".repeat(10_000_000) } }` (under 16 MiB); Zod runs `value.split(",").map(...)` and allocates a ~10M-element string array in memory before `.pipe(z.array(...).max(100))` rejects it.
  fix: Add an explicit `.max(...)` on the raw `z.string()` before `.transform(...)` (for example `.max(SALES_ANALYTICS_MAX_CHANNEL_CODES * 45, "Parameter channel terlalu panjang")`, covering 100 codes of 40 chars plus commas and surrounding whitespace), and add a negative test in `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.test.ts` verifying an oversized `channel_codes` string is rejected.

Coverage:
- Slice diff and target files read in full:
  - `/tmp/forecast-sales-analytics/code-branch-r1-s1.diff` (lines 1–821)
  - `apps/api/prisma/migrations/20261116163028_finish_goods_search_trgm/migration.sql` (lines 1–5: only two `CREATE INDEX ... USING GIN (... gin_trgm_ops)`, no `DROP`; `pg_trgm` confirmed in `apps/api/prisma/migrations/20260708062748_outlet_crud/migration.sql:74`)
  - `apps/api/prisma/schema.prisma` (`FinishGood` lines 421–433, `Unit` lines 355–366, `IssuanceChannel` lines 1852–1866, `FGIssuance` lines 1868–1890)
  - `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.ts` (lines 1–268)
  - `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.test.ts` (lines 1–297)
  - `packages/shared/src/forecast/sales-analytics/index.ts` (line 1)
  - `apps/api/src/modules/application/forecast/forecast.route.ts` (lines 1–183: `/sales-analytics` mounted at line 49 in the static block before `/:fg_slug` at line 169)
  - `docs/reviews/2026-11-16-forecast-sales-analytics-backend-security.md` (lines 1–124)
  - `docs/reviews/2026-11-16-forecast-sales-analytics-frontend-security.md` (lines 1–57)
- Docs, rules, and supporting files checked:
  - `AGENTS.md`, `docs/modules/forecast/sales-analytics/{README,api,data,flow,ui}.md`, `docs/plans/2026-11-16-forecast-sales-analytics.md`, `docs/DESIGN.md` (lines 1–150), `docs/reviews/{2026-11-17-forecast-sales-analytics-code-be-r1,2026-11-18-forecast-sales-analytics-code-be-r2,2026-11-18-forecast-sales-analytics-code-fe-r2}.md`
  - `.agents/skills/backend-dev-flow/references/rules.md`, `rules/api.md`, `rules/security.md`, `rules/owasp.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, `.agents/skills/{backend-code-review,frontend-code-review,backend-security-review,frontend-security-review}/SKILL.md`
  - `apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.route.ts`, `apps/api/src/middleware/sanitizer.ts`, `apps/api/src/lib/utils/pagination.ts`, `packages/shared/src/report/report.schema.ts`, `packages/shared/src/lib/{boundary,period-month}.ts`, `packages/shared/src/types.ts`, `packages/shared/scripts/{check-conventions.ts,conventions/index.ts,conventions/r005-schema-dto.ts}`, `scripts/check-security-quality.ts`
- Integrity & OWASP (`owasp.md`) for this slice:
  - Idempotency: n/a — all five endpoints defined by the contract and route mount are read-only (`GET` list/summary/channels and synchronous `POST` report exports that write no stock, money, or business document).
  - Race conditions: not found in this slice — schema and migration add no mutable state or lock logic; `migration.sql` adds two additive `CREATE INDEX` statements only. (Service-layer read snapshot consistency in `RepeatableRead` belongs to the BE service slice.)
  - N+1: not found in this slice — contract defines single list, summary, channel, and report payloads (`ResponseSalesAnalyticsListSchema`, `ResponseSalesAnalyticsSummarySchema`, `ResponseSalesAnalyticsChannelListSchema`, `ResponseSalesAnalyticsReportSchema`) rather than per-row endpoints; SQL/query execution is outside this slice.
  - A01 Access control / API1 / API5 / API7: not found in this slice — `sales-analytics.route.ts:19-23` puts `requirePerm("forecast:read")` first on all five routes (matching `api.md` and resolving the post-merge check noted in `frontend-security.md` Finding 2); no SSRF URL field in the contract. Tenant isolation: n/a (`S09`).
  - A02 Misconfiguration / API8: not found — `reportBodyLimit` sets 16 MiB (`REPORT_MAX_BODY_BYTES`) on both `POST` report routes (`sales-analytics.route.ts:16,19-20`), matching `api.md:19`.
  - A03 Supply chain: n/a — no `package.json` or lockfile change in this slice.
  - A04 Cryptography: n/a — no secret, password, or token field in `@erp/shared/forecast/sales-analytics/` (`BSEC004`).
  - A05 Injection: not found in this slice — `sort_by` and `sort_order` are `z.enum` whitelists (`sales-analytics.schema.ts:18-19`), and `SalesAnalyticsReportColumnSchema` restricts report columns to `SALES_ANALYTICS_REPORT_COLUMN_KEYS` and `qty_<yyyy>_<mm>` / `mom_<yyyy>_<mm>` (`:194-213`).
  - A06 Insecure design / API6: not found — strict `.strict()` query/request schemas reject extra client keys; `limitReports` (30/min) sits on both report `POST` routes (`sales-analytics.route.ts:15,19-20`).
  - A07 Authentication / API2: not found — mounted under `forecast.route.ts` (`/api/app/forecast`), inheriting `/api/app/*` authentication.
  - A08 Data integrity: n/a for this contract/migration slice (read-only contract; activity logging lives in the controller slice).
  - A09 Logging and alerting: n/a in this slice; security evidence files record the required metadata without secrets.
  - A10 Exceptional conditions: not found — `queryYear`/`queryMonth`/`page`/`take` use `zQueryNumber` (no `z.coerce.*`, `H02`/`R009`), `periodIssues` validates all-or-none/order/24-month span with Indonesian messages, and `ResponseSalesAnalyticsReportSchema` checks period uniqueness, column membership, and `total_row` key parity.
  - API3 Object properties: not found — strict input schemas reject unknown properties (`422` tested in `sales-analytics.schema.test.ts`), and every exported `*Schema` has a matching `*DTO` (`H01`/`R005`).
  - API4 Resource consumption: found `F1` (`medium`, `S22`) — `channelCodes` raw string lacks `.max()` before `.split(",")`. Verified compliant: `take` max 100 (`D10`), `search` max 100, period max 24 months, `selected_ids` max 50,000 items × 150 chars, `channelCode` max 40, `channelCodes` parsed array max 100, and GIN trigram indexes on `finish_goods(name, code)`. (`page` unbounded upper limit was previously accepted in `code-be-r1`/`code-be-r2` via service short-circuiting and is not re-raised.)
  - API9 Inventory: not found in this slice — `/sales-analytics` mounts before `/:fg_slug` in `forecast.route.ts:49`; Postman updates are outside this slice.
  - API10 Third-party APIs: n/a — no outbound API schema or call in this slice.
  - Both security evidence files (`2026-11-16-forecast-sales-analytics-backend-security.md` and `2026-11-16-forecast-sales-analytics-frontend-security.md`) contain all required `check-security-quality.ts` headers (`Scope:`, `Findings:`, `Remediation:`, `Re-review:`, `Status: PASS`, skill names) and complete 17-row `### Coverage (owasp.md)` blocks.

Limitations:
- Per the read-only file-view tool rule, no shell commands were executed (`bun test`, `packages/shared gate`, `apps/api gate`, `check:parity`, `check:security`, `prisma migrate status`, `test:migration`), so runtime test and gate outcomes were not observed directly in this review.
- `apps/api/prisma/schema.prisma` was not read sequentially across all 2,944 lines due to the 150-line per-read rule; only the diff-affected and referenced model sections (`Unit`, `FinishGoodSize`, `FinishGoodCategory`, `FinishGood`, `IssuanceChannel`, `FGIssuance`) plus header lines 1–150 were inspected directly.
- Backend service/controller/test files and frontend feature/route/test files outside Slice 1 (other than `sales-analytics.route.ts` to confirm route gating) belong to Slices 2–9 and were not audited here.
```

## Slice 2 — reviewer reply

```text
Verdict: APPROVED
Summary: [Certain] The merged `sales-analytics` backend production slice (`6315080c6`) satisfies BR1–BR13, D04/D05/D09/D10, S01/S02/S06/S15/S18/S22, and the `@erp/shared` and frontend contracts, and mounts cleanly in `forecast.route.ts` before `/:fg_slug` after the `origin/main` merge. No new high, medium, or low findings were identified beyond the raw `U+FEFF` BOM risk already accepted in `code-be-r2` (`docs/reviews/2026-11-18-forecast-sales-analytics-code-be-r2.md:52`).

Findings:
None.

Coverage:
- Diff and slice files read in full:
  - `/tmp/forecast-sales-analytics/code-branch-r1-s2.diff` (lines 1–578)
  - `apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.schema.ts` (lines 1–2): re-exports `@erp/shared/forecast/sales-analytics/sales-analytics.schema` only (H01).
  - `apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.route.ts` (lines 1–25): `requirePerm("forecast:read")` first on all 5 routes (S01, BR13), `limitReports` 30 req/60s per account (S15) and `reportBodyLimit` 16 MiB (S06) before `validate("json", ...)` on both report POSTs, `validate("query", ...)` on `GET /` and `GET /summary`, `export default` (A01).
  - `apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.controller.ts` (lines 1–43): `getValidated`, `sendSuccess`, `csvResponse`, metadata-only `logActivity(c, "CREATE", ...)` after service success on both report POSTs (S02, S18, S26, H05, A04).
  - `apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.report.service.ts` (lines 1–145): `RepeatableRead` + `SET TRANSACTION READ ONLY` (`timeout: 55_000`), `tx` passed to all helpers (D03/R011), `resolveColumns` (400 outside window), `countScope` + 409 `assertSelectedMembership` + 400 `assertReportSize` before `readFgRows` (S18), `ResponseSalesAnalyticsReportSchema.parse`, `TOTAL ALL FG`/`TOTAL ALL HAMPERS` as last CSV line and `total_row` (BR12), CSV formula escaping on string cells while preserving numeric negative MoM values.
  - `apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.service.ts` (lines 1–333): `resolveWindow` using `@erp/shared/lib/period-month` (BR4, BR5, N7), `resolveChannelIds` returning `null` or 422 on unknown codes (BR6), parameterized `Prisma.sql` / `$queryRaw` with escaped `ILIKE` wildcards and `ANY(...::text[])` (D04, S22), `orderSql` enum whitelist with `sc.name`/`sc.code` tie-breaks (BR10, D05, D10), `GetPagination` with `skip >= count` short-circuit (D10), single-CTE `readFgRows` + TS `buildMonths` MoM (BR1–BR3, BR7, BR9, D09), and `readSummary` tab-scoped monthly totals (BR8).
- Integration, schema, and doc references checked:
  - `apps/api/src/modules/application/forecast/forecast.route.ts` (lines 1–183): `/sales-analytics` mounted at line 49 after main's `/others/*` and `/report/*` routes and before `/:fg_slug` at line 170.
  - `apps/api/src/modules/application/app.routes.ts` (lines 1–35), `apps/api/prisma/schema.prisma` (lines 350–500, 1845–1900; `finish_goods_name_trgm_idx`, `finish_goods_code_trgm_idx`, `FGIssuance`, `IssuanceChannel`), `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.ts` (lines 1–268), `packages/shared/src/lib/period-month.ts` (lines 1–64), `packages/shared/src/report/report.schema.ts` (lines 1–57), `apps/api/src/lib/{table-report.ts,utils/pagination.ts,api.response.ts,activity-logger.ts,validator.ts}`, `apps/api/src/middleware/rate.limit.ts` (lines 1–150), `apps/api/src/modules/application/{forecast/discontinue/material/material.route.ts,inventory/issuance/fg/issuance.controller.ts,inventory/issuance/fg/issuance.service.ts:520-555}`.
  - Frontend contract consumers: `apps/web/src/features/forecast/sales-analytics/{sales-analytics.service.ts,use.sales-analytics-report.ts,sales-analytics-print.ts}`.
  - Governance & prior reviews: `AGENTS.md`, `docs/modules/forecast/sales-analytics/{README,data,flow,api,ui}.md`, `docs/plans/2026-11-16-forecast-sales-analytics.md`, `docs/reviews/{2026-11-17-forecast-sales-analytics-code-be-r1,2026-11-18-forecast-sales-analytics-code-be-r2,2026-11-18-forecast-sales-analytics-code-fe-r2}.md`, `.agents/skills/backend-dev-flow/references/rules.md`, `.agents/skills/backend-dev-flow/references/rules/owasp.md`, `.agents/skills/backend-code-review/SKILL.md`.
- Integrity & OWASP (`owasp.md`):
  - Idempotency: n/a — all five endpoints are read-only (`list`, `summary`, `channels`, `report/csv`, `report/print`); report POSTs write only operational `logActivity` metadata after rendering (S11 applies to stock, money, or document writes).
  - Race conditions: not found — `reportRows` runs `resolveChannelIds`, `countScope`, `readFgRows`, and `readSummary` inside one `RepeatableRead` `SET TRANSACTION READ ONLY` transaction (`sales-analytics.report.service.ts:98-123`), preventing mid-report FG deletion/status change from desynchronizing `countScope` vs `readFgRows` or `rows` vs `total_row`; `list` passes `total` returned by `readFgRows` when not short-circuited (`sales-analytics.service.ts:298-300`).
  - N+1: not found (hand review per T09) — scenario: `list` with `take=100` across 24 months executes `issuanceChannel.findMany` (1 query), `countScope` (1 query), and `readFgRows` (1 CTE query); `reportRows` up to 50,000 FGs executes `issuanceChannel.findMany`, `countScope`, `readFgRows`, and `readSummary` (4 queries total, zero queries inside row loops).
  - A01 Access control / API1 / API5 / API7: not found — all 5 routes require `forecast:read` (`sales-analytics.route.ts:19-23`) under `/api/app` (`authenticate`, `requireActive`); global catalog/issuance read has no row-ownership scope (S05) and no tenant isolation (S09); no user-supplied URL fetch (S21 n/a).
  - A02 Misconfiguration / API8: not found — `reportBodyLimit` enforces 16 MiB (`sales-analytics.route.ts:16`); `reportRows` tx timeout `55_000` sits below the 60s Hono request timeout.
  - A03 Supply chain: n/a — no dependency changes in this slice.
  - A04 Cryptography: n/a — no secret, password, or token logic in this slice.
  - A05 Injection: not found — tagged `Prisma.sql`/`$queryRaw` templates throughout, whitelisted `orderSql`, escaped `ILIKE` pattern (`sales-analytics.service.ts:101-138`), CSV formula prefixing on string cells (`sales-analytics.report.service.ts:125-130`), enum/numeric-only activity log strings (`sales-analytics.controller.ts:28-29`).
  - A06 Insecure design / API6: not found — read-only computation on the server, 24-month cap, 50,000-row report cap, 30/min report rate limit, and 409 `SELECTED` membership verification (`AB4`).
  - A07 Authentication / API2: not found — mounted under `/api/app/forecast` (`app.routes.ts:19,30`) using PASETO `authenticate` + `requireActive`.
  - A08 Data integrity: not found — `logActivity` runs after report service success (S02); no business table mutations (S13, S17, J02 n/a).
  - A09 Logging and alerting: not found — metadata-only `logActivity`; no `console.*` or sensitive data logged. Repo has no automated alerting rule for 5xx/auth failures.
  - A10 Exceptional conditions: not found — throws `ValidationError` (422), `BadRequestError` (400), `ConflictError` (409), `PayloadTooLargeError` (413); `list` short-circuits `skip >= count` before `::bigint` SQL bounds.
  - API3 Object properties: not found — inputs validated via `validate` + `getValidated`; outputs mapped to explicit strict DTOs with no credential fields.
  - API4 Resource consumption: not found — `take` ≤ 100, `channel_codes` ≤ 100, `search` ≤ 100 chars, range ≤ 24 months, `selected_ids` and report rows ≤ 50,000 checked via `countScope` first, 16 MiB `bodyLimit`, 30/min `rateLimiter`, GIN trigram indexes on `finish_goods(name)` and `(code)`. Known repo gap: no PostgreSQL `statement_timeout` (S22), and 50,000-row fan-out is an accepted risk (`README.md:225`).
  - API9 Inventory: not found in this slice — routes mounted under `/api/app/forecast/sales-analytics` (Postman and module docs are handled outside this slice).
  - API10 Third-party APIs: n/a — no outbound HTTP or third-party API calls.

Limitations:
- Per the read-only file-view tool rule, no shell commands were executed (`bun test`, `check:conventions`, `check:arch`, `typecheck`, `check-parity`, `check:security`), so runtime test results and machine gate outputs at `6315080c6` were not directly executed in this review.
- Backend test files (`apps/api/src/test/forecast/sales-analytics/*`), Prisma migration SQL, frontend UI components, and docs/Postman artifacts outside this slice belong to other review slices and were not inspected in this slice.
```

## Slice 3 — reviewer reply

```text
Verdict: APPROVED
Summary: [Certain] Backend test slice 3 (`apps/api/src/test/forecast/sales-analytics/*`) covers AC1–AC17, AB1–AB4, 401/403 (`is_system: false`) across all five endpoints, and T01/T02/T05/T06/T11 with tests that fail on wrong implementations and with no contract drift against `@erp/shared` or `apps/web`. No new high, medium, or low findings were identified (the raw `U+FEFF` BOM disposition from `code-be-r2` remains accepted in `README.md:224`).

Findings:
None.

Coverage:
- Diff and slice files read in full:
  - `/tmp/forecast-sales-analytics/code-branch-r1-s3.diff` (lines 1–928)
  - `apps/api/src/test/forecast/sales-analytics/sales-analytics.fixtures.ts` (lines 1–74): scoped `FSA` prefix cleanup (`cleanupSalesAnalytics`), real Prisma fixtures, single-statement `insertBulkFg`.
  - `apps/api/src/test/forecast/sales-analytics/sales-analytics.service.test.ts` (lines 1–343): AC1–AC13, AC15, `channels`, multi-channel 2-of-3 filtering (`:107-123`), inactive channel inclusion (`:125-133`), 1-decimal rounding (`:181-190`), sort tie-breaks (`:265-273`), `LIKE` `%`/`_` escaping (`:275-284`), row labels (`:310-320`), and huge `page` (`99_999_999_999`, `Number.MAX_SAFE_INTEGER`) bounds (`:322-343`).
  - `apps/api/src/test/forecast/sales-analytics/sales-analytics.routes.test.ts` (lines 1–135): `GET /`, `GET /summary`, `GET /channels` 401/403 (`is_system: false`), 200 schema parsing, and 422 validation (AC5, AC6, AC8, AC14, bad `tab`, `take=101`, partial period, unknown keys, summary disallowed keys).
  - `apps/api/src/test/forecast/sales-analytics/sales-analytics.report.test.ts` (lines 1–309): `reportRows` and `reportCsv` service tests plus `POST /report/csv` and `POST /report/print` route tests covering AC16, AC17, AB1–AB4, default/subset columns, 400 period column outside window, `SELECTED` excluding a 3rd in-tab FG with query sort order (`:104-117`), 409 stale membership (`deleted`, `PENDING`, out-of-tab, unknown, search mismatch), negative MoM unquoted (`:166-176`), CSV formula escaping (`:178-186`), 50,001-row 400 cap (`:189-195, 255-260`), 17 MiB 413 before validation (`:262-267`), and activity log counts/metadata-only checks (`:211, 228, 252, 285, 299-302`).
  - `apps/api/src/test/forecast/sales-analytics/sales-analytics.route-guard.test.ts` (lines 1–37): verifies `limitReports` (`rateLimiter` with `maxRequests: 30`, `interval: 60`) and `requirePerm("forecast:read")` on `/report/csv` and `/report/print` (AB5/AC18 structural guard).
- Requirements, rules, and context files read:
  - `docs/modules/forecast/sales-analytics/{README.md (1–229), api.md (1–75), data.md (1–34), flow.md (1–41)}`
  - `docs/plans/2026-11-16-forecast-sales-analytics.md` (lines 1–175)
  - `docs/reviews/{2026-11-17-forecast-sales-analytics-code-be-r1.md (1–148), 2026-11-18-forecast-sales-analytics-code-be-r2.md (1–54), 2026-11-18-forecast-sales-analytics-code-fe-r2.md (1–44), 2026-11-16-forecast-sales-analytics-backend-security.md (1–124)}`
  - `.agents/skills/backend-dev-flow/references/{rules.md (1–197), rules/testing.md (1–179), rules/owasp.md (1–76)}`, `.agents/skills/backend-code-review/SKILL.md` (1–149), `.agents/skills/backend-testing/SKILL.md` (1–143), `apps/api/scripts/conventions/r010-raw-sql-utc-now.ts` (1–44).
  - Cross-checked implementation and contract: `apps/api/src/modules/application/forecast/sales-analytics/{sales-analytics.route.ts (1–25), sales-analytics.controller.ts (1–43), sales-analytics.service.ts (1–333), sales-analytics.report.service.ts (1–145)}`, `apps/api/src/modules/application/forecast/forecast.route.ts` (1–60), `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.ts` (1–268), `apps/web/src/features/forecast/sales-analytics/sales-analytics.service.ts` (1–36).
- Integrity and OWASP (`owasp.md`) for this slice:
  - Idempotency: n/a — read-only endpoints and tests; no stock, money, or document write.
  - Race conditions: not found — no concurrent write path in tests; `reportRows` uses `RepeatableRead` `SET TRANSACTION READ ONLY` and tests cover stale `SELECTED` 409 (`sales-analytics.report.test.ts:119-138, 245-253`).
  - N+1: not found — hand-reviewed `service.ts` and `report.service.ts` (no query in a row loop); `fixtures.ts:69-74` inserts 50,001 FGs in one SQL statement (`generate_series`).
  - A01 Access control / API1 / API5 / API7: not found — 401 and 403 (`is_system: false`) tested on all 5 routes; `AB4` 409 tested.
  - A02 Misconfiguration / API8: not found — 413 >16 MiB body limit tested before validation (`report.test.ts:262-267`).
  - A03 Supply chain: n/a — no dependency changes in this slice.
  - A04 Cryptography: n/a — tests use `encryptAccess` helper with no hardcoded secrets.
  - A05 Injection: not found — tests verify SQL `LIKE` `%`/`_` escaping, `sort_by=fg_name;DROP` 422, CSV formula escaping with unquoted negative MoM, and metadata-only activity logs.
  - A06 Insecure design / API6: not found — AB1–AB4 tested; `route-guard.test.ts` checks `limitReports` (30/60s); AC18/AB5 deferred to QA black box per plan N6.
  - A07 Authentication / API2: not found — 401 unauthenticated requests tested on all 5 routes.
  - A08 Data integrity: not found — 1 activity log row asserted on CSV/print 200 and 0 rows on 403/422/409.
  - A09 Logging and alerting: not found — activity log metadata verified (`tab=hampers`, no FG codes).
  - A10 Exceptional conditions: not found — tests verify 400, 409, 413, 422, and huge `page` returning empty page instead of 500.
  - API3 Object properties: not found — strict schema parsing and unknown-key 422 rejections verified.
  - API4 Resource consumption: not found — 24/25-month cap, `take=101`, 50,001-row cap, 17 MiB body cap, and 30/60s rate limit guard tested.
  - API9 Inventory: n/a — test files only; Postman and docs records live outside this slice.
  - API10 Third-party APIs: n/a — no outbound HTTP calls.

Limitations:
- Per the read-only file-view tool rule, no shell commands were executed (`bun test`, `check:conventions`, `check:arch`, `check:security`, `check:parity`, `typecheck`), so runtime execution of these tests at `6315080c6` was not observed directly.
- Files outside slice 3 (for example `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.test.ts`, frontend files/tests, Postman collection, and `docs/modules/forecast/sales-analytics/ui.md`) were not inspected in this slice.
```

## Slice 4 — reviewer reply

```text
Verdict: APPROVED
Summary: [Certain] The frontend data, state, report, formatting, print, and label files in slice 4 match the backend routes (`sales-analytics.route.ts` mounted under `/forecast/sales-analytics`), the `@erp/shared` contract, `ui.md`, and `FA02`/`FA04`/`FD02`/`FD10`. No cross-track wire drift (`channel_codes` comma string, period fields, summary query exclusion, report body/columns) or open high/medium defect was found.

Findings:
None.

Coverage:
- Slice diff and target files read in full:
  - `/tmp/forecast-sales-analytics/code-branch-r1-s4.diff` (lines 1–511)
  - `/Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics/apps/web/src/features/forecast/sales-analytics/sales-analytics.service.ts` (lines 1–36)
  - `/Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics/apps/web/src/features/forecast/sales-analytics/sales-analytics.queries.ts` (lines 1–29)
  - `/Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics/apps/web/src/features/forecast/sales-analytics/use.sales-analytics.ts` (lines 1–11)
  - `/Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics/apps/web/src/features/forecast/sales-analytics/sales-analytics-state.ts` (lines 1–30)
  - `/Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics/apps/web/src/features/forecast/sales-analytics/sales-analytics-search.schema.ts` (lines 1–15)
  - `/Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics/apps/web/src/features/forecast/sales-analytics/use.sales-analytics-table-state.ts` (lines 1–89)
  - `/Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics/apps/web/src/features/forecast/sales-analytics/use.sales-analytics-report.ts` (lines 1–85)
  - `/Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics/apps/web/src/features/forecast/sales-analytics/sales-analytics-format.ts` (lines 1–65)
  - `/Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics/apps/web/src/features/forecast/sales-analytics/sales-analytics-print.ts` (lines 1–29)
  - `/Users/mikaeladityan/Documents/projects/mandalika/ERP-FLAMBOYAN-sales-analytics/apps/web/src/features/forecast/sales-analytics/sales-analytics.labels.ts` (lines 1–62)
- Docs, plan, prior reviews, rules, and cross-track references read:
  - `AGENTS.md` (1–436), `docs/DESIGN.md` (1–150), `docs/modules/forecast/sales-analytics/{README.md,api.md,ui.md,flow.md,data.md}`, `docs/plans/2026-11-16-forecast-sales-analytics.md` (1–175)
  - `docs/reviews/2026-11-18-forecast-sales-analytics-code-be-r2.md` (1–54), `docs/reviews/2026-11-18-forecast-sales-analytics-code-fe-r1.md` (1–277), `docs/reviews/2026-11-18-forecast-sales-analytics-code-fe-r2.md` (1–44), `docs/reviews/2026-11-16-forecast-sales-analytics-frontend-security.md` (1–57)
  - `.agents/skills/backend-dev-flow/references/rules.md` (1–197), `.agents/skills/backend-dev-flow/references/rules/owasp.md` (1–76), `.agents/skills/frontend-dev-flow/references/rules.md` (1–140), `.agents/skills/frontend-code-review/SKILL.md` (1–150)
  - Cross-track wire & shared contract: `apps/api/src/modules/application/app.routes.ts` (1–35), `apps/api/src/modules/application/forecast/forecast.route.ts` (1–150), `apps/api/src/modules/application/forecast/sales-analytics/{sales-analytics.route.ts,sales-analytics.controller.ts,sales-analytics.service.ts,sales-analytics.report.service.ts}`, `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.ts` (1–268), `packages/shared/src/report/report.schema.ts` (1–57), `packages/shared/src/lib/{boundary.ts,period-month.ts}`
  - Supporting FE runtime helpers & callers: `apps/web/src/lib/{api.ts,query.ts}`, `apps/web/src/lib/utils/{index.ts,print-report.ts,print-host.ts}`, `apps/web/src/shared/hooks.ts`, `apps/web/src/hooks/{use-table-report-actions.ts,use-table-report-selection.ts}`, `apps/web/src/features/auth/auth.schema.ts`, `apps/web/src/app/(application)/forecast/sales-analytics.tsx`, `apps/web/src/features/forecast/sales-analytics/components/{index.tsx,columns.tsx,filter-row.tsx}`, `apps/web/src/components/ui/table/data.tsx`
- Requirements checked:
  - Cross-track wire parity (`FA02`, `FD02`): `BASE = "/forecast/sales-analytics"` with `/api/app` prefix in `api.ts` matches `app.routes.ts` (`/forecast`) + `forecast.route.ts` (`/sales-analytics`) + `sales-analytics.route.ts` (`/`, `/summary`, `/channels`, `/report/csv`, `/report/print`); `list` sends `QuerySalesAnalyticsInput` (`channel_codes` comma string, integer period fields); `summary` uses `toSummaryQuery` to send only `tab`, `start_year`, `start_month`, `end_year`, `end_month`, `channel_codes` (matching `QuerySalesAnalyticsSummarySchema.strict()`); `exportReportCsv` and `report` send `RequestSalesAnalyticsReportDTO` via `checked(body)` preserving `channel_codes` as a comma string on the wire while validating against `RequestSalesAnalyticsReportSchema`, and `report` parses response with `ResponseSalesAnalyticsReportSchema.parse(...)`.
  - Query keys, `staleTime`, and hooks (`FA04`, `FA06`, `FD04`, `FD10`): `SALES_ANALYTICS_KEY = "forecast.sales-analytics"`; `list` and `summary` use `skipToken` on `null` and set `staleTime: 30_000` per `ui.md:86-88`; `summary` query key excludes `search`, `sort_by`, `sort_order`, `page`, `take` (`BR8`); `use.sales-analytics.ts` exposes read-only `useQuery` hooks and `use.sales-analytics-report.ts` exposes `useActionSalesAnalyticsReport` (`useAction*`) without importing `components/`.
  - URL state, column mapping, formatting, print, and labels (`FD04`, `FD08`, `FU02`, `FU07`, `FU08`, `FS03`): `parseSalesAnalyticsSearch` validates via `QuerySalesAnalyticsSchema` and restores comma-joined `channel_codes`; `useSalesAnalyticsTableState` uses `useDebouncedUrlInput`, resets `page: 1` on tab/search/period/channel/sort/pageSize changes, clears `searchInput` before `patch` in `resetFilters`, and builds `selectionQuery` without `sort_*`/`page`/`take`; `toReportColumnKeys` maps `product`, `total_quantity`, and `period_<yyyy>_<m>` to `SalesAnalyticsReportColumnSchema` keys; `sales-analytics-format.ts` uses `@/lib/utils` and `@erp/shared/lib/period-month` (`BR5`, `BR7`); `sales-analytics-print.ts` parses `ResponseSalesAnalyticsReportSchema` and delegates to `renderCanonicalPrintHtml` (`escapeHtml`).
- OWASP coverage (`owasp.md`):
  - Idempotency (`S11`, `T08`, `FS10`): n/a — read-only module and read-only report POSTs; no `idempotency_key` mutation in contract; `useActionTableReport` keeps a single-flight `busy` ref.
  - Race conditions (`D12–D14`, `T07`): n/a for DB writes; concurrent report clicks hit `busy` ref in `useActionTableReport`, and `resetFilters` clears `searchInput` before `patch` to avoid pending debounce restore.
  - N+1 (`D09`, `T09`, `FD06`, `FQ07`): not found — checked `sales-analytics.service.ts`, `sales-analytics.queries.ts`, and `use.sales-analytics.ts`; single `apiFetch` / `apiFetchBlob` call per action, `summary` key excludes `search`/`sort_*`/`page`/`take`, no per-row request loops.
  - A01 Access control / API1 / API5 / API7 (`S01`, `S05`, `S14`, `S20`, `S21`, `FS01`, `FS04`): not found in slice — all 5 service endpoints map to backend routes guarded by `requirePerm("forecast:read")` in `sales-analytics.route.ts:19-23`; no user-supplied URL fetch or `next` redirect in slice; tenant isolation n/a (`S09`).
  - A02 Misconfiguration / API8 (`S06`, `S07`, `S24`, `FS07`, `FS08`): n/a — no server/CORS/header/transport config touched (known repo-wide `apps/web` CSP gap noted in `owasp.md`).
  - A03 Supply chain (`S08`, `G15`): n/a — no dependency or `package.json`/lockfile changes.
  - A04 Cryptography (`S04`, `S25`, `FS02`): not found — no token, cookie, secret, or Web Storage access in the 10 slice files.
  - A05 Injection (`D04`, `D05`, `S18`, `S26`, `FS03`): not found — `sales-analytics-print.ts` delegates HTML rendering to `renderCanonicalPrintHtml`, which escapes all values with `escapeHtml`; no `dangerouslySetInnerHTML`, `eval`, or raw SQL in slice.
  - A06 Insecure design / API6 (`T11`, `S10`, `S12–S14`): not found in slice — frontend computes no quantities, MoM, or server totals (`resolvePeriodChange` only bounds picker range to 1–24 months per `BR5`); backend enforces 30/min `rateLimiter` (`S15`) and 50,000-row cap (`S18`).
  - A07 Authentication / API2 (`S15`, `S20`, `S25`, `FS02`): n/a — no login, refresh, or session handling modified.
  - A08 Data integrity (`S02`, `S13`, `S16`, `S17`, `J02`): n/a — read-only FE layer; no mutations or inbound callbacks.
  - A09 Logging and alerting (`S02`, `S03`, `S26`): n/a — no `console.*` or logging calls in slice; report activity logs are written by `sales-analytics.controller.ts`.
  - A10 Exceptional conditions (`E01–E05`, `C03`, `FS06`): not found — `sales-analytics.service.ts` lets `ApiClientError` throw without swallowing; `useActionTableReport` surfaces `error.message` via `errorAtom` with no stack trace.
  - API3 Object properties (`H02`, `H04`, `S10`, `FS09`): not found — all wire DTOs/schemas come from `@erp/shared`; `buildSalesAnalyticsReportRequest` and `sales-analytics.service.ts` validate request/print-response payloads against shared schemas; no client-owned role, status, owner, or totals sent.
  - API4 Resource consumption (`S06`, `S15`, `S18`, `S22`, `D10`, `C05`): not found — `parseSalesAnalyticsSearch` enforces `take` 1–100 and 24-month cap via `QuerySalesAnalyticsSchema`, `useDebouncedUrlInput` debounces search by 500 ms, and `useActionTableReport` enforces single-flight; backend enforces 16 MiB body limit, 50,000-row cap, and 30/min rate limit.
  - API9 Inventory (`S24`): n/a — backend route inventory and Postman collection are outside this FE slice.
  - API10 Third-party APIs (`S23`, `C04`): n/a — no third-party API calls.

Limitations:
- Per the read-only tool rule, no shell commands were executed: Vitest (`test:logic`, `test:ui`), TypeScript `typecheck`, `check:conventions`, `check:arch`, `verify-greps.ts`, `check:parity`, `check:security`, and live API integration tests were not run in this session.
- Accepted dispositions from `docs/reviews/2026-11-16-forecast-sales-analytics-frontend-security.md`, `code-be-r2.md`, and `code-fe-r2.md` (such as `checked(body)` preserving `channel_codes` as a comma string and `renderCanonicalPrintHtml` numbering `total_row`) were not re-raised.
- Files outside slice 4 (such as the route test/logic test files and remaining FE components not read in full, e.g., `components/index.tsx:151-183` and `lib/utils/print-report.ts:151-431`) were not reviewed in this slice.
```

## Slice 5 — reviewer reply

```text
Verdict: APPROVED
Summary: [Certain] The Sales Analytics route and all nine frontend components match `ui.md` (including the Ekspor popover with `Baris Terpilih` and the documented display-only footer grand total exception), `DESIGN.md` (`DS-F02`, `DS-B02`, `DS-G02`, `DS-G03`, `DS-G06`, `DS-W05`), `FU*` rules, and `FS03` HTML escaping with no integration defects against the merged backend routes and `@erp/shared` contract. No high, medium, or low findings remain open.

Findings:
None.

Coverage:
- Diff and slice files read in full:
  - `/tmp/forecast-sales-analytics/code-branch-r1-s5.diff` (lines 1-682)
  - `apps/web/src/app/(application)/forecast/sales-analytics.tsx` (lines 1-29)
  - `apps/web/src/features/forecast/sales-analytics/components/channel-filter.tsx` (lines 1-47)
  - `apps/web/src/features/forecast/sales-analytics/components/columns.tsx` (lines 1-101)
  - `apps/web/src/features/forecast/sales-analytics/components/empty-states.tsx` (lines 1-25)
  - `apps/web/src/features/forecast/sales-analytics/components/filter-row.tsx` (lines 1-97)
  - `apps/web/src/features/forecast/sales-analytics/components/index.tsx` (lines 1-183)
  - `apps/web/src/features/forecast/sales-analytics/components/mom-indicator.tsx` (lines 1-27)
  - `apps/web/src/features/forecast/sales-analytics/components/report-actions.tsx` (lines 1-34)
  - `apps/web/src/features/forecast/sales-analytics/components/toolbar.tsx` (lines 1-28)
  - `apps/web/src/features/forecast/sales-analytics/components/total-cards.tsx` (lines 1-51)
- Specs, reviews, contract, rules, and integrated supporting files checked:
  - `docs/modules/forecast/sales-analytics/{README.md,ui.md,api.md}`, `docs/plans/2026-11-16-forecast-sales-analytics.md`, `docs/reviews/{2026-11-18-forecast-sales-analytics-code-fe-r1.md,2026-11-18-forecast-sales-analytics-code-fe-r2.md,2026-11-16-forecast-sales-analytics-frontend-security.md}`
  - `AGENTS.md`, `docs/DESIGN.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, `.agents/skills/frontend-code-review/SKILL.md`, `.agents/skills/backend-dev-flow/references/rules/owasp.md`
  - `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.ts`, `packages/shared/src/lib/period-month.ts`, `apps/api/src/modules/application/forecast/sales-analytics/{sales-analytics.route.ts,sales-analytics.report.service.ts}`
  - `apps/web/src/features/forecast/sales-analytics/{sales-analytics.labels.ts,sales-analytics-format.ts,sales-analytics-print.ts,use.sales-analytics-report.ts,use.sales-analytics-table-state.ts,sales-analytics.queries.ts,sales-analytics.service.ts,sales-analytics-search.schema.ts,sales-analytics-state.ts,use.sales-analytics.ts}`
  - `apps/web/src/components/ui/table/{list-report-toolbar.tsx,data.tsx,data-table-grid.tsx,sortable.tsx}`, `apps/web/src/components/ui/form/{multi.select.tsx,month-picker.tsx}`, `apps/web/src/components/auth/can.tsx`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/lib/utils/print-report.ts`, `apps/web/src/hooks/{use-table-report-selection.ts,use-table-report-actions.ts}`
  - `apps/web/src/test/forecast/sales-analytics/components/{sales-analytics-page.test.tsx,sales-analytics-columns.test.tsx}`
- Requirements verified:
  - `ui.md` floorplan order (`DS-F02`), `TotalCards` below `FilterRow`, Ekspor popover with `Baris Terpilih` (`selectedReports`) + `Semua Hasil Filter` (`allReports`) (`DS-B02`), unhideable `product` identifier column first after selection (`DS-G02`), right-aligned numeric headers/cells with `w-full` and `tabular-nums` (`DS-G03`, `DS-T02`), `meta.label` on all renderer headers (`FU09`), distinct empty/error states naming `FG` (`DS-G06`, `DS-W05`, `FU04`), semantic tokens and shadcn primitives (`FU01`, `FU02`, `DS-N01`–`DS-N05`, `DS-C01`–`DS-C08`), accessible labels/trend wording (`FU05`, `DS-A03`, `DS-A05`), Indonesian copy (`FU08`, `DS-W02`), `<= 400` lines per component (`FA08`), `requirePermission(forecast.read)` + `<Can>` + `sidebar.config.ts` (`FS01`), and `renderCanonicalPrintHtml` `escapeHtml` (`FS03`).
- Coverage (`owasp.md`):
  - Idempotency: n/a: read-only screen and read-only report POSTs (`/report/csv`, `/report/print`); no mutation or `idempotency_key` in the contract (`FS10`). Single-flight `busy` ref in `useActionTableReport` plus `disabled={isPending}` in `report-actions.tsx:16,19,29` prevent duplicate concurrent triggers.
  - Race conditions: n/a for DB writes (read-only view); checked client UI scenarios: `useTableReportSelection` (`use-table-report-selection.ts:9`) resets selection synchronously when `selectionQuery` fingerprint changes so `SELECTED` cannot submit stale `fg_slug` IDs after a filter change, and `resetFilters` clears debounced search input before patching URL (`use.sales-analytics-table-state.ts:75`).
  - N+1: not found: checked `sales-analytics.tsx:23-26` (`Promise.all` prefetch for `list` and `summary`) and `components/index.tsx:29-31` (three top-level queries `list`, `summary`, `channels`; zero per-row or loop API calls, `FD06`).
  - A01 Access control / API1 / API5 / API7: not found: `sales-analytics.tsx:28` (`beforeLoad` `requirePermission(context.store, PERMISSIONS.forecast.read)`), `report-actions.tsx:15,28` (`<Can perm={PERMISSIONS.forecast.read}>`), `sidebar.config.ts:186`, and merged `sales-analytics.route.ts:19-23` (`requirePerm("forecast:read")` on all 5 endpoints). No `next` redirect or user-supplied URL fetch. Tenant isolation: n/a (`S09`).
  - A02 Misconfiguration / API8: n/a: slice adds no server/CORS/header/body-limit config (repo-wide `apps/web` CSP gap noted under `FS08`).
  - A03 Supply chain: n/a: no `package.json` or lockfile changes in this slice.
  - A04 Cryptography: n/a: no token, cookie, secret, or Web Storage access in slice files.
  - A05 Injection: not found: no `dangerouslySetInnerHTML`, `eval`, or `new Function` in slice files; print flow (`use.sales-analytics-report.ts:77` -> `sales-analytics-print.ts:22` -> `print-report.ts:36-64,231-253`) passes title, subtitle, column labels, cell values, total row, and `preparedBy` through `escapeHtml` (`FS03`).
  - A06 Insecure design / API6: not found: read-only UI sends filter query, column keys, and `fg_slug` IDs only (`components/index.tsx:51-57`); display-only `grandTotal` in `columns.tsx:27,98` is an accepted exception recorded in `ui.md:71-72` and `2026-11-16-forecast-sales-analytics-frontend-security.md:6,11`.
  - A07 Authentication / API2: n/a: uses existing `(application)` shell guard and `apiFetch` auth bridge unchanged.
  - A08 Data integrity: n/a: read-only screen; CSV downloads originate from backend `Blob`.
  - A09 Logging and alerting: n/a: no `console.*` or token/body logging in slice files.
  - A10 Exceptional conditions: not found: `sales-analytics.tsx:24-25` catches prefetch errors so `TotalCards` (`total-cards.tsx:22-28`), `ListBody` (`components/index.tsx:169-179`), and `FilterRow` (`filter-row.tsx:79-86`) render generic Indonesian error states with retry buttons and no stack traces (`FS06`).
  - API3 Object properties: not found: all DTOs imported from `@erp/shared`; no client-owned owner, role, status, or computed totals sent to the API (`FS09`).
  - API4 Resource consumption: not found: `FilterRow` caps `MonthPicker` at `latestClosedPeriod()` (`filter-row.tsx:33`), `resolvePeriodChange` enforces `<= 24` months (`filter-row.tsx:62,74`), `validateSearch` enforces `take <= 100`, and backend enforces `50,000`-row cap, `16 MiB` body limit, and `30/min` rate limit (`sales-analytics.route.ts:15-16`).
  - API9 Inventory: n/a: backend route inventory and Postman collection belong to other slices.
  - API10 Third-party APIs: n/a: no third-party API calls in slice.

Limitations:
- Per the review tool rule, no shell commands were run: TypeScript typecheck, Vitest (`test:logic`, `test:ui`), convention/archunit gates, `verify-greps.ts`, `check:parity`, `check:security`, and browser rendering were not executed in this session.
- `apps/web/src/routeTree.gen.ts` and the remaining slices of branch `6315080c6` were outside this slice's target list.
```

## Slice 6 — reviewer reply

```text
Verdict: APPROVED
Summary: [Certain] The routing, sidebar wiring (`sidebar.config.ts`, `routeTree.gen.ts`), `sidebar.permissions.test.ts` caller update, and the five route/sidebar/search/query/service test files satisfy `FS01`, `FD04`, `FD10`, `FQ01`, `FQ03`, `FQ04`, `FQ07`, `ui.md`, and the merged backend contract with zero findings. Post-merge verification confirms all three frontend permission layers and all five backend `sales-analytics.route.ts` handlers enforce `forecast:read`.

Findings:
None.

Coverage:
- Slice diff and target files checked:
  - `/tmp/forecast-sales-analytics/code-branch-r1-s6.diff` (lines 1–607)
  - `apps/web/src/components/layout/sidebar.config.ts` (lines 1–821): `"Sales Analytics"` item (`url: "/forecast/sales-analytics"`, `icon: BarChart3`, `perm: PERMISSIONS.forecast.read`) placed in `PPIC` → `Forecast FG` after `"Forecast Others"` (lines 181–187); `"sales-analytics"` added to `BLOCKED_SUBMODULES` (line 676) so `/forecast` is inactive on `/forecast/sales-analytics`.
  - `apps/web/src/routeTree.gen.ts` (lines 1–150, 550–660, 1100–1150, 1630–1750): generated entries add only `/(application)/forecast/sales-analytics`.
  - `apps/web/src/test/layout/sidebar.permissions.test.ts` (lines 1–705): line 127 updates the expected `Forecast FG` children list to `["Forecast", "Forecast Others", "Sales Analytics", "Resep (BOM)"]` without weakening other assertions.
  - `apps/web/src/test/forecast/sales-analytics/route-guard.test.ts` (lines 1–61): verifies `Route.options.beforeLoad` allows `PERMISSIONS.forecast.read`, does not redirect before user load (`null`), and redirects a user without `forecast:read` to `"/"`, plus `Route.options.validateSearch` defaults (`FQ04`, `FS01`, `FD04`).
  - `apps/web/src/test/forecast/sales-analytics/sidebar.test.ts` (lines 1–41): verifies single `"Sales Analytics"` sidebar entry, `PERMISSIONS.forecast.read` gate, placement after `"Forecast Others"`, `filterSidebarGroups` visibility, and `isPathActive` behavior (`FS01`, `FQ04`).
  - `apps/web/src/test/forecast/sales-analytics/sales-analytics-search.test.ts` (lines 1–95): verifies `parseSalesAnalyticsSearch` defaults, valid params, numeric strings, `channel_codes` comma-string normalization, partial/inverted/>24-month period rejection, invalid `tab`/`sort_by`/`take`/unknown param rejection, `toListQuery`, and `toSelectionQuery` (`FD04`).
  - `apps/web/src/test/forecast/sales-analytics/sales-analytics.queries.test.ts` (lines 1–82): mocks only `sales-analytics.service` (`FQ03`), verifies `SALES_ANALYTICS_KEY` nesting, `list` key dimensions, `summary` key invariance to `search`/`sort_*`/`page`/`take` (BR8), `summary` service payload, `staleTime: 30_000` (`FD04`, `ui.md:88`), and `skipToken` gating (`FD10`).
  - `apps/web/src/test/forecast/sales-analytics/sales-analytics.service.test.ts` (lines 1–145): mocks only `@/lib/api` (`FQ03`), asserts exact `apiFetch`/`apiFetchBlob` calls (`FQ07`), error bubbling (`FD03`), `channel_codes` comma-string preservation in CSV/print requests, strict query rejection before network calls, and `total_row` validation on print responses.
- Specs, rules, and integrated BE/FE context checked: `AGENTS.md`, `docs/DESIGN.md` (lines 1–150), `docs/modules/forecast/sales-analytics/{README.md,ui.md,api.md}`, `docs/plans/2026-11-16-forecast-sales-analytics.md` (lines 1–150), `docs/reviews/2026-11-18-forecast-sales-analytics-code-{fe-r1,fe-r2,be-r2}.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, `.agents/skills/frontend-code-review/SKILL.md`, `.agents/skills/backend-dev-flow/references/rules/owasp.md`, `apps/web/src/app/(application)/forecast/sales-analytics.tsx`, `apps/web/src/features/forecast/sales-analytics/{sales-analytics-search.schema.ts,sales-analytics-state.ts,use.sales-analytics-table-state.ts,sales-analytics.queries.ts,sales-analytics.service.ts,use.sales-analytics.ts}`, `apps/web/src/features/forecast/sales-analytics/components/{index.tsx,report-actions.tsx}`, `apps/web/src/features/auth/require-permission.ts`, `apps/web/src/components/layout/{sidebar-nav.tsx,navigation-target.ts}`, `apps/web/src/lib/{api.ts,ssr.ts}`, `apps/web/src/shared/permissions.ts`, `apps/web/vitest.logic.config.ts`, `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.ts`, `packages/shared/src/lib/boundary.ts`, `packages/shared/src/rbac/permissions.ts`, `apps/api/src/modules/application/forecast/{forecast.route.ts,sales-analytics/sales-analytics.route.ts,sales-analytics/sales-analytics.controller.ts}`.
- `owasp.md` coverage (branch slice 6):
  - Idempotency (`FS10`): n/a — read-only route, navigation, and read/report transport; no `idempotency_key` mutation.
  - Race conditions: n/a — no database writes or client write races in routing/sidebar/test files.
  - N+1 (`FD06`, `FQ07`): not found — checked `sales-analytics.tsx` (`Promise.all` for `list` and `summary`), `sales-analytics.queries.test.ts` (summary key omits `search`/`sort_*`/`page`/`take`), and `sales-analytics.service.test.ts` (exact single `apiFetch`/`apiFetchBlob` call per operation).
  - A01 Access control / API1 / API5 / API7 (`S01`, `FS01`, `FS04`): not found — route guard (`sales-analytics.tsx:22`), `<Can>` (`report-actions.tsx:15,28`), sidebar `perm` (`sidebar.config.ts:186`), and backend `requirePerm("forecast:read")` (`sales-analytics.route.ts:19-23`, mounted before `/:fg_slug` at `forecast.route.ts:49`) all enforce `forecast:read`; no `next` redirect or outbound user-URL fetch; tenant isolation n/a (`S09`).
  - A02 Misconfiguration / API8 (`FS07`, `FS08`): n/a — no transport/CORS/header config changed in this slice (existing repo-wide gap: `apps/web` sets no CSP/security headers per `FS08`).
  - A03 Supply chain: n/a — no dependency or lockfile changes.
  - A04 Cryptography (`FS02`): n/a — no token, cookie, or Web Storage handling in this slice.
  - A05 Injection (`FS03`): not found — URL search is strictly validated by `QuerySalesAnalyticsSchema`; no `dangerouslySetInnerHTML`, raw HTML, or SQL in slice files.
  - A06 Insecure design / API6: not found — read-only route/navigation; `toSelectionQuery` and `sales-analytics.service.test.ts` enforce filter-only queries without client totals/authority.
  - A07 Authentication / API2: n/a — uses existing `(application)` shell guard and `apiFetch` auth bridge unchanged.
  - A08 Data integrity: n/a — read-only routing, sidebar config, and unit tests.
  - A09 Logging and alerting: n/a — no logging added in slice; report activity logging resides in `sales-analytics.controller.ts`.
  - A10 Exceptional conditions (`FS06`): not found — `sales-analytics.service.test.ts:71-75` verifies errors bubble without swallowing; no stack trace rendering in this slice.
  - API3 Object properties (`FS09`): not found — `sales-analytics-search.test.ts` and `sales-analytics.service.test.ts` enforce strict query schemas and `total_row` presence on report responses.
  - API4 Resource consumption (`D10`, `S15`, `S18`): not found — URL search enforces `take <= 100` and ≤ 24 months (`sales-analytics-search.test.ts:52-62`), matching backend `rateLimiter` (30/min) and 16 MiB `bodyLimit` (`sales-analytics.route.ts:15-20`).
  - API9 Inventory: n/a — Postman/OpenAPI inventory is outside this slice.
  - API10 Third-party APIs: n/a — no third-party API calls.

Limitations:
- Per the read-only file-view tool rule, no shell commands were executed; Vitest (`test:logic`, `test:ui`), TypeScript typecheck, `check:conventions`, `check:arch`, `vite build`, `check:parity`, and `check:security` were not run directly in this session.
- `apps/web/src/routeTree.gen.ts` was read in targeted line ranges covering every diff hunk (lines 1–150, 550–660, 1100–1150, 1630–1750) rather than unchanged middle sections; `docs/plans/2026-11-16-forecast-sales-analytics.md` lines 151–175 and `apps/web/src/features/forecast/sales-analytics/components/index.tsx` lines 151–183 were not read in this session.
```

## Slice 7 — reviewer reply

```text
Verdict: APPROVED
Summary: [Certain] The eight frontend test files in slice 7 (`use.sales-analytics-report.test.tsx`, `use.sales-analytics-table-state.test.tsx`, `use.sales-analytics.test.tsx`, `sales-analytics-format.test.ts`, `sales-analytics-print.test.ts`, `sales-analytics-columns.test.tsx`, `sales-analytics-page.test.tsx`, and `sales-analytics.fixtures.ts`) comply with `FQ01`, `FQ02`, and `FQ03`, mock only the boundary below each layer under test, and fail on wrong implementations of formatting, 24-month period clamping, XSS print escaping, summary-vs-page footer totals, permission gating, and report payloads. One low-severity coverage gap remains (`setTab("hampers")` is not exercised in `use.sales-analytics-table-state.test.tsx`).

Findings:
- id: F1
  severity: low
  rule: FQ01
  path: apps/web/src/test/forecast/sales-analytics/use.sales-analytics-table-state.test.tsx:76-83
  evidence: The `setTab` test only calls `result.current.setTab("all")` and asserts `{ ...base, tab: undefined, page: 1 }`; switching to `"hampers"` in `apps/web/src/features/forecast/sales-analytics/use.sales-analytics-table-state.ts:69` (`tab === "all" ? undefined : tab`) is not tested in `use.sales-analytics-table-state.test.tsx`, so a regression that always wrote `tab: undefined` would still pass the hook unit test (`sales-analytics-page.test.tsx:60-66` mocks `useSalesAnalyticsTableState`).
  fix: Add an assertion in `use.sales-analytics-table-state.test.tsx` calling `result.current.setTab("hampers")` from `tab: "all"` and asserting `lastSearch()` equals `{ ...base, tab: "hampers", page: 1 }`.

Coverage:
- Diff and slice files read in full:
  - `/tmp/forecast-sales-analytics/code-branch-r1-s7.diff` (lines 1–1104)
  - `apps/web/src/test/forecast/sales-analytics/use.sales-analytics-report.test.tsx` (lines 1–203)
  - `apps/web/src/test/forecast/sales-analytics/use.sales-analytics-table-state.test.tsx` (lines 1–207)
  - `apps/web/src/test/forecast/sales-analytics/use.sales-analytics.test.tsx` (lines 1–80)
  - `apps/web/src/test/forecast/sales-analytics/sales-analytics-format.test.ts` (lines 1–112)
  - `apps/web/src/test/forecast/sales-analytics/sales-analytics-print.test.ts` (lines 1–58)
  - `apps/web/src/test/forecast/sales-analytics/components/sales-analytics-columns.test.tsx` (lines 1–121)
  - `apps/web/src/test/forecast/sales-analytics/components/sales-analytics-page.test.tsx` (lines 1–175)
  - `apps/web/src/test/forecast/sales-analytics/components/sales-analytics.fixtures.ts` (lines 1–100)
- Production targets, docs, and rules checked:
  - `AGENTS.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, `.agents/skills/frontend-code-review/SKILL.md`, `.agents/skills/frontend-testing/SKILL.md`, `.agents/skills/backend-dev-flow/references/rules.md`, `.agents/skills/backend-dev-flow/references/rules/owasp.md`, `docs/DESIGN.md` (lines 1–150)
  - `docs/modules/forecast/sales-analytics/README.md`, `docs/modules/forecast/sales-analytics/ui.md`, `docs/plans/2026-11-16-forecast-sales-analytics.md`, `docs/reviews/2026-11-18-forecast-sales-analytics-code-fe-r2.md`, `docs/reviews/2026-11-18-forecast-sales-analytics-code-be-r2.md`
  - Production code and contract: `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.ts`, `apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.report.service.ts`, `apps/web/src/features/forecast/sales-analytics/{use.sales-analytics-report.ts,use.sales-analytics-table-state.ts,use.sales-analytics.ts,sales-analytics-format.ts,sales-analytics-print.ts,sales-analytics.service.ts,sales-analytics.queries.ts,sales-analytics-state.ts,sales-analytics-search.schema.ts,sales-analytics.labels.ts}`, `apps/web/src/features/forecast/sales-analytics/components/{columns.tsx,index.tsx,toolbar.tsx,report-actions.tsx,mom-indicator.tsx,filter-row.tsx,total-cards.tsx}`, `apps/web/src/app/(application)/forecast/sales-analytics.tsx`, `apps/web/src/hooks/{use-table-report-actions.ts,use-table-report-selection.ts}`, `apps/web/src/shared/hooks.ts`, `apps/web/src/lib/utils/print-report.ts`, `apps/web/src/test/forecast/sales-analytics/sales-analytics.queries.test.ts`
- Rule and scenario checks:
  - `FQ01`: Unit tests cover pure helpers (`sales-analytics-format.test.ts`, `sales-analytics-print.test.ts`) and hooks (`use.sales-analytics.test.tsx`, `use.sales-analytics-table-state.test.tsx`, `use.sales-analytics-report.test.tsx`), with fresh `QueryClient` and `createStore()` per test.
  - `FQ02`: Component tests (`sales-analytics-columns.test.tsx`, `sales-analytics-page.test.tsx`) focus on behavior risks: permission gating (`PERMISSIONS.forecast.read` vs `[]`), empty/no-period/error states with retries, `ALL` vs `SELECTED` report dispatch, DS-G02 unhideable `Produk` column, AC13 sort callbacks, and AC15 summary-backed footer.
  - `FQ03`: Hook tests mock only `sales-analytics.service` / `@tanstack/react-router` / `downloadTableReportCsv` / `printTableReportInHost`; page tests mock only the feature hook modules (`use.sales-analytics*`) and render real `DataTable`, `TooltipProvider`, `Alert`, `Button`, `Card`, and `Can`.
  - `owasp.md`:
    - Idempotency: n/a (read-only screen and read-only `POST /report/{csv,print}` endpoints; no state-changing mutation or `idempotency_key` in the contract).
    - Race conditions: checked debounce-vs-reset scenario (`use.sales-analytics-table-state.test.tsx:182-194`: `setSearch("aurora")` immediately followed by `resetFilters()` clears pending debounced navigation after 600 ms so stale search text is not committed) and double-click guard via `useActionTableReport` (`use.sales-analytics-report.ts:73`, `use-table-report-actions.ts:24-35`).
    - N+1: not found in this slice; scenario checked (`use.sales-analytics.test.tsx:31-47,60-68` and `sales-analytics-page.test.tsx:119-144` verify one `list` call per page, one `summary` call without `search`/`sort_by`/`page`/`take`, and one `report` / `exportReportCsv` call per action).
    - A01 Access control / API1 / API5 / API7: not found (`sales-analytics-page.test.tsx:146-155` checks `Export hasil filter`, `Print hasil filter`, and `CSV Terpilih` are hidden when `permissions: []`).
    - A02 Misconfiguration / API8: n/a (slice contains test and fixture files only).
    - A03 Supply chain: n/a (no dependency or lockfile changes in this slice).
    - A04 Cryptography: n/a (no token, cookie, or secret handling in this slice).
    - A05 Injection: not found (`sales-analytics-print.test.ts:46-53` tests `<script>alert(1)</script>` escaping to `&lt;script&gt;alert(1)&lt;/script&gt;` under `FS03`).
    - A06 Insecure design / API6: not found (`sales-analytics-columns.test.tsx:91-100`, `sales-analytics-print.test.ts:21-29`, and `sales-analytics-page.test.tsx:68-77` verify totals and MoM come from server `summary` / `total_row`, not client page sums).
    - A07 Authentication / API2: n/a (no auth flow under test in this slice).
    - A08 Data integrity: not found (`sales-analytics-print.test.ts:55-57` checks invalid report payloads are rejected by `ResponseSalesAnalyticsReportSchema.parse`).
    - A09 Logging and alerting: n/a (no logging changes in this slice).
    - A10 Exceptional conditions: not found (`use.sales-analytics-report.test.tsx:190-202` and `sales-analytics-page.test.tsx:109-117,157-174` check error states and `errorAtom` handling without stack trace leakage).
    - API3 Object properties: n/a (strict shared Zod contracts validated in `packages/shared` and `use.sales-analytics-report.test.tsx`).
    - API4 Resource consumption: not found (`use.sales-analytics-report.test.tsx:190-202` verifies the 50,000-row cap error surfaces cleanly via `errorAtom`; `sales-analytics-format.test.ts:89-107` verifies 24-month max span clamping).
    - API9 Inventory: n/a (test slice only).
    - API10 Third-party APIs: n/a (no external API calls in this slice).

Limitations:
- Per the read-only file-view tool rule, no shell commands were executed (`vitest`, `bun run --cwd apps/web gate`, `test:ui`, `typecheck`, `check:conventions`, `check:arch`, `check:security`), so runtime execution of these tests on commit `6315080c6` was not observed directly.
- Other test files outside slice 7 (`sales-analytics-search.test.ts`, `route-guard.test.ts`, `sidebar.test.ts`, `sales-analytics.service.test.ts`) were not opened in full in this slice.
```

## Slice 8 — reviewer reply

```text
Verdict: APPROVED
Summary: [Certain] The slice 8 documentation and plan records match the merged backend, shared contract, and frontend implementation across paths, endpoints, permissions, error codes, report columns, accepted risks, and post-merge PRD/table-reports rows, with zero high or medium findings. Three low-severity documentation/ledger nits are noted below.

Findings:
- id: F1
  severity: low
  rule: -
  path: docs/modules/forecast/sales-analytics/README.md:144
  evidence: AC15 `Covered by` lists `apps/web/src/test/forecast/sales-analytics/components/sales-analytics-page.test.tsx`, which does not assert footer totals or paging (`1-175`), whereas the frontend AC15 footer test (`fills the footer from the summary, not from the page rows (AC15)`) lives in `apps/web/src/test/forecast/sales-analytics/components/sales-analytics-columns.test.tsx:91-100`.
  fix: Replace `sales-analytics-page.test.tsx` with `apps/web/src/test/forecast/sales-analytics/components/sales-analytics-columns.test.tsx` in the AC15 `Covered by` cell.
- id: F2
  severity: low
  rule: -
  path: docs/plans/2026-11-16-forecast-sales-analytics.md:170
  evidence: The `T18` ledger row records `Commit in → out` as `c5312a783 → records commit`, leaving the placeholder instead of the actual commit SHA `cbd844ba7` shown as `Commit in` on the next row (`O7 merge main`, line 171: `cbd844ba7 → 5d6424968`).
  fix: Update `c5312a783 → records commit` to `c5312a783 → cbd844ba7` when recording the QA/finish ledger rows.
- id: F3
  severity: low
  rule: -
  path: docs/modules/table-reports.md:80
  evidence: While lines 23 and 94 add `Sales Analytics` (`/forecast/sales-analytics`) to `table-reports.md`, line 80 still states `contains 24 POST requests`, which does not reflect the added Discontinue (`line 25`) and Sales Analytics (`docs/plans/2026-11-16-forecast-sales-analytics.md:170`, 5 requests) Postman entries.
  fix: Update the Postman request count/description in `docs/modules/table-reports.md:80` to reflect the current datasets.

Coverage:
- Diff and target files read in full:
  - `/tmp/forecast-sales-analytics/code-branch-r1-s8.diff` (lines 1–755)
  - `AGENTS.md` (lines 1–436), `docs/ai-development-flow.md` (lines 1–150, 301–525, §7), `docs/DESIGN.md` (lines 1–150, 451–750)
  - `.agents/skills/backend-dev-flow/references/rules.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, `.agents/skills/backend-code-review/SKILL.md`, `.agents/skills/frontend-code-review/SKILL.md`, `.agents/skills/backend-dev-flow/references/rules/owasp.md`
  - `docs/modules/forecast/sales-analytics/README.md` (lines 1–229), `api.md` (1–75), `data.md` (1–34), `flow.md` (1–41), `ui.md` (1–121)
  - `docs/modules/forecast/README.md` (1–89), `docs/modules/table-reports.md` (1–155), `docs/prd/README.md` (1–107), `docs/plans/2026-11-16-forecast-sales-analytics.md` (1–175)
  - Prior gate records: `docs/reviews/2026-11-18-forecast-sales-analytics-code-be-r2.md`, `2026-11-18-forecast-sales-analytics-code-fe-r2.md`, `2026-11-16-forecast-sales-analytics-backend-security.md`, `2026-11-16-forecast-sales-analytics-frontend-security.md`
- Cross-checked merged implementation and tests for doc/AC consistency:
  - Backend & shared contract: `apps/api/prisma/migrations/20261116163028_finish_goods_search_trgm/migration.sql`, `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.ts`, `apps/api/src/modules/application/forecast/forecast.route.ts`, `apps/api/src/modules/application/forecast/sales-analytics/{sales-analytics.route.ts,sales-analytics.controller.ts,sales-analytics.service.ts,sales-analytics.report.service.ts}`, `apps/api/src/lib/{table-report.ts,errors.ts}`, `apps/api/src/middleware/rate.limit.ts`
  - Backend tests: `apps/api/src/test/forecast/sales-analytics/{sales-analytics.service.test.ts,sales-analytics.routes.test.ts,sales-analytics.report.test.ts,sales-analytics.route-guard.test.ts}`
  - Frontend & tests: `apps/web/src/app/(application)/forecast/sales-analytics.tsx`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/features/forecast/sales-analytics/{sales-analytics.queries.ts,sales-analytics.labels.ts,sales-analytics-search.schema.ts,sales-analytics-state.ts,use.sales-analytics-table-state.ts}`, `apps/web/src/features/forecast/sales-analytics/components/{index.tsx,columns.tsx,filter-row.tsx,total-cards.tsx,toolbar.tsx,report-actions.tsx,channel-filter.tsx,empty-states.tsx}`, `apps/web/src/test/forecast/sales-analytics/components/{sales-analytics-columns.test.tsx,sales-analytics-page.test.tsx}`
- ### Coverage (owasp.md)
  - Idempotency: n/a — slice 8 edits only Markdown documentation and plan records; the documented feature is read-only (with metadata activity logs on report POSTs).
  - Race conditions: n/a — docs-only diff; `flow.md`, `api.md`, and `sales-analytics.report.service.ts:98-123` consistently document `RepeatableRead` + `READ ONLY` snapshots and 409 membership checks.
  - N+1: n/a — docs-only diff; `data.md:32` and `sales-analytics.service.ts` consistently document grouped SQL queries without per-row loops.
  - A01 Access control / API1 / API5 / API7: not found — checked `README.md:85-87`, `api.md:10-16`, `ui.md:74-82`, `table-reports.md:23`, `sales-analytics.route.ts:19-23`, and `sales-analytics.tsx:22`; all consistently specify and enforce `forecast:read`. Tenant isolation: n/a (`S09`).
  - A02 Misconfiguration / API8: not found — `api.md:19,69` matches `sales-analytics.route.ts:16` (`bodyLimit` 16 MiB, 413 `PAYLOAD_TOO_LARGE`).
  - A03 Supply chain: n/a — no dependency or lockfile changes in this slice.
  - A04 Cryptography: n/a — no secret, token, or password handling in this slice.
  - A05 Injection: not found — `api.md:29,47-55`, `data.md:31`, and `README.md:159` match `sales-analytics.service.ts:101,104-138` (parameterized `Prisma.sql`, enum sort map) and `sales-analytics.report.service.ts:125-130` (CSV formula escaping).
  - A06 Insecure design / API6: not found — `README.md:155-161` and `api.md:60-69` match the implemented abuse controls and rate limit (`30/min` via `limitReports`).
  - A07 Authentication / API2: n/a — no authentication code touched; `README.md:147,157` matches the 401 tests in `sales-analytics.routes.test.ts:31-35` and `sales-analytics.report.test.ts:201-205`.
  - A08 Data integrity: n/a — docs-only slice; `api.md:57` matches `sales-analytics.controller.ts:34,41` (`logActivity` after service success).
  - A09 Logging and alerting: not found — `api.md:57` and `flow.md:41` accurately document metadata-only activity logging (`sales-analytics.controller.ts:28-29`).
  - A10 Exceptional conditions: not found — `api.md:62-69` error status codes and `code` strings (`VALIDATION_ERROR`, `BAD_REQUEST`, `RATE_LIMIT_EXCEEDED`, `CONFLICT`, `PAYLOAD_TOO_LARGE`) match `apps/api/src/lib/errors.ts`, `table-report.ts`, and `rate.limit.ts:163`.
  - API3 Object properties: not found — `api.md:23-45` matches `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.ts` strict schemas and mapped DTO fields.
  - API4 Resource consumption: not found — `README.md:132,139,169-171` and `api.md:26-31,66-69` match the 24-month cap, `take` 1–100, 50,000-row cap, 16 MiB body limit, 30/min rate limit, and GIN trigram migration.
  - API9 Inventory: not found — `docs/prd/README.md:78`, `docs/modules/forecast/README.md:27`, `docs/modules/table-reports.md:23,94`, and `docs/modules/forecast/sales-analytics/api.md` are updated and consistent with the merged endpoints.
  - API10 Third-party APIs: n/a — no outbound third-party API calls.

Limitations:
- Per the read-only file-view tool rule, no shell commands were run (`bun run check:parity`, `postman:validate`, `backend-verify`, `frontend-verify`, `check:security`, or test suites).
- `apps/api/docs/postman/erp-flamboyan.postman_collection.json` and `docs/qa/2026-11-16-forecast-sales-analytics.md` (outside slice 8; T20–T23 follow this review) were not read.
- Other files outside slice 8 (`packages/shared` schema tests and remaining FE unit tests) were not inspected in full.
```

## Slice 9 — reviewer reply

```text
Verdict: REVISE
Summary: [Certain] Two of the five new Postman requests (`List` and `Summary`) send empty-string query parameters (`search=` and `channel_codes=`) that fail the `@erp/shared` Zod `.min(1)` validation with HTTP 422 on the backend. The route definitions, shared schemas, frontend service, and the remaining three Postman requests (`Channels`, `Report CSV`, `Report print`) match the contract and module docs with only additions to the Postman collection.

Findings:
- id: F1
  severity: medium
  rule: H03
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:8161,8192-8195
  evidence: The Postman `List` request defines `"raw": "{{base_url}}/api/app/forecast/sales-analytics?tab=all&start_year=2026&start_month=4&end_year=2026&end_month=10&search=&sort_by=total_quantity&sort_order=desc&page=1&take=25"` with an active query entry `{ "key": "search", "value": "" }` (no `"disabled": true`). Hono parses `?search=` as `search: ""`, `apps/api/src/lib/validator.ts:12-16` passes `c.req.query()` straight to `QuerySalesAnalyticsSchema.safeParse`, and `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.ts:20` requires `z.string().trim().min(1, "Pencarian tidak boleh kosong").max(100, ...).optional()`, so running `List` as-is returns 422 `VALIDATION_ERROR`.
  fix: Either remove `search=` from `url.raw` and mark the `search` query item `"disabled": true` (or remove it from `url.query`), or provide a non-empty example search term.
- id: F2
  severity: medium
  rule: H03
  path: apps/api/docs/postman/erp-flamboyan.postman_collection.json:8228,8244-8247
  evidence: The Postman `Summary` request defines `"raw": "{{base_url}}/api/app/forecast/sales-analytics/summary?tab=all&channel_codes="` with an active query entry `{ "key": "channel_codes", "value": "" }` (no `"disabled": true`). Hono parses `?channel_codes=` as `channel_codes: ""`, and `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.ts:26-38` validates `channel_codes` with `.trim().min(1, "Kode channel wajib diisi")`, so running `Summary` as-is returns 422 `VALIDATION_ERROR`.
  fix: Remove `channel_codes=` from `url.raw` and mark the `channel_codes` query item `"disabled": true` (or remove it from `url.query`), or provide a valid non-empty example channel code.

Coverage:
- Diff and slice files read in full:
  - `/tmp/forecast-sales-analytics/code-branch-r1-s9.diff` (lines 1–572): verified Postman collection diff contains only additions under `Forecast` → `Sales Analytics` (diff lines 1–225).
  - `apps/api/docs/postman/erp-flamboyan.postman_collection.json` (lines 7850–8380): checked all 5 requests (`List`, `Summary`, `Channels`, `Report CSV`, `Report print`) against routes, query/body schemas, and `forecast:read` descriptions.
  - `apps/api/src/modules/application/forecast/sales-analytics/sales-analytics.route.ts` (lines 1–25) and `apps/api/src/modules/application/forecast/forecast.route.ts` (lines 1–150): verified mount at `/sales-analytics` before `/:fg_slug`, `requirePerm("forecast:read")` on all 5 routes, `rateLimiter` (30/60s) and `bodyLimit` (`REPORT_MAX_BODY_BYTES`) on both report POSTs, and `validate(...)` bindings.
  - `apps/web/src/features/forecast/sales-analytics/sales-analytics.service.ts` (lines 1–36) and supporting `apps/web/src/lib/api.ts` (lines 1–150), `apps/web/src/features/forecast/sales-analytics/sales-analytics.queries.ts` (lines 1–29), `apps/web/src/features/forecast/sales-analytics/sales-analytics-state.ts` (lines 1–30), `apps/web/src/features/forecast/sales-analytics/sales-analytics-search.schema.ts` (lines 1–15): verified endpoints, HTTP methods, `searchParams`, `checked(body)` preserving comma-string `channel_codes` on POST, explicit DTO return types, and Zod parsing of `/report/print` response.
  - `packages/shared/src/forecast/sales-analytics/sales-analytics.schema.ts` (lines 1–268), `packages/shared/src/lib/boundary.ts` (lines 1–66), `packages/shared/src/report/report.schema.ts` (lines 1–57), `packages/shared/src/enums.ts` (lines 1–254), `packages/shared/src/rbac/permissions.ts` (lines 1–150): verified strict query/response schemas, `zQueryNumber` usage, `channelCodes` and `periodIssues` constraints, report columns/limits, and `forecast:read` permission key.
- Docs, rules, and prior reviews checked:
  - `AGENTS.md` (lines 1–369), `.agents/skills/backend-dev-flow/references/rules.md` (lines 1–197), `.agents/skills/frontend-dev-flow/references/rules.md` (lines 1–140), `.agents/skills/backend-code-review/SKILL.md` (lines 1–149), `.agents/skills/frontend-code-review/SKILL.md` (lines 1–150), `.agents/skills/backend-dev-flow/references/rules/owasp.md` (lines 1–76), `docs/DESIGN.md` (lines 1–150).
  - `docs/modules/forecast/sales-analytics/{README.md,api.md,flow.md,ui.md}`, `docs/plans/2026-11-16-forecast-sales-analytics.md`, `docs/reviews/2026-11-18-forecast-sales-analytics-code-be-r2.md`, `docs/reviews/2026-11-18-forecast-sales-analytics-code-fe-r2.md`.
- Integrity & OWASP (`owasp.md`) check on this slice:
  - Idempotency (`S11`, `T08`, `FS10`): n/a (read-only analytics and report generation endpoints; no stock, money, or document write).
  - Race conditions (`D12–D14`, `T07`): n/a in this slice (routes/schemas/FE service/Postman only; no concurrent state transition or DB write in slice).
  - N+1 (`D09`, `T09`, `FD06`, `FQ07`): not found in FE service (`sales-analytics.service.ts` exposes single batch calls for `list`, `summary`, `channels`, `exportReportCsv`, `report` with no per-row requests); BE SQL queries sit outside this slice (`code-be-r2`).
  - A01 Access control / API1 / API5 / API7 (`S01`, `S05`, `S20`, `S21`): not found (`requirePerm("forecast:read")` first on all 5 routes in `sales-analytics.route.ts:19-23`; no outbound user-supplied URLs).
  - A02 Misconfiguration / API8 (`S06`, `S24`): not found (`reportBodyLimit` set to `REPORT_MAX_BODY_BYTES` on both POST routes).
  - A03 Supply chain (`S08`, `G15`): n/a (no dependency changes in slice).
  - A04 Cryptography (`S04`, `S25`, `FS02`): n/a (no credential/token storage or crypto changes in slice).
  - A05 Injection (`D04`, `D05`, `S18`, `FS03`): not found (`sort_by` and `sort_order` restricted to enum whitelists in `sales-analytics.schema.ts:18-19`; report columns constrained by `SalesAnalyticsReportColumnSchema` and `ResponseSalesAnalyticsReportSchema`).
  - A06 Insecure design / API6 (`S15`, `T11`): not found (`limitReports` rate-limits both report POSTs at 30/min per account at `sales-analytics.route.ts:15`).
  - A07 Authentication / API2 (`S15`, `S20`): n/a (uses existing `/api/app/*` PASETO auth middleware).
  - A08 Data integrity (`S02`): not found in slice (`sales-analytics.controller.ts:34,41` logs activity on report POSTs, verified while checking route handlers).
  - A09 Logging / alerting (`S03`, `S26`): not found (no sensitive data logged in slice files).
  - A10 Exceptional conditions (`E01–E05`): not found (`reportBodyLimit` throws `PayloadTooLargeError` at `sales-analytics.route.ts:16`; FE service lets `ApiClientError` surface without swallowing).
  - API3 Object properties (`H02`, `H04`): not found (`validate("json"|"query", ...)` used on parameterized routes; strict response schemas with no credential fields).
  - API4 Resource consumption (`S06`, `S15`, `S18`, `S22`, `D10`): not found (`take` max 100, `search` max 100, `channel_codes` max 100 codes x 40 chars, period max 24 months, `selected_ids` max 50,000 slugs x 150 chars, body 16 MiB, 30 req/min limiter).
  - API9 Inventory (`S24`): **found** (F1 and F2 in `erp-flamboyan.postman_collection.json` `List` and `Summary` requests fail route validation with 422 due to empty `search=` and `channel_codes=` params).
  - API10 Third-party APIs (`S23`, `C04`): n/a (no third-party API calls).

Limitations:
- Per the read-only file-view tool rule, no shell commands or tests were executed (`bun run --cwd apps/api postman:validate`, `bun test`, `vitest`, `typecheck`, `check:conventions`, `check:arch`, `check:security`, `check-parity`), and no live HTTP requests were sent through Postman against the API server.
- Only the files of slice 9 and directly related supporting files were inspected in this review; BE service/SQL internals and FE UI components were already reviewed in `code-be-r2` and `code-fe-r2` and were not re-audited.
```

## Dispositions

- s1 F1 (medium, S22) — accepted. The outer `channel_codes` string gets a `.max()` before the transform (fix dispatch, contract owner `be` in solo mode after the lock; additive, no wire change for valid input).
- s9 F1, F2 (medium, H03) — accepted, fixed by the orchestrator (records owner): the empty `search` and `channel_codes` query items are disabled and left out of `url.raw`. `postman:validate` ✓.
- s7 F1 (low) — accepted. A `setTab("hampers")` assertion (fix dispatch).
- s8 F1 (low) — accepted. AC15 Covered-by names `components/sales-analytics-columns.test.tsx`.
- s8 F2 (low) — accepted. The T18 ledger row names `cbd844ba7`.
- s8 F3 (low) — accepted. `table-reports.md` no longer states a fixed request count.

Candidate lessons: a launcher loop over a quoted word list in zsh starts nothing (flow §8.1 already names arrays; it recurred twice in this run); a Postman example with an empty query value fails a `.min(1)` query schema.
