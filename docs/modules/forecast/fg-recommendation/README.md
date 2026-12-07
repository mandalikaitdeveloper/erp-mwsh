# FG Recommendation

Status: implemented (API integration tests and browser visual review pending)
Owner modules: backend `apps/api/src/modules/application/forecast/`, contract `packages/shared/src/forecast/`, frontend `apps/web/src/features/forecast/`
Base path: `/api/app/forecast/fg-recommendation`
Plans: no execution plan; user requested a direct implementation for a temporary feature.

## Purpose

Give PPIC one FG-attributed view of Forecast FG demand exploded through recipes into RM needs. Let authorized users correct a shared RM recommendation from that view while retaining RM correction controls.

## Problem and impact

PPIC needs to compare each eligible FG's forecast-derived material contribution and shared RM recommendation context without moving between FG and RM category screens. The outcome is one row per FG/RM pair, with enough shared context to review demand and correct RM recommendations safely. Success means each pair's BOM contribution can be traced to its FG while repeated shared totals cannot be mistaken for additive demand. This view does not create or approve Work Orders, introduce FG sign-off, or replace the existing RM recommendation workflow. It affects Forecast FG, recipe/BOM projection, Forecast RM recommendation data, correction records, and CSV/print reports. Development data was not read.

## Codebase findings

- Exists: BOM eligibility includes non-deleted `ACTIVE` and `FAVOURITE` FG; `NEW_LAUNCHING` remains outside this projection until Prodev (`apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts:58-59`).
- Exists: BOM lines use quantity and `use_size_calc`; duplicate lines are grouped by FG before allocation (`apps/api/src/modules/application/forecast/recipe/materials/materials.service.ts:48-70`).
- Exists: BOM safety source follows `fg_forecast_active`; Forecast RM planning uses BOM in active mode and may use RM engine forecast in inactive mode (`apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts:46-55`; `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:555-566`).
- Exists: Recommendation RM has category-filtered routes and report endpoints guarded by `forecast:rm:read`; corrections retain category guards and shared save/delete operations (`apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts:59-60`; `apps/api/src/modules/application/purchase/po/candidates/candidates.service.ts:276-299`).
- Exists: correction writes lock RM-period state, require the expected version, and reject non-DRAFT Work Orders; submitted/released unit gates also apply (`apps/api/src/modules/application/forecast/rm/internal/rm-work-order.shared.ts:132-155`).
- Exists: RM report UI derives visible columns and supports ALL/SELECTED scopes; print places physical stock beside Net Stock and omits recommendation correction (`apps/web/src/features/forecast/rm/components/index.tsx:192-208`; `apps/web/src/features/forecast/rm/use.planning-report.ts:13-26`).
- Exists: Discontinue FG list pages FG rows at 20 per page (`apps/web/src/features/forecast/discontinue/components/fg-tab.tsx:67-77`).
- Reuse: RM Recommendation report builder deduplicates repeated valid selected IDs; the server rejects unknown/out-of-scope IDs and caps reports at 50,000 rows (`apps/web/src/features/forecast/rm/use.planning-report.ts:23`; `apps/api/src/lib/table-report.ts:1-15`; `apps/api/src/modules/application/forecast/rm/internal/rm-forecast.read.shared.ts:328-329`).
- Verified layout: the current mockup is a flat table grouped visually by FG, with repeated FG code/name, FG-group separators, alternating group backgrounds, stable FG/RM ordering, and no expand interaction (`.design-board/fg-recommendation-fiori.html`). This follows `docs/DESIGN.md` data-table guidance and the user's requested SAP Fiori List Report pattern.
- Not found: a dedicated FG Recommendation screen, flat FG/RM pair report, pair-based correction UI, or its permission key.
- Practice: a planning BOM calculates component requirements from finished-good demand (Microsoft, [Bills of materials and formulas](https://learn.microsoft.com/en-us/dynamics365/supply-chain/production-control/bill-of-material-bom)).
- Practice: pegging can trace component demand to parent items and forecast sources (Oracle, [Understanding Material Requirements Planning](https://docs.oracle.com/en/applications/jd-edwards/supply-chain-manufacturing/9.2/eoarp/understanding-material-requirements-planning.html)).
- Practice: no jurisdiction-specific legal requirement was identified for this internal BOM planning view; export access and correction audit follow existing ERP controls.
- Recommendation: derive pair contribution through existing BOM calculation rules, and show shared RM totals in a separate context group with an explicit repeated-total label.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Forecast reader | Read FG Recommendation and export reports | Dedicated `forecast:fg-recommendation:read`, proposed at `view` level like existing forecast read keys | all eligible FG/RM pairs | coordinator-derived default |
| RM correction actor | Correct or clear a shared RM-period recommendation through the existing Purchase candidate correction panel | Existing `purchase:*:candidate-correction` permission and guards; category is resolved from canonical RM context, with no category chooser | existing RM purchase category and sign-off scope | coordinator-derived default |

## Scope

In scope:
- A dedicated FG Recommendation page for PPIC review and RM correction, without category tabs.
- Flat rows ordered by FG code then RM code; one visible pair per FG/RM.
- One `Belum ada resep` placeholder for each eligible FG without a recipe.
- Pagination by FG so each FG material group stays together; default 20 FG groups per page, matching Discontinue FG (`fg-tab.tsx:67-77`). This is a coordinator-derived default.
- Alternating background by FG group, a separator, and repeated FG code/name.
- Pair-level BOM contribution and separately labeled shared RM recommendation context.
- CSV and print reports using the existing RM Recommendation behavior, adapted to stable FG/RM pair identities.

Out of scope:
- Category tabs or category-scoped display filtering.
- New FG sign-off or Work Order create, edit, reset, or approve actions on this page.
- A second correction record or a separate purchase action for each FG/RM pair.
- Changes to existing RM category permissions, correction scope, or sign-off state.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | Include live `ACTIVE` and `FAVOURITE` FG under current BOM eligibility; display one row per FG/RM pair, or one `Belum ada resep` row when an eligible FG has no recipe. | User decision; `recipe-bom.shared.ts:58-59` | read model | implemented |
| BR2 | Calculate each pair's contribution with current BOM conversion, units, and rounding for its FG; sum duplicate recipe lines under existing allocation rules. `FGRecipeItem` has no effective-date field. | `FGRecipeItem` schema; `materials.service.ts:48-70`; `recipe-bom.shared.ts:89+` | read model | implemented |
| BR3 | Order pairs by FG code then RM code, paginate by FG group, and keep all pair rows for one FG together on a page. | User decision; `fg-tab.tsx:67-77` supports page-size precedent | list query | implemented |
| BR4 | Show each shared RM's other eligible FG users across filters and pages; show known subtotal with `Total belum lengkap` when a contributor's forecast is missing, and distinguish missing from zero demand. | User decision; Oracle pegging practice | read model | implemented |
| BR5 | Treat shared RM totals as context, not additive pair contribution. For same-horizon contributions A=10 kg and B=15 kg, show 25 kg shared context on each relevant pair and never sum that repeated 25 kg again. | User decision | read model and reports | implemented |
| BR6 | Show this view in both FG Forecast modes and use existing BOM calculations in each mode; active mode changes the safety source, while an existing RM recommendation may use an independent RM engine source. | User decision; `recipe-bom.shared.ts:46-55`; `rm-forecast.read.shared.ts:555-566` | read model | implemented |
| BR7 | Use one start period, default four need months and three Open PO months; shared RM context comes from Recommendation RM and is labeled separately from BOM contribution. | User decision; `use.rm.ts:157-175`; `index.tsx:221` | query and read model | implemented |
| BR8 | Read and export require dedicated `forecast:fg-recommendation:read` at proposed `view` level, following existing forecast read keys. Corrections use the server-resolved existing RM purchase category and its `purchase:*:candidate-correction` key and scope guards; hide the action when unauthorized. | Coordinator-derived default; `permissions.ts`; existing candidate routes and correction service | route and service | implemented |
| BR9 | Corrections use the existing Work Order correction proposal workflow, expected-version concurrency, transaction/audit behavior, sign-off gates, and Work Order state restrictions. Do not add correction powers or write Work Orders from this page; updates remain one shared RM-period correction visible from every FG using that RM. | `rm-work-order.shared.ts:132-155`; `candidates.service.ts:276-299`; `wo-signature/flow.md:18,23-24` | correction service | implemented |
| BR10 | Provide CSV and print for ALL filtered rows across pages and SELECTED visible data rows, identified by stable FG/RM pair identity; preserve selection across pages and clear it when filters change. Every visible data row is selectable, including `Belum ada resep` placeholders, each with a distinct stable FG placeholder identity; placeholder exports leave RM and amount fields blank. Repeated valid selected IDs are deduplicated; unknown/out-of-scope IDs fail. | Coordinator-derived default; RM report pattern `use.planning-report.ts:13-26,23` | report service and UI | implemented |
| BR11 | Reports include visible data columns and FG/RM attribution plus the shared-total label; print keeps physical stock beside Net Stock when applicable, omits procurement correction, and uses neutral grayscale. | User decision; `index.tsx:192-208` | report builder | implemented |
| BR12 | Apply the standard 50,000-row cap and validate selected pair membership; unknown/out-of-scope identities cannot broaden or alter report results. Repeated valid selection IDs are deduplicated like RM Recommendation. | `use.planning-report.ts:23`; `rm-forecast.read.shared.ts:328-329` | report service | implemented |

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given an eligible FG with two recipe materials and another eligible FG with no recipe, when the page loads, then it shows two pair rows and one `Belum ada resep` placeholder. Given a deleted or ineligible FG, when data loads, then no row appears for it. | `/forecast/fg-recommendation` | QA black box |
| AC2 | BR2 | Given one FG uses the same RM on two recipe lines, each with `use_size_calc = false`, with quantities 0.1 kg and 0.2 kg, when demand is 10 FG units, then the single FG/RM pair contribution is 3 kg under existing conversion and rounding. Recipe lines have no effective dates. | `/forecast/fg-recommendation` | QA black box |
| AC3 | BR3 | Given adjacent FG groups whose pair rows cross the page boundary by row count, when pagination occurs, then every row for an FG remains on one page and ordering is FG code then RM code. | `/forecast/fg-recommendation` | QA black box |
| AC4 | BR4 | Given RM X is used by eligible FG A and B on different pages, with A demand 10 kg and B forecast missing, when either pair is displayed, then shared context shows known subtotal 10 kg and `Total belum lengkap`, and missing is not rendered as actual zero. | `/forecast/fg-recommendation` | QA black box |
| AC5 | BR5 | Given A contributes 10 kg and B contributes 15 kg of shared RM X in the same horizon, when both pair rows display shared context, then each shows the 25 kg shared total and a label that prevents adding the repeated value as another pair contribution. | `/forecast/fg-recommendation` | QA black box |
| AC6 | BR6 | Given FG Forecast is active and then inactive, when the FG Recommendation page reads the same eligible FG, then pair needs use existing BOM calculations in both cases and the active setting selects the existing safety source; RM context follows its existing recommendation source. | `/forecast/fg-recommendation` | QA black box |
| AC7 | BR7 | Given no period is selected, when the view opens, then one start period applies to all rows with four need months and three Open PO months; RM context is labeled apart from BOM contribution. | `/forecast/fg-recommendation` | QA black box |
| AC8 | BR8 | Given an actor without `forecast:fg-recommendation:read` calls the list or report route directly, when the request is made, then access is denied. Given a user lacks permission for the RM's server-resolved purchase category, then the correction action is hidden and a direct correction request is denied by existing guards. | `/forecast/fg-recommendation` | QA black box |
| AC9 | BR9 | Given FG A and B use RM X in one period, when an authorized correction proposal is saved from A, then B and Recommendation RM show the same proposal. Given a stale version or a disallowed Work Order/sign-off state, then save is rejected; no new correction capability or Work Order write is performed. | `/forecast/fg-recommendation` | QA black box |
| AC10 | BR10 | Given filtered rows span multiple pages, when ALL export is requested, then every current visible data row is included once. Given selected visible pair rows and recipe placeholders across pages, when SELECTED export is requested, then exactly those identities are included and placeholders have blank RM/amount fields; repeated valid IDs deduplicate and unknown/out-of-scope IDs fail. Changing a filter clears selection. | `/forecast/fg-recommendation` | QA black box |
| AC11 | BR11 | Given visible columns include Net Stock and procurement correction, when CSV and print are generated, then reports retain pair attribution and shared-total labeling; print places physical stock beside Net Stock where applicable and omits procurement correction. | `/forecast/fg-recommendation` | QA black box |
| AC12 | BR12 | Given a report exceeds 50,000 rows or contains an unknown/out-of-scope selected identity, when report generation runs, then the request is rejected without returning broadened data. Repeated valid selected IDs resolve once. | `/forecast/fg-recommendation` | QA black box |
| AC13 | BR3 | Given the FG Recommendation List Report loads, then it uses a flat table with stable FG/RM ordering, repeats FG code/name on each row, alternates visual treatment by FG group, separates groups with a border, and offers no expand interaction. | `/forecast/fg-recommendation` | Visual QA against current screen and approved mockup; `docs/DESIGN.md` |

QA scope: report needed: black box AC1–AC13, white box BR1–BR12.

## Abuse cases

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Read without permission | Call list or report endpoint directly without the dedicated read permission | Deny access before returning pair data | S01 | route test | planned |
| AB2 | Correct outside category or scope | Submit correction for an RM outside the actor's existing category/scope | Existing category and scope guard rejects the write | S01, S05 | route test | planned |
| AB3 | Stale correction | Save an old expected version after another user updates the RM-period correction | Reject stale version; retain one shared correction | S11 | service test | planned |
| AB4 | Cross-scope read | Request a pair from another organization or deployment | No organization boundary exists in this feature; no cross-scope claim is made | S09 | N/A — global ERP data scope | planned |
| AB5 | Duplicate contribution or purchase | Treat the repeated shared RM total as additive, or attempt per-pair correction that creates a separate purchase | Pair contribution remains distinct; correction remains one RM-period record | S10, S11 | service and report tests | planned |
| AB6 | Forge report selection | Submit an unknown, stale, duplicate, or over-cap pair selection | Validate exact membership and the 50,000-row cap; reject the report | S18 | report service test | planned |
| AB7 | Missing recipe or forecast | Omit recipe/forecast data so it is interpreted as a valid zero | Show the recipe placeholder or known subtotal with incomplete-total state | S10 | service test | planned |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| D10, FD04 | Default to 20 FG groups per page | Coordinator-derived default; keeps each FG's RM rows together and matches Discontinue FG page size |
| S01 | Use dedicated `forecast:fg-recommendation:read` at `view` level; retain existing category-based `purchase:*:candidate-correction` permissions | Coordinator-derived default; category-free display must not broaden correction scope |
| S11 | Use the existing Work Order correction proposal workflow for one shared RM-period correction; no new correction capability or Work Order write | Coordinator-derived default; a pair is attribution context, not a separate purchasing decision |
| S18 | Support ALL and SELECTED scopes; select all visible rows including recipe placeholders, deduplicate repeated valid IDs, reject unknown/out-of-scope IDs, and apply the shared 50,000-row cap | Coordinator-derived default; match RM Recommendation report behavior while preserving stable pair and placeholder identities |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | User decision, 2026-12-03 |
| C2 | Actors, permissions, scope | Clear — proposed read key and level follow existing forecast read keys; correction uses server-resolved RM category permission and hides unauthorized action | Coordinator-derived defaults; `permissions.ts`; existing correction guards |
| C3 | Scope and non-goals | Clear | User decision, 2026-12-03 |
| C4 | Rules and examples | Clear | User decisions; existing code paths listed above |
| C5 | Data, lifecycle, delete strategy | Clear — stable FG/RM pair identity; distinct FG placeholder identity; placeholder export fields blank | Coordinator-derived defaults; `FGRecipeItem` and report behavior |
| C6 | States and transitions | Clear — existing correction proposal and Work Order state/sign-off guards apply | `rm-work-order.shared.ts:132-155`; `wo-signature/flow.md:18,23-24` |
| C7 | UX flow and list mode | Clear — List Report, flat grouped table, 20 FG groups per page; correction action follows existing category authorization | Coordinator-derived defaults; mockup `.design-board/fg-recommendation-fiori.html`; `docs/DESIGN.md` |
| C8 | Edge, failure, and abuse cases | Clear | User decisions; existing table-report membership guard |
| C9 | Integrations and background work | N/A — read/report view and existing synchronous correction path; no new integration or job requested | User decision |
| C10 | Non-functional, privacy, compliance | Clear | 50,000-row cap; no jurisdiction-specific rule identified for this internal BOM view |
| C11 | Impact on modules and contract | Clear | Forecast BOM, Forecast RM, purchase correction, shared report path findings above |
| C12 | Terminology | Clear | `docs/product-context.md` domain vocabulary |
| C13 | Completion signal | Clear | AC1–AC13 map to QA black-box cases and white-box rules |

## Clarifications

### Session 2026-12-03

- Coordinator-derived defaults (2026-12-03): use `forecast:fg-recommendation:read` at `view` level; resolve existing RM purchase category from canonical RM context and hide correction without its `purchase:po:<category>:candidate-correction` permission; reuse the existing correction proposal flow only.
- Coordinator-derived defaults (2026-12-03): all visible data rows, including placeholders, are selectable; use stable FG/RM pair identity and a distinct FG placeholder identity; export blank RM and amount fields for placeholders. Encoding remains a design decision.
- Verified layout acceptance (2026-12-03): List Report as a flat table; stable FG/RM ordering; repeat FG code/name; alternate and separate FG groups; no expand interaction. Evidence: existing screen and `.design-board/fg-recommendation-fiori.html`.
- Confirmed state behavior: cite existing sign-off and approval guards only; correction proposals do not add correction powers or write Work Orders.

## Ready

Ready: 2026-12-03, user

Next: SA

## Implementation

Implemented on `feature/fg-recommendation` without an execution plan under the user's direct request for this temporary feature. The table, read and report endpoints, and canonical correction dialog are present. Service and route test coverage remains a review gap before merge.

## Implementation note

Implementation is on `feature/fg-recommendation`. The Full design is implemented without a plan because the user explicitly requested a direct temporary-feature execution. See `ui.md`, `api.md`, `flow.md`, and `data.md` for the design and implementation contract.

## Design notes

- Full design proposes a typed stable pair/placeholder identity. Contract lock confirms its encoding against the shared report request schema.
- Permission matrix and technical details are in `ui.md` and `api.md`.
