# Forecast stock allocation review — 2026-10-05

Scope: current pending changes on `feature/forecast-percentages`, made through OpenCode/DeepSeek. Review only; production code was not edited. Applied backend/frontend security and code-review skills, binding SOP catalogs, RBAC checklist, and testing policy.

## Backend — critical

### P1: Existing PERCENTAGE net rows are interpreted as gross

Location: `apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts:69-84`.

Every stored `final_forecast` is treated as gross and allocated again. Before this change PERCENTAGE stored net. A legacy FINALIZED row with base/gross 1000, stored final 200, and opening stock 800 now projects final 0, need 0, surplus 600. Actual legacy net requirement was 200. This affects list/detail, CSV, print, and production decisions. The rollout note asks users to rerun open periods, but FINALIZED rows are excluded from writes and cannot be repaired that way.

Fix: explicitly distinguish old net persistence from new gross persistence, or establish a safe conversion and read-compatibility strategy that also handles finalized rows. Do not apply another allocation to historical net rows. Test legacy DRAFT/FINALIZED rows, new gross rows, and a mixed window.

Evidence: direct invocation of current `buildForecastResponse` with the historical row above returned `{stored:200, projected:0, surplus:600}`. No database writes were needed for this reproduction.

## Frontend — urgent

### P1: Others monthly cells still show gross while totals and print show allocated demand

Location: `apps/web/src/features/forecast/others/components/columns.tsx:97,111` (changed file; monthly rendering itself was left unchanged).

Both editable and read-only cells display `base_forecast`. BE now returns allocated `monthly_data.final_forecast`, and total/print/CSV consume that allocation. For stock 1500 and gross [500,300,200,500], Others displays [500,300,200,500], but total is 500 and print/CSV show [0,0,0,500]. This misses the approved acceptance rule that Others follows the same monthly allocation.

Fix: show allocated `final_forecast` in both monthly display branches while keeping the base-edit dialog initialized from gross/base. Add a case where base and final differ, exercising both permission branches and print consistency.

## Frontend — suggestion

### P2: MODEL tooltip does not explain the new allocation

Location: `apps/web/src/features/forecast/components/forecast-month-cell.tsx:114-150`.

The approved plan calls for “Forecast sebelum stok” using `gross_forecast`, but the tooltip still shows base plus ratios and then allocated final. Base is not necessarily gross after manual/safety ratios. Show gross and allocation explicitly so users can explain the displayed final, including the intentional legacy second allocation starting at M1. This file was not changed by the implementation.

## Security

- No newly introduced security finding in the reviewed diff.
- New stock query is a parameterized Prisma tagged template with `Prisma.join`; no user-built SQL identifiers.
- Existing Forecast routes have explicit permissions and validation. No route/permission changes in scope; FE guards/sidebar permissions remain present.
- No new token persistence, redirect, HTML injection, or client credential variable. Print values use existing HTML escaping.
- No upload/worker payload changes; those checks are not applicable to this diff.

## Verification

| Check | Result |
| --- | --- |
| Shared `bun run gate` | PASS: 433 tests; conventions/typecheck passed |
| API `bun run gate` | PASS: 21 architecture tests; conventions/typecheck passed |
| Web `bun run gate` | PASS: 823 logic tests; conventions/architecture/typecheck passed |
| Web `bun run test:ui` | PASS: 785 tests / 109 files |
| Web focused `bun run test src/test/forecast/` | PASS: 541 tests / 61 files |
| API pure helper/mapper/percentage engine, ARCH_ONLY | PASS: 34 tests / 3 files |
| API `bun run build` | PASS, exit 0 |
| Web `bun run build` | PASS, exit 0 |
| `git diff --check` | PASS |
| API full scoped Forecast integration invocation | INCOMPLETE: Redis ECONNREFUSED 127.0.0.1:6379 persisted after escalated rerun; stopped retries. PostgreSQL-backed service and stock-loader cases did run and pass, but this is not a passing complete suite. |
| Test seed restoration | PASS: seeded test database; removed exact Jan 2099 growth-test@local fixture residue; verifier returned verified:true, 2 groups, 24 FG, 57 RM, 74 applied migrations. Dev database was not modified. |
| Browser verification | Skipped — not requested; no visual correctness claim |

Logs: `/private/tmp/forecast-review-{shared,api,web,fe-focused,fe-ui,api-build,web-build,be-focused,seed-restore}.log`. The BE log was shared by initial and escalated attempts, so it must not be used to infer one clean complete run or an aggregate count.

Tests/gates are green where listed, but do not cover the two blocking examples above. No fixes, commit, or push performed.

## Authorized remediation closure

The preceding review records the initial state. User subsequently authorized
all fixes and flexible General print; the findings above are now resolved.

- Historical Percentage gross is read from base, including FINALIZED rows.
  MODEL still uses persisted final/manual overrides. No historical DB rewrite.
- Others displays allocated final for both permission branches; base editor
  input stays gross. General tooltip shows gross and allocation explicitly.
- General print follows active/inactive mode, includes actual model/status per
  period, collects all rows' periods chronologically, splits histories/horizons
  into at most six periods per section, and provides a separate production
  summary. Percentage summaries show EDAR/Acuan/Safety; inactive print shows
  history and MAPE. Grayscale A4 landscape, repeated headers and signatures.
- CSV now includes MODEL_USED, retains raw numeric fields and enum tokens,
  BOM/CRLF/RFC 4180 escaping, and caps monthly output (FG × horizon) at 50,000
  before rendering. This report has no import counterpart.
- Production-needed badges use the approved warning token.

RED/GREEN evidence: three historical mapper regressions failed before the
Percentage gross fix; both Others permission branches failed on the displayed
gross value; four General print cases failed before adaptation; CSV model
assertion failed before the new column, and the monthly cap test resolved
instead of rejecting before the limit fix. All pass after fixes.

Broader-suite diagnosis: initial full Forecast run had 658 pass / 16 fail.
Two seed tests still expected 37 main bottles, 41 vials and a removed Atomizer
code; the current two-family fixture has 4/4 and A10M-GOR. The other 14 failures
were RM first-page assumptions when earlier seed tests populate the database;
isolated runs passed them. Test-only fixes scope reads by fixture barcode
prefix and refresh seed assertions. Business assertions remain intact.

### Fresh final verification

| Check | Result |
| --- | --- |
| Shared `bun run gate` | PASS: 433 tests |
| API `bun run gate` | PASS: 21 architecture tests, conventions/typecheck |
| Web `bun run gate` | PASS: 827 logic tests, conventions/architecture/typecheck |
| Web `bun run test:ui` | PASS: 787 tests / 109 files |
| API entire `src/test/forecast/`, real Postgres/Redis | PASS: 674 tests / 40 files, 0 failures; no exclusions |
| API and web builds | PASS: both exit 0 |
| `git diff --check` | PASS |
| Test seed restore and verifier | PASS: verified:true, 2 groups, 24 FG, 57 RM, 24 Growth rows |
| Browser | Skipped — explicit user no; no visual/browser correctness claim |

Security and quality re-review: no unresolved finding in the remediation diff.
No permission/route change, no new credential/redirect boundary, HTML data
remains escaped, stock query remains parameterized, and shared DTOs remain the
canonical wire contract. No new schema migration. API/FE layer/type/convention
gates pass. No commit or push performed; dev database was not modified.

Final logs: `/private/tmp/forecast-fix-shared-gate.log`,
`/private/tmp/forecast-fix-api-gate-final.log`,
`/private/tmp/forecast-fix-web-gate.log`, `/private/tmp/forecast-fix-fe-ui.log`,
`/private/tmp/forecast-fix-be-full-confirm.log`,
`/private/tmp/forecast-fix-api-build.log`, `/private/tmp/forecast-fix-web-build.log`,
`/private/tmp/forecast-fix-seed-restore.log`.

### User follow-up: restore Legacy print structure

Compared General Forecast with
`erp-v0.1.1/app/src/components/pages/forecast/print-report.tsx`.
The earlier adaptive layout split history, six-month forecast windows, and
summary into separate tables and added long per-cell details. That changed
the compact product-row structure of Legacy. General now uses one table with
ACT history, FC final values, production totals, stock, and Need Produce;
percentage fields remain conditional and period alignment uses all rows.
Models remain in the subtitle. Added the Legacy JML FC total-demand column.
Compact typography is scoped to General; RM/Others retain their styles.

Regression evidence: two updated structure tests failed before the change;
all 13 print tests and 2 palette tests pass afterward. Frontend conventions,
9 architecture tests, and typecheck pass. Browser/PDF visual verification
remains skipped per the user's explicit no; no visual correctness claim.

User then explicitly requested Legacy background/text colors so column and
production cues remain recognizable. General print now uses the exact OKLCH
values from Legacy's installed Tailwind theme, including its background alpha:
indigo forecast/EDAR, violet total forecast, rose demand, emerald safety/surplus,
amber reference/safety percentage, orange production, and slate history/stock.
This user instruction overrides the default grayscale print rule. Selectors
are scoped to `.fg-report`, and print-color-adjust remains exact. Existing print
and palette tests pass (15 tests); browser visual verification remains skipped.

### Final follow-up: selected report columns and PR preparation

The user requested Print/PDF and CSV to follow selected table columns and order,
then authorized committing all pending changes and opening a PR to main.
General Forecast now receives the table's rendered leaf-column IDs after
visibility/order/pin changes. The shared typed projection excludes actions and
selection, expands month groups, and supplies matching print/CSV order.
Selected CSV has one FG per row; omitted `export_columns` retains detailed
monthly CSV. Validation rejects empty, unknown, duplicate and oversized IDs.
The CSV byte format, permission boundary and pre-render cap remain unchanged.
Print continues to use loaded page rows; CSV exports all matching filters.

Fresh final evidence: shared gate 441 tests; API gate 21 architecture tests and
conventions/typecheck; web gate 833 logic tests plus conventions/architecture/
typecheck; web UI 788 tests; full Forecast backend 681 tests across 40 files,
zero failures. API/web builds pass. After the final DRY cleanup, 60 scoped web
tests and the complete web check passed again. Invalid route tests initially
expected 400; the existing middleware uses 422, so test expectations were fixed
and the service/routes suites passed all 202 tests. Test seed is restored and
verified. Browser remains skipped per explicit user no.

Logs: `/private/tmp/forecast-columns-{shared,api-gate,api-tests,api-full,web-gate,web-ui,api-build,web-build}.log`.
Security/code-review closure is in
`2026-10-05-forecast-report-columns-security-evidence.md`.
