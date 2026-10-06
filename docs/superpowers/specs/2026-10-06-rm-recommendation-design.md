# Forecast RM Recommendation continuation

Date: 2026-10-06
Branch/base/PR target: `feature/rm-recommendation` / `main` / `main`.
Status: Design sections approved; written specification awaiting user review.

## Outcome and approved scope

Extend existing Forecast RM planning with the useful Recommendation features from legacy ERP. Preserve the independent RM forecasting engine. For `fg_forecast_active=true`, derive material demand from FG production requirements using the same legacy-compatible calculation as Recipes.

Approved additions: supplier-priority groups FFO/FP Import/FP Local; bulk horizon; separate monthly need overrides with reset; two-month Total Need comparison; bulk Work Order hide/unhide; CSV/PDF honoring filters, selection and table columns.

Keep existing Work Order save/approve/reset and Purchase coverage behavior. Keep existing Open PO calculations and detail UI. Exclude Tester, Discontinue, MOQ/lead-time editing, and legacy direct PO mutations/creation from Recommendation. “Test” in the scope discussion means Tester; automated verification remains mandatory.

## Source evidence and architectural boundary

- Current Recipes: `apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts` and `recipe-bom.utils.ts`.
- Current RM reads and response calculation: `forecast/rm/internal/rm-forecast.read.shared.ts` and `rm-forecast.mapper.utils.ts`.
- Independent RM Sales history: `rm-forecast.bom.shared.ts`, with existing direct-issuance alternative in RM reads.
- Existing purchase grouping: `purchase/po/candidates/candidates.service.ts` uses preferred supplier fragrance/source flags.
- Legacy: `/Users/mikaeladityan/Documents/DEVELOPMENT/mandalika/api/src/module/application/recomendation-v2/` and corresponding frontend `components/pages/recomendation-v2/`.

Legacy BOM and Recommendation use different FG Safety Stock sources. User approved the recommended **legacy BOM/Recipes** source: latest three actual Sales months, not average future Forecast. The approved legacy compatibility addendum in `2026-10-06-recipe-bom-forecast-design.md` supersedes that document's earlier precision and safety-source rules.

Reuse Recipes projection/allocation/conversion helpers rather than copying business formulas. Keep HTTP context/status handling in controllers, middleware/path definitions in routes, and business/database operations in services. Shared wire schemas and DTOs remain canonical in `@erp/shared`; validation messages use Indonesian. Load full applicable layer skills during implementation.

## Calculation and mode behavior

### FG active

Read eligible ACTIVE, nondeleted FG and their BOM using the current Recipes eligibility and selected-period stock semantics. Do not substitute independently generated RM Forecast values for the FG-derived source.

1. Read FG monthly Forecast inputs for the selected start month/year.
2. Allocate opening FG stock once in chronological order, matching Recipes; negative opening stock is treated as zero.
3. Round net FG monthly demand to the nearest integer as Recipes does. This is the approved Need Produce equivalent for material planning.
4. Convert each recipe line, then aggregate shared RM:

```text
factor = use_size_calc ? FG size : 1
monthly material demand = SUM(FLOOR(net rounded FG demand × recipe quantity × factor))
FG safety = ROUND(SUM(actual FG Sales for latest 3 months) / 3 × safety fraction)
material safety = SUM(FLOOR(FG safety × recipe quantity × factor))
```

Percentage points are converted to a fraction. Match Recipes' Others fallback of 25% when explicit positive safety percentage is absent, and its flagged missing/zero size behavior (factor zero). Preserve per-line flooring before aggregation; use decimal arithmetic for multiplication and sums.

Use the same projection and conversion semantics as Recipes so start period, stock allocation, rounding, history, eligibility and Safety agree. FG source/relevant recipe/stock changes must refresh RM projections and exports through appropriate cache invalidation. Work Order quantities already saved by PIC are not silently rewritten.

### FG nonactive

Retain existing independent RM engine and its current history source, model selection, run queue, adjustment, Safety Stock logic, reset and finalize behavior. RM history already derives Sales from BOM-exploded FG Issuance, with the existing direct-issuance alternative where applicable. Sharing the active-mode BOM projection does not route the independent RM engine through Recipes Forecast outputs.

Planning enhancements consume the result of the selected mode. Separate planning overrides must not alter RM engine outputs or FG Forecast inputs. Scope existing Others consumers carefully: preserve their current engine behavior and shared-table/cache compatibility rather than imposing FFO/FP rules on unrelated screens.

### Effective planning values

```text
effective monthly need = override when present, otherwise source monthly demand
Total Need = SUM(effective monthly need across the selected RM horizon)
two-month comparison = SUM(effective need for the first two selected-period months)
recommendation = MAX(0, Total Need + effective material Safety Stock - RM stock - Open PO)
```

Override value zero is present and valid. Safety is separate from monthly need and is added once. FG stock has already been allocated before conversion; never subtract it again from RM recommendations. RM stock and Open PO are deducted once after RM aggregation. Retain existing Open PO and RM stock acquisition semantics.

Per-RM horizon remains the existing persistent preference, starting from the selected month/year. Preserve current default/effective-horizon behavior rather than copying legacy's missing-horizon-zero rule. Two-month comparison loads two source months even when PIC horizon or displayed horizon is one; it does not change PIC horizon. Cross-year windows use explicit month/year arithmetic.

## Supplier groups

Resolve a single preferred supplier (`SupplierMaterial.is_preferred=true`) among valid, nondeleted suppliers:

| Group | Preferred supplier condition |
| --- | --- |
| FFO | `is_fragrance=true`, regardless of source |
| FP Import | `is_fragrance=false`, `source=IMPORT` |
| FP Local | `is_fragrance=false`, `source=LOCAL` |

Groups are mutually exclusive and follow supplier priority, not legacy RM category matching. Missing or multiple valid preferred suppliers produce “Supplier priority belum valid” in the All view; do not arbitrarily assign a group. Do not modify supplier priority as part of this feature. Changes to priority refresh grouping.

## Planning interactions and persistence

### Bulk horizon

Select RM rows and set horizon 1–12 months. Update only the existing `RawMaterialForecastParam.total_need_horizon` preference. Validate the entire explicit selection and authorization before committing in one transaction; invalid selections fail without partial writes. No automatic Work Order creation, quantity changes or approval.

### Monthly need override

Store overrides separately from `RMForecast.final_forecast`, unique by RM/month/year, with creator/updater timestamps and identity. Accept finite, nonnegative values including zero within supported decimal bounds. Wire response distinguishes source, override and effective need. Reset removes only the override and immediately exposes the latest source value.

Reject override creation/update/reset for finalized RM periods; finalized-state checking and mutation must be concurrency-safe. Where active projections exist without an RM Forecast row, absence of a row is not treated as finalized. Keep existing finalize semantics; do not invent FG edits or a new mode of independent RM forecasting.

### Work Order hide/unhide

Add presentation visibility metadata to the existing `RMWorkOrder`, scoped naturally by its unique RM/month/year key. Bulk operations target existing Work Orders in the selected period and validate the full request. RM without a Work Order cannot acquire an implicit Work Order through hiding.

Visible/hidden filtering is applied server-side before pagination and counts. All-view/group/visibility/period filters are reflected in URL query params. Hidden Work Orders remain unchanged in quantity/status/approval, reservation/allocation, and Purchase candidate/coverage semantics. Hiding affects this planning list and its filtered exports only; it does not cancel or suppress a purchase requirement.

## UI and export

Extend the existing Forecast RM page/components instead of creating a second Recommendation module. Show source mode, invalid supplier status, editable need/override indicator, per-RM horizon, two-month comparison, bulk horizon and hide/unhide actions. Preserve responsive controls, existing Work Order actions, Open PO details, and table state.

Use stable RM identifiers for selection. When period/group/visibility changes, prevent stale selections from mutating or exporting unrelated rows. Filter reset and reload must reproduce URL state.

CSV/PDF use the same backend planning calculations and effective values as the table. Honor start period, filters, hidden state, sorting, displayed horizon, column order/visibility, and explicit selected rows. Without selected rows, export the full filtered dataset across pagination. Include mode and period identification; PDF follows existing application report conventions. Validate export column identifiers and selected IDs; preserve read permission and authorization scope.

## Contracts, database and permissions

Implementation requires database additions for the separate override and Work Order visibility metadata; current inspected schema has neither. Reuse existing horizon storage. Specify concrete indexes, relation/delete behavior, decimal bounds, and migration steps in the implementation plan and database gate. Do not apply migrations to development data without the repository's required database process.

Extend canonical RM query/response/request schemas for grouping, visibility, effective planning amounts, bulk horizon, overrides/reset, hide/unhide, and export selection/column metadata. Existing endpoints/actions remain compatible. New routes use validation middleware and existing Forecast RM read/adjust permissions; approval retains the existing finalize permission. No new permission keys are required by this design.

Provide Indonesian validation/errors, explicit not-found/invalid-selection/finalized outcomes, bounded bulk requests and parameterized queries. Business calculations remain independent of HTTP. Document concrete methods, paths and error codes as part of the contract/plan, before consumer implementation.

## Verification and acceptance

1. Active-mode table and export match Recipes monthly demand/Safety for identical RM, FG, period and BOM inputs, including shared RM, size toggles, Others and per-line rounding.
2. FG demand `[100,100]`, opening stock `150` yields `[0,50]` before material conversion; stock deducted once.
3. Latest three actual FG months drive active Safety; horizon changes do not substitute average future Forecast.
4. Nonactive engine regressions retain run/model/history/Safety/adjustment/reset/finalize behavior and direct-issuance paths.
5. Override zero differs from no override; reset restores current source; effective Total Need/comparison update; Safety and stored source remain intact; finalized writes fail.
6. PIC horizon one still shows a two-month comparison; start in December crosses years correctly.
7. Supplier groups are exclusive, preferred-supplier changes move RM correctly, invalid preferred configuration remains visible in All.
8. Bulk horizon/hide validate full requests and roll back on failure; horizon edits do not create/change Work Orders.
9. Hide/unhide persists per Work Order period; server counts/pagination agree; Purchase coverage is unaffected.
10. URL, request and rendered filters agree after reload/reset; selection cannot drift between scopes.
11. CSV/PDF match table amounts, columns/order/filters/selection and include all filtered rows when no selection exists.
12. Route authorization and error tests cover read/adjust permissions, finalized writes and invalid inputs; security and code reviews close before delivery.

Follow `docs/conventions/testing-policy.md` for meaningful scoped tests, bounded runners and full CI gates. Run required typecheck, check/lint, tests and builds during implementation. Browser verification records URL/request/rendered evidence if authorized; unavailable verification stays explicit. This specification-only commit needs document/workflow checks, not application suites/builds.

Update relevant TODO, API documentation, CHANGELOG and architecture documentation during implementation; README/env examples only if scripts or environment variables change. Preserve unrelated files and ignored environment files. Database/shared-contract prerequisites complete before backend/frontend consumer implementation.

## Review and handoff

Self-review checks scope, source-mode isolation, legacy formula ambiguity, period consistency, decimal/override semantics, visibility/Purchase separation, transaction integrity, permissions, and acceptance coverage. All design sections received explicit approval in this discussion. Written-spec review remains required before `writing-plans`; implementation awaits approved plan and explicit execution mode. No implementation mode is inferred from previous tasks.
