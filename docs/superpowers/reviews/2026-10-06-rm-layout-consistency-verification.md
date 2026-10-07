# RM layout consistency verification

## Recommendation whole-number display

Grouped recommendation cells now display Math.round(quantity), matching PDF
rounding. Backend quantities, purchase status and WO defaults remain precise.
Three renderer regressions passed, including fractional input display, permission
and locked-period behavior. FE check (9 architecture tests), typecheck, build,
workflow/parity, diff and changed-file security checks passed. Browser remains
declined. Logs: `/private/tmp/rm-recommendation-integer-check.log`,
`/private/tmp/rm-recommendation-integer-build.log`.

## Action placement correction

Applied frontend-ui-design, frontend-design and the existing-module UI layer of
frontend-dev-flow. No schema/service/query/route changes were needed. Layout:
heading contains exports/period actions; filter panel contains a lower controls
row with visibility navigation left and bulk material controls right; selected
actions remain adjacent to the table. Controls wrap on mobile, use h-9 sizing,
visible labels and semantic styles. Bulk Reset has destructive emphasis.

Verification: 18 existing interaction tests passed; 14 page tests passed again
with explicit checks that bulk controls live inside the filter group and Print
PDF remains outside it. Conventions, architecture (9 tests), typecheck, build,
workflow/parity, diff and changed-file security checks passed. Browser remains
declined; visual browser acceptance is unverified. Logs:
`/private/tmp/rm-action-placement-ui.log`,
`/private/tmp/rm-action-placement-ui-final.log`,
`/private/tmp/rm-action-placement-check.log`,
`/private/tmp/rm-action-placement-build.log`.

Reference pages: Forecast FG, Recipes and Suppliers. Scope: Master RM and grouped
FFO, FP Import and FP Local pages. Use existing Poppins/semantic blue tokens,
page-heading actions and a single filter/table card. No shared Card/DataTable
primitive, backend calculation, API contract or unrelated page was changed.

Actions now sit beside the page heading with mobile wrapping. Filter labels align;
Master uses four filter columns and recommendations five. Card spacing follows FG.
The table summary and contextual bulk actions sit above the table. Recommendation
cells align vertically; quantities and status badges share a compact row.

Verification: 14 page/toolbar UI tests and 3 recommendation renderer tests passed.
FE conventions: zero errors/warnings; architecture: 9 passed; typecheck and build
passed. Workflow/parity and diff checks passed. Browser verification remains
declined by the user; source/RTL evidence does not establish visual acceptance.
Changes are uncommitted. No remote CI run.

Security review: frontend-security-review; evidence in
`2026-10-06-rm-layout-consistency-security-evidence.md`.

## Bulk and visibility follow-up

Removed the list-count banner. Bulk horizon, engine reset and Hide/Show RM can
open a material picker before table selection. Its explicit scope is the current
table page; selected-row actions remain separate and unchanged in targeting.
Bulk horizon preserves table selection, and scope changes discard stale targets.
The existing engine reset confirmation remains mandatory.

Legacy evidence: `app/src/components/pages/recomendation-v2/index.tsx` filters
visibility using `work_order_hidden_at` and hides selected Work Order IDs;
`api/src/module/application/recomendation-v2/recomendation-v2.service.ts`
`bulkToggleHide` updates draft `hidden_at`. Current project retains existing-period
WO visibility, excludes materials without WO from the picker, and explains that
eligibility in selected actions. No material flag or implicit WO is created.

Final evidence: 18 scoped UI tests plus 2 selection logic tests passed, including
bulk/selected Hide payloads and bulk horizon selection preservation. FE check,
typecheck, build, workflow/parity and diff checks passed. Changed-file security:
11 files, zero findings/evidence errors. Browser remains declined; actual browser
mutation/render behavior was not verified. Logs: `/private/tmp/rm-bulk-ui-final.log`,
`/private/tmp/rm-bulk-check-final.log`, `/private/tmp/rm-bulk-build.log`.

Logs: `/private/tmp/rm-layout-consistency-ui.log`,
`/private/tmp/rm-layout-consistency-table.log`,
`/private/tmp/rm-layout-consistency-check.log`,
`/private/tmp/rm-layout-consistency-build.log`.
