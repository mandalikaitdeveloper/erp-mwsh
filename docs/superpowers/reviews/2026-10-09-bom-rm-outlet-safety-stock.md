# Outlet SS → BOM → RM combined reserve

Execution: direct user authorization, current checkout, FULL continuation.
Root owned BE/shared/docs; `/root/bom_rm_ui` owned disjoint FE consumer files.
No migrations: existing Outlet.code uniqueness and recipe/RM/FG indexes cover
unchanged lookup columns. Shared schema tests passed before FE consumption.

## Contract and math

SS Outlet FG is the existing fixed-80% M−1 weekly Sales calculation. Convert base
and Outlet reserves through each recipe line (Decimal, quantity, optional size,
per-line FLOOR), then sum converted parts. Total SS is added once to RM need;
Net Stock subtracts it once. RM_ENGINE keeps its engine monthly source, while
FG_BOM keeps FG stock allocation. Manual override 0 remains present. Display,
material totals and server CSV/PDF share the same computed values. FG Forecast
production is not modified. Regular RM is in scope; RM Others stays independent.

Example tested: FG base9 + Outlet3; BOM qty2 → RM base18 + Outlet6 = Total24.
Monthly RM need100, physical stock50 → recommendation74. Material requirement124
and gap−74. Missing JSON contributes zero; corrupt configured JSON still errors.

## Verification ledger

- RED: BOM converted Outlet/Total fields absent; report enum rejected new columns.
  GREEN: 36 pure BOM/RM mapper/planning tests, 0 failures.
- Shared: 92 tests across BOM/material/RM/table-report contracts, 0 failures.
- Real integration: 146 tests across 8 BOM/material/RM service/route files passed.
  New flow verifies recipe list, ingredient conversion, material totals, RM
  list/detail/report, both planning modes and single reserve addition.
- Additional report/import integration: 14 tests across RM planning read and
  recipe export passed after adding Recipe SS report/CSV assertions. Existing
  import-template round-trip remains covered.
- Test targets: `flamboyan_test`, Redis2; each runner had an exclusive slot with
  fresh backup and successful restore. Final log:
  `/private/tmp/outlet-forecast-check-CdFe2f/tests.log`.
- Failed first integration run was diagnosed: the new RM_ENGINE fixture had no
  required anchor forecast; a CSV fixture lacked its newly authoritative base
  planning value. Fixtures fixed without weakening production behavior. The
  replacement runner passed and test resources were restored.
- FE: 56 tests in 8 affected Recipe/material/RM/report files passed.
- Cache RED: Sales save left new downstream caches fresh. GREEN: 16 tests in
  upload invalidation/hooks and Recipe/material query factories passed. BARDAT
  does not invalidate Safety Stock consumers.
- API conventions and 21 architecture tests passed. API typecheck passed before
  final test-only report assertion; final package checks are recorded below.
- Browser/visual verification skipped per prior user instruction; jsdom checks
  table/report behavior but do not prove live browser appearance.

## Review

backend-security-review: existing route permissions, safe bounded JSON reader,
canonical strict report-column whitelist, parameterized SQL and sanitized errors
remain in place. No auth, writes, workers or supplier-commercial exposure added.
Material response commercial_access discriminated contract remains enforced.

frontend-security-review: existing DTO rendering/escaped print output retained;
no credentials, redirects, HTML injection or env secrets added. Server owns math.

backend-code-review / frontend-code-review: checked unit conversions, per-line
rounding, totals before pagination, one JSON total load per RM read, base-vs-total
presentation, override-zero, engine/BOM source separation, report parity and cache
invalidation. No blocking findings in the changed scope. Earlier/concurrent
uncommitted work is preserved; this review does not claim ownership of it.

Final checks: API typecheck exit0; FE check (0 convention errors/warnings,
9 architecture tests, typecheck) exit0; shared check/typecheck exit0;
`git diff --check` exit0. Changes remain uncommitted.
