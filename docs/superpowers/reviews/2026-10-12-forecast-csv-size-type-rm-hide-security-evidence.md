# Forecast FG CSV size/type and RM Recommendation hide without Work Order

Scope: apps/api (forecast/forecast.service.ts CSV report adds SIZE/TYPE and plain TOTAL SAFETY STOCK; forecast/rm/internal rm-planning.mutation.shared.ts visibility writes rm_planning_visibilities, rm-planning.scope.shared.ts and rm-forecast.read.shared.ts / rm-planning.read.shared.ts read it; prisma schema + migration 20261012080000_rm_planning_visibility; tests), packages/shared (forecast-report.ts columns fg_size/fg_category, CSV target), apps/web (forecast/rm planning-state.ts, planning-toolbar.tsx, bulk-material-dialog.tsx, bulk-horizon-material-dialog.tsx, components/index.tsx), CHANGELOG.
Skills: backend-security-review, frontend-security-review.
Review basis: feature/forecast-csv-size-type working tree against main (aae78c9e).

## Checklist results

Authorization: no new route or permission. `PATCH /api/app/forecast/rm/planning/visibility` keeps `requirePerm("forecast:rm:adjust")`; forecast CSV routes (`GET /export`, `POST /report/csv`, `POST /others/report/csv`) keep `requirePerm("forecast:read")` and body limits. Hide/Tampilkan controls stay inside the existing `<Can perm={forecastRm.adjust}>`.
Input handling: visibility body still validated by `RequestRmPlanningSchema` (rm_slugs 1..500, month/year bounded, hidden boolean). New report column ids `fg_size`/`fg_category` are enum members of `FORECAST_REPORT_COLUMN_IDS`; unknown ids still 422.
Raw SQL: the scope CTE now reads `rm_planning_visibilities` with anchor year/month bound through `Prisma.sql`; no new raw SQL, no `$queryRawUnsafe`. Visibility writes use Prisma `createMany(skipDuplicates)` / `deleteMany`.
Transactions/concurrency: visibility runs in one transaction after locking the target RM rows `FOR UPDATE` (unchanged `lockRegularRms`); unique (rm_id, month, year) keeps hide idempotent. Work Orders are no longer touched by hide/show. Migration backfills hidden Work Orders before dropping the column.
Data exposure: CSV adds FG size and category name, already visible to `forecast:read` users in the list. Category text passes through the existing `csvEscape` formula-injection guard. `hidden_by` (actor email) is stored but not returned.
Frontend: no token storage, redirect, `dangerouslySetInnerHTML` or `VITE_*` change; names rendered as React text. FE filters are UX only; the API remains the boundary.

Findings: none.
Remediation: none required.
Re-review: not required (no findings).
Status: PASS

Verification: packages/shared `bun test` 603/603; apps/api `bun test src/test/forecast src/test/purchase src/test/reports src/test/outlet` 1417 pass (route CSV header assertion updated for SIZE/TYPE), migration test `src/test/migration/rm-planning-visibility.test.ts` 2/2; new visibility/scope/CSV tests red before implementation; apps/web `vitest run src/test/forecast src/test/reports` pass and `src/test/forecast/rm` 198/198; `bun run typecheck`, `bun run check`, `bun run build` pass (TURBO_CONCURRENCY=1, NODE_OPTIONS=--max-old-space-size=8192). Browser verification: not run.
