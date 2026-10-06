# Recipes BOM — Forecast Calculation and Material Detail

Date: 2026-10-06
Branch: `feature/recipe-bom-forecast` (base: `main`)
Status: Written specification approved by user on 2026-10-06 at 10:42 WIB.

## 1. Outcome and approved decisions

Integrate operational BOM calculations into Recipes. Users follow one flow:
FG list → expand ingredients → select RM → inspect material allocation across
all relevant FG, matching the legacy BOM interaction and supplied KTP-PEL screenshot.

Approved in the design conversation:

- Integrate into Recipes instead of adding a separate BOM menu.
- Show historical issuance, monthly Forecast, and Safety Stock on the FG list.
- Show recipe quantity, monthly RM requirements, and Safety × BOM in expanded rows.
- Material detail includes stock, total requirements, stock gap, purchase price,
  affected FG count, allocation rows, and totals.
- Use current Forecast calculations, including its FG stock allocation.
- Take Safety Stock from Forecast; do not recompute the legacy three-month formula.
- Keep calculation precision; display at most six fractional digits. Sum before
  presentation rounding.
- Use one period/source across list, expanded rows, and material detail; count
  repeated ingredient lines and deduct RM stock once after aggregation.
- Explicitly distinguish missing Forecast from a recorded zero.

Technical defaults below form part of this written review. They are proposed
implementation details, not claims that the behavior already exists.

## 2. Evidence and existing behavior

Legacy checkout: `/Users/mikaeladityan/Documents/projects/mandalika/erp`.

| Source | Verified behavior |
| --- | --- |
| `api/src/module/application/bom/bom.service.ts` | FG-grouped list; RM detail aggregates active recipe usages; Forecast × quantity × optional size; RM stock gap |
| `app/src/components/pages/bom/table/column.tsx` | Expand ingredients, then link each material to `/bom/:material_code` |
| `app/src/components/pages/bom/detail.tsx` | Inventory cards, supplier/price, allocation table, monthly totals, Safety Stock |
| `app/src/app/(application)/bom/server/use.bom.ts` | Horizon is part of list/detail query keys |

Legacy defaults to the current UTC month, reads four prior issuance months,
and forces at least four forecast periods. Its horizon preference is stored in
localStorage. Its calculations mix integer floor/round with unrounded values.
Those rounding and hidden minimum-horizon behaviors are replaced by the approved
precision and visible-horizon rules. Legacy booking of RELEASED production orders
is not available merely because legacy code references it.

Current sources, relative to this repository:

- `packages/shared/src/forecast/recipe/recipe.schema.ts`: composition-only recipe contract.
- `apps/api/src/modules/application/forecast/recipe/recipe-read.shared.ts`: recipe mapping.
- `apps/web/src/features/forecast/recipe/components/recipe-material-details.tsx`: composition-only expand.
- `apps/api/src/modules/application/forecast/internal/forecast.read.shared.ts`: batched Forecast reads.
- `apps/api/src/modules/application/forecast/internal/forecast.mapper.utils.ts`: operational monthly
  Forecast projection and anchor-period Safety Stock.
- `apps/api/src/modules/application/forecast/internal/forecast.stock-allocation.utils.ts`:
  canonical stock allocation; reuse its behavior without changing its formula.
- `apps/api/src/modules/application/inventory/rm/stock/stock.service.ts`: latest stock
  at or before a period, per RM/location.
- `apps/web/src/features/forecast/use.forecast.ts`: URL-based horizon, default four.

Live legacy URL could not be opened by the web tool. Evidence is local source plus
the user-supplied screenshot; no live data or visual verification is claimed.
Root `RTK.md` referenced by user instructions was not found.

## 3. Scope and boundaries

Add read-only calculations and RM detail under the existing Recipes navigation.
Keep recipe editing, duplicate-line support, imports, missing-recipes tab,
composition CSV/print contracts, and existing permissions for mutations intact.
Calculated BOM export is outside this change.

No Forecast run/finalize action, RM Forecast persistence, stock adjustment,
production reservation, PO calculation, or new menu is introduced. BOM reads do
not mutate Forecast, Safety Stock, inventory, recipes, or their timestamps.

Recipes remain visible under their existing list eligibility rules. Calculation
eligibility follows current Forecast (`ACTIVE`/`FAVOURITE`, non-deleted), including
General and Others. Ineligible FG show an unavailable calculation state and do
not contribute stale Forecast to RM totals. Exclude deleted RM from calculation;
show invalid composition references explicitly instead of silently treating them as demand.

## 4. Period and navigation contract

- Start at the current UTC month on fresh entry, matching legacy.
- Horizon range: 1–12, default 4. Exactly that many months enter tables and totals.
- Historical display: the four months immediately before the anchor month.
- Use `start_month`, `start_year`, and `horizon` in URL/API state. Resolve the
  initial month once through the route/data boundary; avoid separate browser and
  server clocks creating different periods during hydration.
- No independent BOM period picker in this scope. Explicit URL anchors make
  detail links and reload reproducible. Existing Forecast period-range validation applies.
- Current Forecast has no global horizon setting. Preserve its horizon when
  navigating from Forecast into Recipes; a direct Recipes entry without a horizon
  uses 4. Carry all three values from Recipes into RM detail and back. Do not add
  an implicit database setting or claim cross-tab preference synchronization.
- Keep existing per-tab search/sort/page state on return. Detail calculations are
  independent of the list page/search: all eligible FG using that RM contribute.

## 5. Calculation contract

For each FG, reuse the same operational read projection as Forecast for the same
anchor and horizon. Do not read `Forecast.final_forecast` directly as an assumed
net demand: MODEL and PERCENTAGE persisted values have different semantics.

```text
factor(line) = FG size if use_size_calc, otherwise 1
RM requirement(FG, line, month) = operational Forecast(FG, month) × quantity(line) × factor(line)
RM safety(FG, line) = Forecast anchor safety_stock(FG) × quantity(line) × factor(line)
RM actual(FG, line, history month) = FG issuance(month) × quantity(line) × factor(line)
RM allocation(FG, month) = sum of all matching ingredient-line requirements
RM monthly total = sum of allocations from all eligible FG
RM total requirement = sum of monthly totals within the visible horizon
stock gap = available RM stock − RM total requirement
```

Use the existing BOM size fallback of 1 when the FG size is absent; an explicit
size value is preserved. Do not infer special conversions from names or barcodes
such as KTP-PEL. Duplicate recipe lines each contribute, then combine into one FG
allocation row in material detail. Count affected FG by distinct FG ID.

Safety is the anchor-period `safety_stock` returned by current Forecast, converted
once per recipe line. It is displayed separately and is not added to requirements
again. The material detail safety total is the sum of converted FG safety values.
Historical issuance uses current FG issuance semantics, not copied legacy cutoff SQL.

Use decimal arithmetic for BOM multiplication/aggregation. Do not floor, ceil,
or round each ingredient/month before summation. Serialize finite numeric values
consistent with existing shared DTOs, and format with up to six decimals in UI.
Tests must cover fractional quantities and the supported serialization range;
reject non-finite calculation results instead of returning invalid JSON numbers.

### Missing values

Each monthly calculation carries availability separately from its value. A missing
Forecast displays `Belum ada Forecast`; a stored zero displays zero. Known periods
still contribute, but totals are marked incomplete if any eligible contributing
FG lacks a period. Never claim `Stok Mencukupi` from an incomplete total.

Missing Safety Stock is identified separately from zero; it does not block known
Forecast requirements. Missing history uses current issuance zero semantics.
No eligible usages: empty allocation table, zero requirement, zero affected FG.

### Stock and material metadata

Available RM stock uses current inventory semantics: sum the latest `RMStock.qty`
at or before the anchor month per location, never sum historical snapshots or
include future snapshots. Preserve the current inventory location rules.
No stock record contributes zero. This is physical stock; do not invent legacy
production-order reservations or subtract Open PO.

Deduct RM stock only in the material-level gap. Per-FG allocation stays gross of
RM stock. Stock 15 and requirements 50 + 40 therefore give requirement 90 and gap -75.

Preferred supplier supplies purchase price/category/source metadata where available.
Choose deterministically by supplier-material ID if existing data has multiple
preferred rows. Missing supplier/price displays `—`, not a fabricated zero price.
Status is sufficient when complete total ≤ stock; otherwise insufficient, or
incomplete when Forecast coverage is missing. Zero requirement has no division-by-zero progress.

## 6. UI

The existing Recipes list gains four history columns, horizon Forecast columns,
and Safety Stock. Retain composition metadata and existing editing controls.
Expanded rows retain all ingredient lines and show monthly requirement plus
Safety × BOM. RM name/code links open material detail using RM slug, so a null
barcode does not prevent navigation.

Proposed detail route: `/forecast/recipe/materials/$rm_slug`.
Header shows RM identity, supplier metadata, and exact horizon range. Summary
cards show stock, total requirement, gap, sufficiency/coverage, price, and distinct
FG count. Allocation table shows FG code/name, four history months, horizon
requirements, Safety Stock, and a footer with per-column totals.

Use semantic UI tokens and existing shadcn components. Desktop places summary
beside allocation; mobile stacks them with horizontal scrolling confined to the
table. Loading, retryable error, 404, missing Forecast, empty usages, and forbidden
states are explicit. Expand and RM links support keyboard navigation and visible focus.

## 7. API and shared contract proposal

Existing recipe base: `/api/app/forecast/recipe`. Canonical contracts remain in
`packages/shared/src/forecast/recipe/`; BE files only re-export wire schemas.

| Method/path | Input | Result |
| --- | --- | --- |
| GET `/` | Existing filters plus anchor/horizon | Existing paginated recipes enriched with calculation projection |
| GET `/materials/:rm_slug` | RM slug plus anchor/horizon | Material metadata, stock, coverage, periods, complete FG allocations, totals |

Register the specific material route before `/:fg_slug`. The existing FG detail
and mutation response shape remain composition-focused; use an optional nested
calculation projection on the shared recipe response for enriched list reads.
The missing-recipes tab does not trigger unnecessary Forecast queries.

Shared response contracts explicitly define ordered `{month, year}` periods,
monthly value/availability, converted ingredient requirements, anchor safety,
coverage state, stock, aggregate totals, and material allocation rows. Each new
schema has its matching DTO. No unused Request schema for the GET-only detail.
Use the generic `PaginatedResponse` for new paginated contracts; avoid unrelated
migration of old wrappers.

200: standard `sendSuccess` envelope. 401: unauthenticated/inactive account.
403: missing permission. 422: invalid query/slug/range. 404: RM absent or deleted.
Empty allocations return 200. Validation messages use Bahasa Indonesia.

Authorization proposal: existing `forecast:recipe:read` permits BOM calculations
and stock summaries; reuse the Recipes route guard/sidebar. Supplier and price
metadata additionally require `inventory:rm:read`; omit restricted fields in the
controller and hide their UI, with an explicit access flag. No new permission key.
Existing mutation permission checks remain. Validate with non-system role fixtures.

## 8. Architecture, consistency, and performance

```mermaid
flowchart LR
    Route[Recipes or RM detail route] --> Query[Shared queryOptions and apiFetch]
    Query --> HTTP[Validated route and thin controller]
    HTTP --> Service[BOM read service]
    Service --> Reads[Batched recipe, Forecast, safety, issuance, stock reads]
    Reads --> Projection[Canonical Forecast projection]
    Projection --> Decimal[Decimal BOM conversion and aggregation]
    Decimal --> DTO[Shared response contract]
    DTO --> UI[List, expand, material detail]
```

Reuse internal Forecast read/projection helpers; do not call a sibling public
service per FG or create a second formula implementation. If extraction is needed,
keep database-independent math separate from typed service-owned batch reads.
Respect architecture rules on service imports and business-agnostic `lib` files.

List calculations load only paged FG with batched ingredients/Forecast/stock/history.
Material detail loads all usages for one RM, regardless of the originating list
page. No per-FG/month SQL calls. Fetch coherent read inputs within a repeatable-read
transaction where multiple reads form one response; totals derive from the exact
returned allocations. Separate requests reflect fresh data, not a new snapshot lock.

Cache keys include anchor, horizon, scope, and slug. Recipes edits/import completion,
Forecast mutations, and stock mutations invalidate relevant BOM reads through shared
query-key helpers; active views refetch on focus. Do not import cross-feature FE services.

Inspected existing models cover data needs: `FGRecipe`, `FGRecipeItem`, `Forecast`,
`FGSafetyStock`, `FGIssuance`, `FGStock`, `RMStock`, `RawMaterial`, and `SupplierMaterial`.
No new storage model is planned. Existing recipe RM index, FG-period unique keys,
and RM stock period/location indexes cover lookup shapes; verify query plans before
implementation handoff and document any newly necessary index migration separately.

## 9. Acceptance and verification

1. List → expand → RM detail preserves period/horizon and back-navigation filters.
2. General and Others calculations equal their Forecast projections for the same
   FG/period, covering MODEL/PERCENTAGE, draft/finalized, and stock changes.
3. Example: Forecast 100, recipe 0.125, size 2 with flag true gives 25;
   flag false gives 12.5. Safety 8 gives 2 or 1 respectively.
4. Two lines with quantities 0.1 and 0.2 both contribute; one FG appears once in
   material detail. Multiple FG sharing RM aggregate before the one stock deduction.
5. Decimal requirements below one remain visible; raw totals precede UI rounding.
6. Horizon 1, 3, 4, and 12 each produce exactly that many periods and correct totals;
   December-to-January rollover works, and history always has four periods.
7. Missing Forecast differs from zero, totals expose incompleteness, and missing
   Safety or supplier metadata does not fabricate values.
8. RM stock excludes future snapshots and counts one snapshot per location.
9. Route tests cover 200/401/403/404/422, real response parsing through shared Zod,
   field-level metadata permissions, duplicate lines, and constant query count.
10. Refresh invalidation after recipe/Forecast/stock changes prevents stale active BOM.
11. Existing Recipes CRUD/import/export/missing-tab tests continue to pass.
12. Browser evidence, if authorized, covers desktop/mobile, keyboard, loading/error,
   URL, actual API params, displayed calculations, reload, and back navigation.

Apply RED/GREEN for backend, shared schemas, and FE service/query/state logic.
Presentation uses visual verification; existing component suites remain required.
Before implementation, verify isolated test DB/Redis targets and backups, assign one
runner owner, and serialize heavy gates. Run affected regressions first, then required
typecheck, check, test, build, security and code reviews after code stabilizes. Report
local, browser, and remote CI evidence separately. Browser verification requires the
explicit opt-in from `frontend-testing`; none has been requested for this scope yet.

This document-only phase runs workflow, reference, and diff checks. It does not
run application tests/builds or claim implementation readiness.

## 10. SOP Compliance

| Backend rule | Applies? | Design compliance |
| --- | --- | --- |
| Shared schemas / BE re-export (R005/CS1) | Yes | All wire contracts in `@erp/shared`; no BE/FE mirrors |
| Base pairs / no derived exports (R005) | Yes | Matching DTOs; GET-only detail has Query/Param/Response and no dead Request |
| Mutation audit (R002) | N/A | Added endpoints are GET-only; existing mutations unchanged |
| Multiple mutations transaction (R003) | N/A | No new writes; coherent reads use read transaction |
| Single mutation errors (R007) | N/A | No new writes |
| Standard response (R004) | Yes | Thin controller uses `sendSuccess` |
| Default route export (R006) | Yes | Existing Hono router plus specific material route |
| DB isolation (D1) | Yes | Prisma access in service-owned read layer only |
| Layers/names/cycles (L1-L3,N1/N2,B1,C1,C2,S1) | Yes | Typed internal helpers; no sibling public service calls or module imports in lib |
| Index design | Yes | Verify existing FK/period indexes and query plans; no new columns planned |
| SQL safety | Yes | Parameterized SQL, typed rows, bounded validated filters |
| Status codes | Yes | 200/401/403/404/422 matrix above |
| Type safety (R001/R008) | Yes | Concrete DTOs/Prisma types; no any or forced double casts |
| Strict boundaries (R009/F007) | Yes | `zQueryNumber`, `zDate`, strict numeric fields, Indonesian validation |
| Unit/integration testing | Yes | Math, real DB service, authenticated routes, query count and serialization |
| Import pipeline | N/A | No pipeline changes; retain regression coverage and invalidate BOM on completion |
| CSV export | N/A | Composition export unchanged; calculated BOM export excluded |

| Frontend rule | Applies? | Design compliance |
| --- | --- | --- |
| Type safety (F001) | Yes | Shared DTOs and narrowed errors, no any |
| Concrete returns (F006) | Yes | Explicit service return contracts |
| Mutation-hook names (F002) | N/A | No new mutations; existing hook naming retained |
| Component size (F003, advisory) | Yes | Separate summary, allocation table, and expanded material components |
| Mutation generics (F004) | N/A | No new mutation hooks |
| No schema mirrors (F005) | Yes | Direct shared imports; route-only state adapter remains UI-specific |
| No coercion (F007) | Yes | Shared validated URL helpers |
| Cross-feature services (FS1) | Yes | Shared query-key helpers for invalidation, no service imports |
| Layer direction (FL1-FL3) | Yes | Service → queryOptions → hooks → components; thin route |
| Leaf naming (FN1) | Yes | Existing recipe feature or mirrored material submodule with leaf names |

RBAC: explicit backend checks and FE guard, escaped text rendering, no credential
storage changes, and no new public env secrets. UI follows semantic tokens and
mobile-first tables, not legacy hardcoded colors.

## 11. Documentation, handoff, and review

Implementation updates Recipes API README, frontend integration, the existing
`docs/testing/forecast-recipe-fe-uit.md`, module task tracking, CHANGELOG, and the
local Postman collection. Describe planned endpoints as planned until implemented;
document actual shared Zod and error messages after contract authoring. No cloud
Postman publishing is authorized. README env/script updates are unnecessary unless
implementation introduces such changes; no new env/script is planned.

Self-review: checked scope, period alignment, duplicate aggregation, source semantics,
precision, missing data, permissions, availability, and SOP rows. No placeholder
requirements remain. Written review must specifically cover the technical defaults:
URL-based horizon handoff, Forecast eligibility, RM inventory snapshot semantics,
and supplier/price permission gate.

Written review approved. Next artifact: execution plan through `writing-plans`.
Execution mode and executor remain unselected until that plan is complete and
approved. This spec approval does not select an execution mode.


## 12. Superseding user correction — 2026-10-06, 14:09 WIB

User explicitly approved: “Ya, ikuti perhitungan legacy penuh”. This section supersedes the prior precision, horizon, safety-source and eligibility decisions above. Authority: `/Users/mikaeladityan/Documents/DEVELOPMENT/mandalika`; its BOM service/detail UI are byte-identical to the earlier projects checkout. Continue FULL EXECUTION / Inline; no executor/branch restart.

- Legacy grouped list: Product, Materials expand, Sales 4 months, Forecast grouped months, Safety target and retained authorized editing actions. Expanded material panel: identity/code, BOM Qty, grouped Needs Buy, Safety × BOM. Material detail follows the supplied legacy hierarchy.
- Effective horizon = max(4, requested horizon), with selected anchor preserved. Display and requests use the effective horizon.
- Forecast input uses Flamboyan's canonical gross MODEL/PERCENTAGE semantics, then legacy chronological opening-FG-stock allocation once. Legacy final_forecast already stores the net result; Flamboyan raw final/base columns cannot be blindly treated as net. Scope correction to BOM, record the different existing shared Forecast behavior for a separate cross-module audit.
- Round net Forecast to nearest integer, then floor quantity × optional FG size per recipe line before aggregating. Flagged absent/zero size uses 0, matching legacy. Historical material equivalents floor the product per line without rounding actual issuance first.
- Safety = round(latest three actual issuance months average × safety fraction). Convert Flamboyan percentage points to fraction; use Others 25% when no positive explicit safety percentage. Display separately; floor safety × each recipe line.
- Missing Forecast/history yields available zero as legacy; Safety derives from actual history even without persisted FGSafetyStock. ACTIVE, non-deleted FG contribute; FAVOURITE remains visible but does not contribute legacy BOM demand. Distinct FG and repeated-line aggregation remains stable.
- Detail RM stock = max(0, sum exact anchor-month location stock). Legacy subtracts RELEASED production booking; Flamboyan has no corresponding production reservation model. Booking parity is an explicit unsupported domain gap; do not fabricate a booking total or add a production module. Purchase currency and commercial authorization remain verified.
- Preserve validated shared contracts, pure services, coherent transaction reads, safe SQL, and previous cache corrections. Native supplier currency remains approved; do not restore legacy's misleading IDR label.

Verification: source-grounded examples and RED/GREEN per calculation rule, real DB Recipes scope, shared gate and affected FE tests; fresh FE/API typecheck/check/build after final stabilization. Existing browser no remains in force; do not claim pixel or live cross-ERP database parity. Local erp_v1 currently contains no KTP-PEL or Peluru RM/FG; legacy checkout has no .env, so live same-row numeric parity is unavailable.
