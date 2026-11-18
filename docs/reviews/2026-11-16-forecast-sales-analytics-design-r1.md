# Review — forecast sales analytics — DESIGN r1

Reviewed commit: 0394cba86
Reviewer: AGY CLI 1.5.7, model gemini-4-hydrogen-high, effort high, `--mode plan --sandbox`
Author: Claude Code (claude-opus-5-5)
Verdict: REVISE (1 high, 5 medium, 1 low)
Fix commit: 77300b6e6

## Reviewer reply

```text
Verdict: REVISE
Summary: The design is clear and consistent across BR1–BR13 and AC1–AC17, and every `api.md` endpoint is consumed in `ui.md`. However, six high/medium issues need revision before planning: a 50,000-row schema cap contradiction for the `TOTAL ALL` print row, a non-standard pagination envelope, a 422 vs 400 status conflict on dynamic report columns, `DS-F02`/`DS-B02`/`DS-W05` layout violations in `ui.md`, missing search trigram indexes under `D02`/`S22`, and omitted `logActivity`/rate-limit/auth coverage for report POSTs and auxiliary endpoints.

Findings:
- id: F1
  severity: high
  rule: H01, H06, S18
  path: docs/modules/forecast/sales-analytics/api.md:42, 59; docs/modules/forecast/sales-analytics/flow.md:37-38; packages/shared/src/report/report.schema.ts:4, 40-49
  evidence: `packages/shared/src/report/report.schema.ts:40-49` marks `ResponseTableReportSchema` `.strict()`, caps both `rows` and `total` at `REPORT_MAX_ROWS` (50,000), and enforces `report.total === report.rows.length`. `api.md:42, 59` and `flow.md:37-38` check `assertReportSize` (`<= 50,000` FG rows via `apps/api/src/lib/table-report.ts:4-6`) and then append the `TOTAL ALL` row; at 50,000 FG rows (or 50,000 `selected_ids` allowed by `createReportRequestSchema`), `rows.length` becomes 50,001 and fails `ResponseTableReportSchema.safeParse`. Additionally, because `ResponseTableReportSchema` is `.strict()`, `report/print` cannot return `ResponseTableReportSchema` plus `periods` directly—it must use `.safeExtend(...)`.
  fix: Extend `ResponseTableReportSchema` with `.safeExtend({ periods: ... })` (as in `packages/shared/src/inventory/issuance/fg/issuance.schema.ts:121`), and either put `TOTAL ALL` in a dedicated `summary_row` field on the print schema (appending the footer row only in CSV output) or enforce `count + 1 <= REPORT_MAX_ROWS` (49,999 FG rows + 1 `TOTAL ALL` row, and cap `selected_ids` accordingly) consistently in `api.md`, `flow.md`, and `README.md`.

- id: F2
  severity: medium
  rule: D10, FD02, FD10
  path: docs/modules/forecast/sales-analytics/api.md:39; docs/modules/forecast/sales-analytics/ui.md:58; packages/shared/src/types.ts:1-7
  evidence: `D10` and `FD02` require paged lists to return `PaginatedResponse<ResponseXDTO, QueryXDTO>` (`{ items, total, page, take, query }`, matching `ResponseForecastListSchema` in `packages/shared/src/forecast/forecast.schema.ts:154-161`). `api.md:39` specifies `data[]`, `periods[]`, and `meta (page, take, total)` without `items` or `query`, and `ui.md:58` consumes `meta.total, page, take`.
  fix: Change `api.md:39` and `ui.md:58` to the `PaginatedResponse` shape (`items[]`, `total`, `page`, `take`, `query`) plus `periods[]`.

- id: F3
  severity: medium
  rule: H01
  path: docs/modules/forecast/sales-analytics/api.md:48-50, 57; docs/modules/table-reports.md:136; docs/modules/forecast/sales-analytics/ui.md:53, 62
  evidence: `api.md:50, 57` cites `docs/modules/table-reports.md` and states a report `columns` key outside the declared set gets `422 VALIDATION_ERROR`, whereas `docs/modules/table-reports.md:136` specifies `400` for unavailable expanded period columns (as implemented in `apps/api/src/modules/application/inventory/issuance/fg/issuance.service.ts:510` when `query` omits explicit dates and the service resolves the default window). Also, `ui.md:53, 62` and `api.md:39` include `unit_name`, whereas `api.md:48` omits `unit_name` from fixed report columns and does not specify whether `mom_<yyyy>_<mm>` cells in `report/print` and `report/csv` are formatted strings or raw numbers/null.
  fix: Align dynamic period-column errors with `table-reports.md:136` (`400` for `qty_YYYY_MM`/`mom_YYYY_MM` outside the resolved period, `422` for malformed/unknown static keys) or document how Zod checks the default window at validation time; clarify `unit_name` and `mom_*` cell types/formatting in `api.md:48-50`.

- id: F4
  severity: medium
  rule: FU10, DS-F02, DS-B02, DS-W05
  path: docs/modules/forecast/sales-analytics/ui.md:35-44, 59-60, 106; docs/DESIGN.md:557-560, 626-633, 695-696
  evidence: (1) `DS-F02` (`docs/DESIGN.md:557-558`) requires list reports top-to-bottom as title, optional tabs, filter row, table; `ui.md:38-41` places the `TOTAL ALL MoM FG` cards above the filter row (`Dari Bulan | Sampai Bulan | Channel`) that controls them. (2) `DS-B02` (`docs/DESIGN.md:627-633`) requires export actions in the table toolbar on the right, selected-row actions next to the selection count, and distinct labels for selected vs filtered scopes; `ui.md:37, 59-60` places `Export | Print` in the page header and omits toolbar placement/counts for `CSV Terpilih`. (3) `ui.md:106` search/filter empty state lacks a headline and `Reset filter` action required by `DS-W05` (`docs/DESIGN.md:695-696`).
  fix: Move the filter row above the `TOTAL ALL` cards (or record a `DS-F02` exception), move `Export`, `Print`, and `CSV Terpilih` with selection count and scope labels into the table toolbar per `DS-B02`, and add a headline + `Reset filter` action to the search/filter empty state per `DS-W05`.

- id: F5
  severity: medium
  rule: D02, S22
  path: docs/modules/forecast/sales-analytics/data.md:30; docs/modules/forecast/sales-analytics/api.md:28; apps/api/prisma/schema.prisma:385-431
  evidence: `D02` and `S22` require an index (GIN trigram for `contains`) for every free-text search. `api.md:28` adds case-insensitive substring `search` on `finish_goods` `name` or `code`, but `apps/api/prisma/schema.prisma:385-431` has no index on `finish_goods.name` and no `gin_trgm_ops` index on `name` or `code` (unlike `raw_materials` at `schema.prisma:886-887`). `data.md:30` declares "No new table, column, or index" while checking only `[deleted_at]` and `[is_others, deleted_at]`.
  fix: Either plan a migration adding `gin_trgm_ops` indexes on `finish_goods(name)` and `finish_goods(code)` and update `data.md:30` and `README.md` SOP decisions, or document the explicit `D02`/`S22` rationale if `finish_goods` row count makes sequential scan acceptable.

- id: F6
  severity: medium
  rule: S02, S15, S18, T02
  path: docs/modules/forecast/sales-analytics/README.md:28, 122, 146, 156, 161-171; docs/modules/forecast/sales-analytics/flow.md:3, 35-39
  evidence: (1) `S02` (`conv:R002`), `S18`, and `docs/modules/table-reports.md:3, 125` require `logActivity` on every POST handler including `/report/csv` and `/report/print`, whereas `README.md:28` ("Writes nothing") and `flow.md:3, 35-39` omit `logActivity`. (2) `S15` requires rate limiting on export endpoints, which is absent from `README.md` SOP decisions and `api.md`. (3) `BR13`, `AC17`, and `AB1` (`README.md:122, 146, 156`) only name "list, CSV, or print", omitting `/summary` and `/channels` even though `api.md:13-14` gates them with `forecast:read` and `T02` requires 401/403 tests on every endpoint.
  fix: Document `logActivity` on both report POSTs in `flow.md` and `README.md`, record `S15` rate limiting on exports in `SOP decisions`/`api.md`, and include `/summary` and `/channels` in `BR13`, `AC17`, and `AB1`.

- id: F7
  severity: low
  rule: -
  path: docs/modules/forecast/sales-analytics/README.md:208-210, 214; docs/modules/forecast/sales-analytics/data.md:30; docs/modules/forecast/sales-analytics/ui.md:12, 19-20, 60, 62
  evidence: (1) `README.md:208` leaves an unresolved ASSUMPTION claiming FG issuance uses default 25 / max 100 (`QueryFGIssuanceSchema` at `packages/shared/src/inventory/issuance/fg/issuance.schema.ts:45` uses `default(10).max(500)`), and `README.md:209` claims FG issuance searches FG name or code (`issuance.service.ts:159-160` searches `fg.name` only). (2) `README.md:214` still says `Next: SA writes the ui.md requirements` despite `ui.md`–`flow.md` already existing. (3) `README.md:210` and `ui.md:12, 19-20` refer to sidebar group `Forecast` instead of `PPIC → Forecast FG` (`apps/web/src/components/layout/sidebar.config.ts:156-193`). (4) `data.md:30` cites `schema.prisma:1883-1884` for `fg_issuances` indexes, which are at `1884-1885`. (5) `FinishGood.category_id` and `unit_id` are nullable (`schema.prisma:392-394`), so `category_name` and `unit_name` nullability/fallback should be noted in `api.md:39` and `ui.md:62`, and `ui.md:60` should name `/report/csv` instead of `same endpoints` for `CSV Terpilih`.
  fix: Update the stale Clarifications/Ready lines in `README.md`, fix the sidebar path and `CSV Terpilih` endpoint label in `ui.md`, fix the `1884-1885` line citation in `data.md`, and state nullability for `category_name` and `unit_name`.

Coverage:
- Module docs checked: `docs/modules/forecast/sales-analytics/{README.md,ui.md,api.md,data.md,flow.md}` (BR1–BR13, AC1–AC17 math & testability, AB1–AB4, Clarifications, Consumer rule, Permission matrix, Screen flow, Elements, SOP decisions).
- Project & rule docs checked: `AGENTS.md`, `docs/product-context.md`, `docs/DESIGN.md`, `docs/modules/README.md`, `docs/modules/forecast/README.md`, `docs/modules/forecast/fg-safety-stock/README.md`, `docs/modules/table-reports.md`, `.agents/skills/backend-dev-flow/references/rules.md`, `.agents/skills/backend-dev-flow/references/rules/owasp.md`, `.agents/skills/frontend-dev-flow/references/rules.md`, `.agents/skills/module-documentation/SKILL.md`.
- Source files checked: `apps/api/prisma/schema.prisma`, `apps/api/src/modules/application/inventory/issuance/internal/issuance-period.shared.ts`, `apps/api/src/lib/table-report.ts`, `apps/api/src/lib/validator.ts`, `apps/api/src/lib/api.response.ts`, `apps/api/src/lib/utils/pagination.ts`, `apps/api/src/modules/application/inventory/issuance/channel/channel.route.ts`, `apps/api/src/modules/application/inventory/issuance/fg/{issuance.route.ts,issuance.service.ts}`, `apps/api/src/modules/application/inventory/fg/fg.controller.ts`, `apps/api/src/modules/application/forecast/{forecast.route.ts,forecast.controller.ts}`, `apps/api/src/modules/application/forecast/internal/{forecast.read.shared.ts,forecast.types.shared.ts}`, `apps/api/src/lib/planning/settings.bootstrap.engine.ts`, `packages/shared/src/{index.ts,types.ts,enums.ts}`, `packages/shared/src/rbac/permissions.ts`, `packages/shared/src/report/report.schema.ts`, `packages/shared/src/lib/period-month.ts`, `packages/shared/src/inventory/issuance/fg/issuance.schema.ts`, `packages/shared/src/forecast/forecast.schema.ts`, `apps/web/src/components/layout/sidebar.config.ts`, `apps/web/src/components/ui/form/multi.select.tsx`.
- Coverage (owasp.md):
  - Idempotency: n/a — read-only module (`GET` reads and stateless `POST /report/csv`, `/report/print`; no stock, money, or document writes).
  - Race conditions: not found — checked `flow.md:35-39` and `data.md:30-33`; no writes or state transitions (`table-reports.md:121` specifies `REPEATABLE READ` for report consistency).
  - N+1: not found — checked `data.md:31`, `flow.md:18`, `api.md:12-16` (single grouped SQL query per request; separate `/summary` query).
  - A01 Access control / API1 / API5 / API7: found — `BR13`/`AC17`/`AB1` omit `/summary` and `/channels` (F6), though `api.md:12-16` and `ui.md:67-73` gate all 5 endpoints with `forecast:read`. Scope S05/S09 n/a (global FG catalog); SSRF n/a (no outbound URLs).
  - A02 Misconfiguration / API8: not found — checked `api.md:19`, `README.md:167` (`16 MiB` `bodyLimit` on report POSTs; no debug routes).
  - A03 Supply chain: n/a — design introduces no new dependencies.
  - A04 Cryptography: n/a — no credentials, tokens, or secrets added.
  - A05 Injection: found — sort whitelist and CSV escaping are specified (`api.md:29-30, 50`, `README.md:119, 121`), but dynamic report column status conflicts with `table-reports.md:136` (`422` vs `400`, F3).
  - A06 Insecure design / API6: found — `AB1–AB4` cover auth, range/page/row cap, sort/column injection, and `SELECTED` scope, but `TOTAL ALL` row conflicts with `REPORT_MAX_ROWS` (F1) and `S15` export rate limiting is omitted (F6).
  - A07 Authentication / API2: not found — checked `api.md:12-16` and `README.md:146, 156` (all routes under `/api/app/*`, `401` without valid PASETO token).
  - A08 Data integrity: found — no domain writes, but `POST /report/csv` and `/report/print` omit `logActivity` (`S02`, `S18`, `table-reports.md:3`, F6).
  - A09 Logging and alerting: found — `logActivity` omitted on report POSTs (F6); checked `README.md:185` (no personal data or secrets logged/in URLs).
  - A10 Exceptional conditions: not found — checked `api.md:53-61` and `ui.md:108` (`AppError` 400/401/403/409/413/422; Indonesian retry error UI).
  - API3 Object properties: found — `.strict()` query and mapped DTOs specified, but list response breaks `PaginatedResponse<T, Q>` (F2) and `report/print` misstates `.strict()` `ResponseTableReportSchema` extension (F1).
  - API4 Resource consumption: found — `24`-month cap, `take <= 100`, `16 MiB` bodyLimit, and `50,000` cap specified, but `finish_goods` lacks trigram indexes for `search` (F5), `S15` export rate limit is omitted (F6), and `TOTAL ALL` breaks the 50,000-row cap (F1).
  - API9 Inventory: not found — checked `api.md:5-6`, `forecast.route.ts:42-47, 167`, `docs/modules/forecast/README.md:25` (static route mounted before `/:fg_slug`; `table-reports.md` & Postman updates happen at implementation/finish).
  - API10 Third-party APIs: n/a — no outbound or third-party API calls.

Limitations:
- Legacy ERP source files under `../erp` cited in `README.md:32-50` are outside the active workspaces and were not read, so legacy line numbers and behavior claims could not be directly verified.
- Shell commands were prohibited by review rules, so git commit `0394cba86` diff and automated gates were not executed.
```

## Dispositions

- F1 (high) — accepted. `ResponseTableReportSchema` is strict and caps `rows` at 50,000 with `total === rows.length` (`packages/shared/src/report/report.schema.ts:40-49`). The print response is now `.safeExtend({ periods, total_row })`; TOTAL ALL leaves `rows`. CSV writes it as the last line. BR12, api.md, flow.md updated.
- F2 (medium) — accepted. The list response is `PaginatedResponse` (`packages/shared/src/types.ts:1-7`) plus `periods`. api.md and ui.md updated.
- F3 (medium) — accepted. A period column outside the resolved window gets 400 (`docs/modules/table-reports.md` → Errors); an unknown static key 422. `unit_name` joins the report keys; cell types stated.
- F4 (medium) — accepted. Filter row above the cards (DS-F02); Export, Print, and CSV Terpilih in the table toolbar with counts and scope labels (DS-B02); empty states with headline and "Reset filter" (DS-W05).
- F5 (medium) — accepted by user decision 2026-11-16: migration adds GIN trigram indexes on `finish_goods(name)` and `(code)`. data.md and SOP decisions updated.
- F6 (medium) — accepted. `logActivity` per report (S02, S18; as `inventory/issuance/fg/issuance.controller.ts:56-62`); `rateLimiter` 30/min on the report POSTs (S15; as `forecast/discontinue/material/material.route.ts:19`); BR13, AC17, AB1 name `/summary` and `/channels`. New AC18 and AB5. The author found that the limiter is off under `NODE_ENV=test` (`apps/api/src/middleware/rate.limit.ts:110`) and its code is `RATE_LIMIT_EXCEEDED` (`:163`): AC18 is a QA black-box case.
- F7 (low) — accepted. Assumptions corrected against `issuance.schema.ts:45` and `fg.service.ts:117-118`; sidebar path PPIC → Forecast FG; Ready line; index lines 1884-1885; nullability of `category_name` and `unit_name`; CSV Terpilih endpoint named.

## Candidate lessons

- A report design that appends a summary row must keep it outside `rows` of the strict table report schema (F1).
- Before a design names a rate-limit test, read whether the limiter runs under `NODE_ENV=test` (F6).
