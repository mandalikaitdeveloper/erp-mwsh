# RM UI and calculation verification

Scope: current Forecast RM recommendation correction, including Horizon Total Need.
Browser declined again by the user for this scope. Source/RTL verification below
does not establish visual browser acceptance. Changes remain uncommitted.

## Corrections and evidence

- Page actions occupy a separate row from full-width responsive filters.
- Recommendation cells use dedicated renderers, semantic colors and consistent
  quantity typography without invoking the Master engine renderer.
- RM quantities retain two decimals. WO defaults preserve fractional persisted
  quantities/recommendations instead of rounding to whole units.
- Exact hundredths prevent false cumulative shortages for `0.1 + 0.2 = 0.3`.
- FG-active monthly `need_buy` follows cumulative effective needs and FG safety;
  independent RM engine flags retain their existing behavior.
- List/detail/report/both CSV modes use bounded RepeatableRead transactions.
  Export pagination shares one snapshot; CSV serialization stays outside it.
- Horizon identifies material and period, provides 2/3/6/12-month shortcuts, and
  previews year-spanning period ranges. Row mutations remain scoped to one RM.
- Override dialogs group source/effective quantities and clarify zero overrides;
  WO context includes period/status and responsive quantity summaries.

## Verification results

| Gate | Result |
| --- | --- |
| API RM regression suite | 196 passed, 0 failed across 15 files |
| FE RM logic/hooks | 84 passed, 0 failed across 13 files |
| FE RM components before final dialog refinement | 63 passed across 14 files |
| Final affected dialogs/page/WO | 17 passed across 3 files |
| FE conventions and architecture | 0 errors/warnings; 9 architecture tests passed |
| FE final typecheck after dialog refinement | Exit 0 |
| API conventions and architecture | 0 errors/warnings; 21 tests passed |
| API typecheck and build | Exit 0 |
| FE build after final responsive dialog refinement | Exit 0 |
| Workflow/parity/security/diff checks | Passed |
| Browser / remote CI | Not run |

RED evidence: FG monthly buy flags returned `[false,false]` instead of
`[true,true]`; fractional coverage incorrectly marked a shortage; quantity
formatter and horizon preset regressions failed before their implementation;
WO rendered `106` instead of `105,5`. Subsequent focused regressions passed.

Snapshot integration uses real PostgreSQL: a concurrent writer updates stock and
override atomically; repeated reads within the snapshot retain old coherent
values, while a fresh reader observes both new values. The root controller alone
owned `flamboyan_test` / Redis DB1. Validated backups preceded each runner; every
runner exited and restored both resources before releasing ownership.

Logs: `/private/tmp/rm-calculation-green.log`, `/private/tmp/rm-fe-logic-final.log`,
`/private/tmp/rm-fe-ui-final.log`, `/private/tmp/rm-horizon-green.log`,
`/private/tmp/rm-fe-check-final.log`, `/private/tmp/rm-fe-type-dialog-final.log`,
`/private/tmp/rm-api-type.log`, `/private/tmp/rm-api-check.log`,
`/private/tmp/rm-api-build-final.log`, `/private/tmp/rm-fe-build-dialog-final.log`,
`/private/tmp/rm-fe-build-responsive-final.log`.

Earlier full-suite baseline remains historical evidence, not a fresh full-suite
claim for this correction. Verification here is bounded to affected scopes.

## Needs Buy tooltip follow-up

User screenshot identified unpadded, unbounded tooltip text. The scoped renderer
now applies 256px width capped to the viewport, padding, line spacing, separate
source/status sections, and a wrapping semantic shortage warning. Shared tooltip
defaults and business calculations remain unchanged. Renderer regressions: 2
passed; FE conventions/architecture/typecheck and build passed. Browser remains declined.
Logs: `/private/tmp/rm-tooltip-test.log`, `/private/tmp/rm-tooltip-check.log`,
`/private/tmp/rm-tooltip-build.log`.

## Monthly header follow-up

Sales History, Needs Buy and monthly Open PO show their period labels once in
the sticky column headers. Matching fixed-width body cells show quantities;
override markers and locked-period icons remain visible. Accessible action names
retain material/month/year. Sales periods come from the backend history metadata;
missing row-period values remain unavailable rather than becoming zero.
Final renderer/page regressions: 13 passed across 2 files. FE check/typecheck,
build, workflow/parity and diff checks passed. Browser remains declined.
Logs: `/private/tmp/rm-month-header-final-test.log`,
`/private/tmp/rm-month-header-check.log`, `/private/tmp/rm-month-header-build.log`.

## Total Need density follow-up

The amount and effective horizon now share one line. The first-two-month
comparison moves to a bounded explanatory tooltip, which states that purchasing
recommendations use the effective RM horizon plus safety/stock/Open PO. Backend
calculation remains unchanged. Final renderer/page regressions: 13 passed.
FE check/typecheck, build, workflow/parity and diff checks passed. Browser remains
declined. Logs: `/private/tmp/rm-total-need-test.log`,
`/private/tmp/rm-total-need-check.log`, `/private/tmp/rm-total-need-build.log`.
## Master RM and PDF follow-up

Ungrouped Master RM restores the original independent-engine table; grouped
recommendations retain planning cells. Sidebar label is Master RM. Existing
FG-active hiding/redirect behavior remains unchanged. Master restoration evidence:
40 scoped UI tests, 32 permission logic tests, FE checks and build passed.

All four RM PDFs now share Forecast FG document framing and supported Legacy
print behavior: category titles, compact monthly headers, material identity,
preparer signatures and repeated page headers. Master uses engine values;
grouped reports use effective backend planning values. All numeric values round
to whole numbers for printing, including percentages and WO quantities; source
precision, zero overrides, scope and effective horizons remain intact.

Final PDF regressions: 38 tests passed after two rounding tests first failed.
Conventions: 0 errors/warnings; architecture: 9 passed; typecheck and build passed.
Workflow/parity and diff checks passed. Changed-file security scan: 46 files,
0 findings and 0 evidence errors. Browser remains declined; remote CI not run.
Logs: `/private/tmp/rm-pdf-integer-red.log`,
`/private/tmp/rm-pdf-integer-green.log`, `/private/tmp/rm-pdf-integer-check.log`,
`/private/tmp/rm-pdf-integer-build.log`, `/private/tmp/rm-pdf-workflow.log`.
## Master RM purchasing-column removal

Master RM no longer displays Total Need, recommendation, WO, Net Stock, stock
plus Open PO, monthly Open PO or total PO. PDF/CSV also reject those columns from
stale preferences. Grouped recommendations retain their existing calculations.
The Master toolbar keeps engine reset and selection clearing while hiding
planning horizon/WO actions; its Open PO horizon filter is removed.

Verification: 39 report logic tests and 14 scoped UI tests passed. FE conventions,
architecture, typecheck and build passed. Workflow/parity and diff checks passed.
Changed-file security scan: 47 files, zero findings/evidence errors. Browser
remains declined. No backend calculation or shared contract was changed in this
follow-up. Logs: `/private/tmp/rm-master-clean-check.log`,
`/private/tmp/rm-master-clean-typecheck.log`,
`/private/tmp/rm-master-clean-build.log`, `/private/tmp/rm-master-clean-ui-final.log`.
