# Sales Analytics

Status: implemented ([plan](../../../plans/2026-11-16-forecast-sales-analytics.md); branch `feature/forecast-sales-analytics`)
Owner modules: backend `apps/api/src/modules/application/forecast/sales-analytics/`, contract `packages/shared/src/forecast/sales-analytics/`, frontend `apps/web/src/features/forecast/sales-analytics/`
Base path: `/api/app/forecast/sales-analytics`
Plans: [2026-11-16-forecast-sales-analytics](../../../plans/2026-11-16-forecast-sales-analytics.md)

## Purpose

Sales Analytics shows the FG issuance quantity per month and its month-over-month (MoM) change.
Planners use it to see which FG grow or drop before they adjust the forecast. It ports the
legacy page `/forecasts/sales-analytics` of the legacy ERP (`erp/app`) to this ERP.

## Problem and impact

- Problem: the legacy ERP has a "Sales/ACT Analytics" page. This ERP has no page that shows the
  FG issuance per month with MoM per FG and a MoM total for all FG. The FG issuance list
  (`/inventory/issuance/fg`) shows quantities per month but no MoM and no total row.
- Who: PPIC and forecast planners (holders of `forecast:read`). Missing: other actors.
- Outcome: one read-only screen with two tabs, "Semua FG" and "Hampers". Each tab shows the
  monthly total cards (TOTAL ALL MoM), and one table row per FG with the quantity and MoM per
  month and a total column.
- Success signal: for the same period, the monthly totals equal the sum of `fg_issuances.qty`
  of the FG in scope. A planner no longer opens the legacy ERP for this view.
- Non-goals: no edit of issuance data (stays in `inventory/issuance`); no forecast change; no
  Sales Ranking, Inventory Turnover, Accuracy, or Compare (other legacy pages, separate jobs).
- Affected modules and data: reads `fg_issuances`, `issuance_channels`, `finish_goods`,
  `finish_good_categories`, `finish_good_sizes`, `units`. Writes no business data; each report POST writes one activity log row (S02, S18). Adds two GIN trigram indexes on `finish_goods` (review F5).

## Codebase findings

Exists (legacy ERP, `../erp`):
- Page `app/src/app/(application)/forecasts/sales-analytics/page.tsx` → component
  `app/src/components/pages/forecast/sales-analytics/index.tsx` (268 lines), `summary-cards.tsx`,
  `table/columns.tsx`, `print-report.tsx`. Tabs `all` and `hampers` (`index.tsx:28-30`).
- No own endpoint. It calls the legacy issuance list with `sales_analytics=true` and
  `hampers_only` (`api/src/module/application/issuance/issuance.service.ts:106-108`).
- Scope "Semua FG": FG code not matching `^(KEM-|KTP-|KTL-|KTB-|DW|DU|GS|BUK-|DP|GB|KA)`
  (`issuance.service.ts:163-166`). Scope "Hampers": product type slug `hampers-%` (`:159-161`).
- FG status: excludes `BLOCK`, `DELETE`, `PENDING` (`:137-139`).
- Period default: 6 months that end last month, never before January 2026 (`:110-128`).
- Row MoM: previous month 0 → percentage `null`, trend `UP` when current > 0 (`:664-672`).
  The month before the first period feeds the first MoM (`:187`, `:300-305`).
- Summary MoM: `percentage = difference ÷ previousQuantity × 100`, `null` when the previous
  quantity is 0; trend from the sign of the difference (`:337-366`). The summary ignores
  search, filters, and pagination, but follows the period and the issuance type (`:204-206`).
- Row order in Sales Analytics mode ignores the user sort: forecast group priority of the
  current month, then name, then a type and size rank (`:211-226`).
- Export: CSV of code, name, type, size, periods, total (`index.tsx:47-52`); print report
  (`print-report.tsx`).

Exists (this repo):
- `FGIssuance` per FG, channel, year, month, `qty Int` (`apps/api/prisma/schema.prisma:1866-1887`).
  Channels replace the legacy issuance type (`IssuanceChannel`, `schema.prisma:1850-1864`).
- FG issuance list and reports: `apps/api/src/modules/application/inventory/issuance/fg/`
  (no MoM, no summary). Default window: 7 months that end at the latest closed period
  (`inventory/issuance/internal/issuance-period.shared.ts:16-25`); `latestClosedPeriod` in
  `@erp/shared/lib/period-month`.
- Forecast sales reads use `is_others = FALSE`, `deleted_at IS NULL`, status `ACTIVE`/`FAVOURITE`
  (`forecast/internal/forecast.read.shared.ts:43-55`, `FORECAST_ELIGIBLE_FG_STATUSES` in
  `forecast/internal/forecast.types.shared.ts:3`). `is_others` replaces the legacy code regex for
  non-forecast FG (`inventory/fg/fg.controller.ts:88`).
- Hampers: category slug prefix `hampers-` (`apps/api/src/lib/planning/settings.bootstrap.engine.ts:56-57`).
- MoM on the Forecast FG Sales History: BR15 of `../fg-safety-stock/README.md:67`
  (one decimal, previous ≤ 0 → "—").
- Table reports (CSV and print) pattern: `docs/modules/table-reports.md`.
- Permissions: `forecast:read`, `inventory:fg-issuance:read` (`packages/shared/src/rbac/permissions.ts:65,78`).

Not found: no Sales Analytics endpoint, contract, or route in this repo.

Practice:
- Practice: MoM % = (current − previous) ÷ previous × 100; it is undefined when the previous
  month is 0, and reports show "N/A" or the absolute change instead
  ([FineReport, YoY and MoM Ratio](https://help.fanruan.com/finereport-en/doc-view-350.html);
  [TheBricks, MoM change in Excel](https://www.thebricks.com/resources/guide-how-to-calculate-month-over-month-percentage-change-in-excel-using-chatgpt);
  [Adapty, MoM growth](https://adapty.io/blog/markdown/month-over-month-growth.md); checked 2026-11-16).
  Matches the legacy rule and BR15 of `fg-safety-stock`.

Recommendation: a new read-only sub-module `forecast/sales-analytics` with its own endpoint and
contract. Do not extend the issuance list: the scopes and the MoM differ, and the issuance list
belongs to `inventory`.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Forecast planner (PPIC) | Read Sales Analytics, CSV, print | `forecast:read` (existing, `packages/shared/src/rbac/permissions.ts:78`) | all FG; no warehouse or outlet scope | implemented |

No new permission key (Q4). No organization isolation is assumed (S09).

## Scope

In scope:
- Screen `/forecast/sales-analytics` in the Forecast menu, tabs "Semua FG" and "Hampers".
- Monthly total cards (TOTAL ALL MoM) and a footer total row.
- Table: one row per FG, one column per month (qty and MoM), and a total column.
- Filters: period, issuance channels (multi-select), search by FG name or code; sort.
- CSV and print through the table reports pattern (`docs/modules/table-reports.md`).

Out of scope:
- Edit of issuance data (stays in `inventory/issuance`).
- The legacy row order by forecast priority (Q6): no read of `forecasts`.
- The legacy FG code regex (Q1): `is_others` replaces it.
- Sales Ranking, Inventory Turnover, Accuracy, Compare: separate jobs.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | The quantity of an FG in a month is Σ `fg_issuances.qty` of that FG and month over the channels in scope (BR6). | legacy `issuance.service.ts:177-191`; `schema.prisma:1866` | service | implemented |
| BR2 | Tab "Semua FG" holds every FG with `deleted_at IS NULL`, `is_others = false`, and a status other than `PENDING`. | user Q1 | service | implemented |
| BR3 | Tab "Hampers" holds every FG whose category slug starts with `hampers-`, `deleted_at IS NULL`, and a status other than `PENDING`, whatever `is_others` is. A hampers FG with `is_others = false` also shows in "Semua FG". | user Q5; `settings.bootstrap.engine.ts:56` | service | implemented |
| BR4 | Without a period, the window is 7 months that end at the latest closed period (Asia/Jakarta month − 1). | user Q2; `issuance-period.shared.ts:16-25` | service | implemented |
| BR5 | A period ends at the latest closed period or earlier, starts at or before its end, and has at most 24 months. Other ranges get 422. | user Q2; `issuance-period.shared.ts:7-13` | contract, service | implemented |
| BR6 | Without a channel filter, every channel counts, also inactive ones. With one or more channels, only those channels count, in the table and in the totals. An unknown channel code gets 422. | user Q3; legacy type filter `issuance.service.ts:168-191` | service | implemented |
| BR7 | Row MoM % = (qty m − qty m−1) ÷ qty m−1 × 100, one decimal. qty m−1 = 0 → MoM null, shown "—". The month before the first period feeds the first MoM. Trend: UP when the difference > 0, DOWN when < 0, else STABLE. | legacy `:664-672`; `fg-safety-stock` BR15; Practice | service; web shows | implemented |
| BR8 | The monthly total of a month is Σ qty of every FG in the tab scope. Search, sort, and page do not change it; period and channels do. Its MoM follows BR7. | legacy `:204-206, :337-366`; user Q3 | service | implemented |
| BR9 | The total column of an FG is Σ qty over the period months; the month before the period does not count. | legacy `:296-300` | service | implemented |
| BR10 | Default sort: total qty descending, then FG name ascending, then code. The user can sort by name, code, or total, ascending or descending. | user Q6 | contract whitelist, service | implemented |
| BR11 | The table is paged (list mode `paged`). The footer and the cards show BR8 totals, not the page sum. | user Q7 | web, service | implemented |
| BR12 | CSV and print follow `docs/modules/table-reports.md`: the FG rows of the tab, filters, and sort (ALL or SELECTED), at most 50,000 FG rows; month qty and MoM columns and the total. The TOTAL ALL row (BR8 totals) comes after the FG rows: the last CSV line, and `total_row` in the print response, outside `rows`. Each report writes one activity log row. An account gets at most 30 reports per minute. | user Q8; `table-reports.md:42-53`; S02, S15, S18; review F1, F6 | service, controller, route | implemented |
| BR13 | Only an actor with `forecast:read` reads the list, the summary, the channel options, and the reports. | user Q4 | route `requirePerm` | implemented |

## Acceptance criteria

Today in the examples: 2026-11-16 (latest closed period 2026-10).

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given FG A with 100 on channel X and 50 on channel Y in 2026-09, when the period is 2026-09 only, then FG A shows 150. | `/forecast/sales-analytics` | `apps/api/src/test/forecast/sales-analytics/sales-analytics.service.test.ts` |
| AC2 | BR2 | Given FG A ACTIVE, FG B DISCONTINUE, FG C PENDING, FG D `is_others = true`, FG E deleted, when "Semua FG" is read, then only A and B show. | same | `apps/api/src/test/forecast/sales-analytics/sales-analytics.service.test.ts` |
| AC3 | BR3 | Given FG H in category `hampers-lebaran` with `is_others = true` and FG K in `parfum`, when "Hampers" is read, then only H shows; "Semua FG" does not show H. | same | `apps/api/src/test/forecast/sales-analytics/sales-analytics.service.test.ts` |
| AC4 | BR4 | Given today 2026-11-16 and no period, when the list is read, then the months are 2026-04 to 2026-10 (7 columns). | same | `apps/api/src/test/forecast/sales-analytics/sales-analytics.service.test.ts` |
| AC5 | BR5 | Given a period 2026-10 to 2026-11, when the list is read, then 422 (2026-11 is not closed). | `-` | `apps/api/src/test/forecast/sales-analytics/sales-analytics.service.test.ts`, `sales-analytics.routes.test.ts` |
| AC6 | BR5 | Given a period 2024-01 to 2026-01 (25 months), when the list is read, then 422; 2024-02 to 2026-01 (24 months) gets 200. | `-` | `apps/api/src/test/forecast/sales-analytics/sales-analytics.service.test.ts`, `sales-analytics.routes.test.ts` |
| AC7 | BR6 | Given FG A with 100 on X and 50 on Y in 2026-09 and FG B with 30 on Y, when the channel filter is X, then A shows 100, B shows 0, and the 2026-09 total is 100. | same | `apps/api/src/test/forecast/sales-analytics/sales-analytics.service.test.ts` |
| AC8 | BR6 | Given channel code `NOPE` does not exist, when the filter names it, then 422. | `-` | `apps/api/src/test/forecast/sales-analytics/sales-analytics.service.test.ts`, `sales-analytics.routes.test.ts` |
| AC9 | BR7 | Given FG A with 0 (Aug), 400 (Sep), 380 (Oct), when the period is Sep–Oct, then Sep MoM "—" (trend UP) and Oct MoM −5,0% (DOWN). | same | `apps/api/src/test/forecast/sales-analytics/sales-analytics.service.test.ts`; web `sales-analytics-columns.test.tsx` ("—") |
| AC10 | BR7 | Given FG A with 200 (Aug) and 200 (Sep), when the period is Sep only, then Sep MoM 0,0% (STABLE). | same | `apps/api/src/test/forecast/sales-analytics/sales-analytics.service.test.ts` |
| AC11 | BR8 | Given FG A 100 and FG B 200 in Oct, and 100 total in Sep, when the user searches the name of A, then the Oct card shows 300, +200,0% (UP), previous 100. | same | `apps/api/src/test/forecast/sales-analytics/sales-analytics.service.test.ts`; `apps/web/src/test/forecast/sales-analytics/components/sales-analytics-page.test.tsx` |
| AC12 | BR9 | Given FG A with 50 (Aug), 400 (Sep), 380 (Oct), when the period is Sep–Oct, then the total is 780. | same | `apps/api/src/test/forecast/sales-analytics/sales-analytics.service.test.ts` |
| AC13 | BR10 | Given FG A total 780 and FG B total 900, when no sort is set, then B is above A; with sort name ascending, A is above B when A's name sorts first. | same | `apps/api/src/test/forecast/sales-analytics/sales-analytics.service.test.ts` |
| AC14 | BR10 | Given `sort_by=price`, when the list is read, then 422. | `-` | `sales-analytics.routes.test.ts` |
| AC15 | BR11 | Given 30 FG in scope and page size 25, when page 2 is read, then 5 rows show and the footer totals equal the totals of page 1. | same | `apps/api/src/test/forecast/sales-analytics/sales-analytics.service.test.ts`; `apps/web/src/test/forecast/sales-analytics/components/sales-analytics-page.test.tsx` |
| AC16 | BR12 | Given the "Hampers" tab with channel X, when the user downloads CSV (ALL), then the CSV has every hampers row of channel X, the month and MoM columns, the total, and a last TOTAL ALL line equal to the cards; one activity log row exists. | same | `sales-analytics.report.test.ts` |
| AC18 | BR12 | Given an account sent 30 reports in the current minute, when it sends the 31st, then 429 `RATE_LIMIT_EXCEEDED`. | `-` | QA black box (the limiter is off under `NODE_ENV=test`, `apps/api/src/middleware/rate.limit.ts:110`) |
| AC17 | BR13 | Given a token without `forecast:read`, when the list, summary, channels, CSV, or print is requested, then 403; without a token, 401. | `-` | `sales-analytics.routes.test.ts`, `sales-analytics.report.test.ts` |

QA scope: black box AC1–AC18, white box BR1–BR13 (`docs/qa/README.md`; solo mode may sign at the end stop).

## Abuse cases

Exports and a read of issuance data apply.

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Read without permission | A token without `forecast:read` calls the list, summary, channels, or a report | 403 `FORBIDDEN`; no token: 401 | S01 | `sales-analytics.routes.test.ts`, `sales-analytics.report.test.ts` | implemented |
| AB2 | Oversized range or page | A range over 24 months, a page size over the cap, or a report over 50,000 rows | 422 `VALIDATION_ERROR` (range, page) or 400 `BAD_REQUEST` report cap | S18 | `apps/api/src/test/forecast/sales-analytics/sales-analytics.service.test.ts`, `sales-analytics.routes.test.ts`, `sales-analytics.report.test.ts` | implemented |
| AB3 | Sort or column injection | `sort_by` or a report column outside the whitelist | 422 `VALIDATION_ERROR` | S06 | `sales-analytics.routes.test.ts`, `sales-analytics.report.test.ts` | implemented |
| AB5 | Export flood | A script sends reports in a loop | 429 after 30 reports per minute per account | S15 | QA black box (AC18); `sales-analytics.route-guard.test.ts` asserts the limiter | implemented |
| AB4 | Hidden FG through SELECTED | A SELECTED report names a slug of a deleted, `PENDING`, or out-of-tab FG | 409 `CONFLICT` membership error (`apps/api/src/lib/table-report.ts:10-15`); the FG never appears | S09, `table-reports.md` | `sales-analytics.report.test.ts` | implemented |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D10, FD04 | List mode `paged`, take 1–100, default 25 | user Q7; [ui.md](ui.md) |
| S01, S05 | `forecast:read` on every endpoint; no row scope | user Q4; FG and issuance data have no warehouse or outlet scope |
| S18, S02 | Range ≤ 24 months; reports ≤ 50,000 FG rows; 16 MiB report body; activity log per report | user Q2, Q8; `docs/modules/table-reports.md`; review F6 |
| S15 | Report POSTs: `rateLimiter` 30 per minute per account, as the Discontinue material report (`forecast/discontinue/material/material.route.ts:19`) | review F6 |
| D02, S22 | Migration: GIN `gin_trgm_ops` indexes on `finish_goods(name)` and `finish_goods(code)` for the search; `pg_trgm` exists (`migrations/20260708062748_outlet_crud/migration.sql:74`) | user, review F5; [data.md](data.md) |
| H06 | Additive contract only; the inventory issuance contract does not change | [api.md](api.md) |
| A-rules (no cross-feature service import) | Own service reads inventory tables through Prisma; own channel endpoint | design D1; [flow.md](flow.md) |
| D11 | N/A: read-only, no model | [data.md](data.md) |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | legacy code; user picked the module |
| C2 | Actors, permissions, scope | Clear | user Q4: `forecast:read`, all FG |
| C3 | Scope and non-goals | Clear | user Q1, Q5, Q6 |
| C4 | Rules and examples | Clear | BR1–BR13, AC1–AC18 |
| C5 | Data, lifecycle, delete strategy | N/A | read-only; no new data |
| C6 | States and transitions | N/A | read-only; no status |
| C7 | UX flow and list mode | Clear | user Q7 (paged); screens in `ui.md` (`feature-design`) |
| C8 | Edge, failure, abuse | Clear | AB1–AB5; BR5, BR6 |
| C9 | Integrations and background work | N/A | no queue, sheet, or S3; synchronous read |
| C10 | Non-functional, privacy, compliance | Clear | user Q2 (24 months), Q8 (50,000-row report cap); no personal data |
| C11 | Impact on modules and contract | Clear | new `@erp/shared` contract; reads inventory tables only |
| C12 | Terminology | Clear | "Sales" = FG issuance (pengeluaran FG); UI label "Sales Analytics" kept from legacy |
| C13 | Completion signal | Clear | AC1–AC18 |

## Clarifications

### Session 2026-11-16

- Q: Which legacy forecast sub-module first? → A: Sales Analytics (user)
- Q: Run shape → A: Inline; executors `claude:sonnet-5.5` for contract+be and fe make it a pipeline (user)
- Q: Reviewer → A: agy (Gemini), effort high, cap 5 (user)
- Q: Finish → A: stop before push, no GitHub tracking (user)
- Q1: Which FG in "Semua FG"? → A: `is_others = false`, not deleted, every status except `PENDING` (user, default)
- Q2: Default period and range cap? → A: 7 months to the latest closed period; at most 24 months; no January 2026 floor (user, default)
- Q3: Channel filter? → A: optional multi-select; it applies to the table and the totals (user, default)
- Q4: Permission? → A: `forecast:read`; no new key (user, default)
- Q5: Hampers tab? → A: category slug `hampers-*`, whatever `is_others`; hampers with `is_others = false` also in "Semua FG" (user, default)
- Q6: Row order? → A: total qty descending, user-sortable by name, code, total (user, default)
- Q7: List mode? → A: paged (user, default)
- Q8: Reports? → A: CSV and print through table reports (user, default)
- D1 (design): Channel options source? → A: new `GET /api/app/forecast/sales-analytics/channels` with `forecast:read`; the inventory channel route keeps its keys (user, default)
- D2 (design): Summary in the list response or apart? → A: separate `GET .../summary`; search, sort, and page do not refetch it (user, default)
- ASSUMPTION: page size default 25, maximum 100 (D10 hard maximum); the FG issuance list differs (default 10, maximum 500, `packages/shared/src/inventory/issuance/fg/issuance.schema.ts:45`)
- ASSUMPTION: search matches FG name or code, case-insensitive, as the FG master list (`apps/api/src/modules/application/inventory/fg/fg.service.ts:117-118`)
- ASSUMPTION: the menu item "Sales Analytics" sits in sidebar PPIC → Forecast FG, after "Forecast Others" (`apps/web/src/components/layout/sidebar.config.ts:155-178`)
- DESIGN r1 F5 (2026-11-16): add GIN trigram indexes on `finish_goods(name)` and `(code)` → A: yes, migration in the contract lock (user)

## Ready

Ready: 2026-11-16, user — the Definition of Ready holds (`feature-discovery` step 7). `ui.md` written 2026-11-16 (`feature-design`); solo mode, so no SA hand-off note. Next: ARC (plan).

## Accepted risks (2026-11-18)

- Print numbers the TOTAL ALL row like a data row; a fix needs `apps/web/src/lib/utils/print-report.ts` (frontend security finding 4, low). QA records it.
- The CSV BOM is a raw U+FEFF character in `sales-analytics.report.service.ts`; bytes are correct (CODE be r2 F1, low).
- Report row fan-out at the 50,000-FG cap is not measured (backend security F2a); the cap and the rate limit bound it.

## Open questions

- None. Three ASSUMPTION rows in `Clarifications`.
