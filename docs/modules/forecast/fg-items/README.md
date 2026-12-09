# Forecast FG on items (item slice S8)

Status: implemented on `feature/item-s8-forecast-fg` ([plan](../../../plans/2026-12-08-item-s8-forecast-fg.md))
Owner modules: backend `apps/api/src/modules/application/forecast/` (FG part: root, `run/`, `settings/`, `sales-analytics/`, `internal/`, `recipe/` retirement), `apps/api/src/modules/integration/forecast-group/`, `apps/api/src/modules/application/item/` (Forecast Group on the FG item), `apps/api/src/modules/application/inventory/fg/` (group fields removed); contract `packages/shared/src/forecast/`, `packages/shared/src/integration/forecast-group/`, `packages/shared/src/item/`; frontend `apps/web/src/features/forecast/`, `apps/web/src/features/item/`
Base path: `/api/app/forecast`, `/api/app/forecast/run`, `/api/app/forecast/settings`, `/api/app/forecast/sales-analytics`, integration `forecast-group`
Branch: `feature/item-s8-forecast-fg` (from `staging` f8edaf640)
Job: item slice S8, order 1 of the module moves ([item slices → Principle and order](../../item/slices-todo.md#principle-and-order-user-2026-12-07))

## Purpose

The FG Forecast plans FG items, not `finish_goods`. The existing forecast module, routes, menu, and screens change in
place on `staging`. The forecast tables keep their rows and get an `item_id` key. Production gets the change only at
the final release, after the release gate comparison.

## Problem and impact

- **Problem.** The FG Forecast reads `finish_goods`, `fg_issuances`, and `fg_stocks`. Items have their own issuance
  (S1b), stock (S7, ADR 0023), and recipe (S3a, F1), but no forecast. RM Recommendation (S3b), PO (S4), and Prodev
  (S9) cannot move to items until the FG Forecast does.
- **Who has it.** PPIC planners (Forecast FG, Others, Settings, Sales Analytics), item editors (Forecast Group on the
  FG item), and the clients of the integration API `forecast-group`.
- **Outcome.** A planner runs, adjusts, finalizes, and exports the FG Forecast of FG items from item issuance and item
  stock. Settings and the FG item assign the parameters and the Forecast Group.
- **Success signal.** On a production clone after the S12 migration script, the FG Forecast per SKU and month of the
  `staging` build equals the `main` build, except the intended differences below (release gate, decision item 8).
- **Non-goals.**
  - BOM projection (`forecast/recipe/recipe-bom.shared.ts`, `lib/planning/recipe-bom.utils.ts`) on the item recipe:
    S3b (user, 2026-12-08).
  - Forecast Discontinue (`DiscontinueAnchor`, its sign-off and Work Orders): S9 (user, 2026-12-08).
  - Prodev history seed (`prodev_sales_copies`) for items: S9.
  - RM Recommendation, PO, QC, outlet module, other integration endpoints (S3b, S4, S10, S11).
  - Any change to the FG and RM master tables (`finish_goods`, `raw_materials`, their stock and issuance): untouched,
    deprecated, removed in S12 (user, 2026-12-08).
  - The S12 migration script and the comparison tool (own job).
  - Organization isolation (open decision S09).
- **Affected modules and data.** `forecast` (FG part and the old recipe screens), `integration/forecast-group`,
  `item` (Forecast Group on the FG item), `inventory/fg` (group fields removed). Tables: `forecasts`,
  `finish_good_forecast_params`, `fg_safety_stocks` (new `item_id` key, old rows kept), `forecast_groups` (kept),
  `forecast_percentages` and forecast settings (global, unchanged). Readers: `item_issuances`, item stock balances.

### Weak points of the request

1. **`staging` stops in parts between slices.** After S8, these readers of the FG forecast tables stop on `staging`
   until their slice: RM Recommendation in mode FG_BOM and the BOM projection (`rm-planning.source.shared.ts`,
   `recipe-bom.shared.ts`) until S3b; Forecast Discontinue (`discontinue.read.shared.ts`) and Prodev
   (`prodev/internal/prodev.fg.shared.ts`, `prodev/options`, `prodev/projection`, `prodev/recommendation`) until S9.
   Accepted by decision item 7 ("parts that are not moved yet can stop on `staging`"). [Certain]
2. **Prodev history seed.** The FG run reads `prodev_sales_copies` of FINISHED projections
   (`forecast/internal/forecast.run.shared.ts:685`), keyed by `fg_id`. Until S9 no item gets that seed. Dev data has
   0 rows. [Certain]
3. **No FAVOURITE on items.** FG eligibility is ACTIVE and FAVOURITE (`forecast.types.shared.ts:3`). `ItemStatus`
   has ACTIVE, NEW_LAUNCHING, DISCONTINUE only (`schema.prisma:4097`). [Certain]
4. **Item stock has no month row.** The old run reads the GOOD `fg_stocks` row of the start month, summed over every
   Warehouse and outlet (`forecast.stock.shared.ts:6-28`). Items use the live balance, so a run for a past start month
   uses today's stock. [Certain]
5. **Fresh start.** On `staging`, item issuance and stock hold hand-entered data. A forecast on `staging` proves the
   code, not the numbers. The release gate proves the numbers. [Certain]
6. **The integration member `slug` goes.** Items have no slug column (`schema.prisma:4105`). The user removed the field from the wire
   (2026-12-08): a client that reads `member.slug` breaks and must read `code` (SKU). [Certain]
7. **Mixed rows in one table.** Old FG rows (with `fg_id`, `item_id` empty) stay in the same tables as the new item
   rows. Every reader must filter on `item_id`, or old rows leak into item screens and totals. [Certain]

## Codebase findings

- Exists: the FG run never reads a recipe. `forecast/run`, `settings`, `sales-analytics`, and
  `forecast/internal/forecast.*` have no `fGRecipe` reference (grep, 2026-12-08). The BOM projection
  (`forecast/recipe/recipe-bom.shared.ts`) reads the FG forecast and `FGRecipe`; its readers are RM planning,
  `prodev/recommendation/recommendation.service.ts`, and the old recipe screens (`recipe.service.ts`,
  `recipe/materials/materials.service.ts`). [Certain]
- Exists: writers and readers of `forecasts` and `finish_good_forecast_params` (Prisma calls, 2026-12-08):
  `forecast/internal/forecast.{mutation,read,reset,run,period-lock,safety-scope}.shared.ts`,
  `forecast/settings/settings.service.ts`, `inventory/fg/{fg.service,builder/builder.service,import/bulk/bulk.upsert}.ts`,
  `inventory/shared/fg-group.shared.ts`, `prodev/{internal/prodev.fg.shared,options/options.service,projection/projection.service}.ts`,
  `integration/forecast-group/forecast-group.service.ts`. [Certain]
- Exists: FG forecast tables keyed by FG: `Forecast.fg_id` (unique `fg_id, month, year`), `FinishGoodForecastParam.fg_id`
  (PK; group, role, z, lead time, distribution and safety %), `FGSafetyStock.fg_id` (unique `fg_id, month, year`).
  `ForecastGroup` has no FG key; its members come through the params. [Certain]
- Exists: item issuance `item_issuances (item_id, item_type, channel_id, year, month, qty Decimal(18,2))`, unique per
  item, channel, and month (`schema.prisma:2568-2589`). [Certain]
- Exists: item stock live balance `readItemStockBalances` (`lib/item-stock-ledger.ts:255`) and a month read
  `readItemStockAsOf` (`warehouse/item-stock/stock/stock-read.shared.ts:364`). Outlets are item stock locations (S7f). [Certain]
- Exists: `Item` has `sku`, `type`, `name`, `status`, `category_id`, `size_id`, `gender`, `is_others`,
  `plan_purchase`, `unit_id`, `deleted_at`, and no slug (`schema.prisma:4105-4127`). [Certain]
- Exists: Outlet Safety Stock matches the outlet sales code to the FG code
  (`forecast/internal/forecast.outlet-safety-stock.shared.ts:27-32`). [Certain]
- Exists: Settings bootstrap suggests groups from `fg_name` and finds Others by FG category slug
  (`lib/planning/settings.bootstrap.engine.ts:8-10,23,210`). Sales Analytics reads `finish_goods` and `fg_issuances`
  (`forecast/sales-analytics/sales-analytics.service.ts:112,218,261`). [Certain]
- Exists: the old FG form and import set the Forecast Group (`inventory/fg/fg.service.ts`, `inventory/fg/import/bulk/bulk.upsert.ts`,
  `inventory/shared/fg-group.shared.ts`). The item FG form has no Forecast Group (`modules/application/item`: no
  reference). [Certain]
- Exists: the integration `forecast-group` member is `{ slug, code, name, role, status }`, in sections GROUP and
  UNGROUPED (`packages/shared/src/integration/forecast-group/`). The FG slug rule is `generateUniqueFGSlug`
  (`lib/fg-slug.ts:35-46`). [Certain]
- Exists: old recipe screens and import: web routes `forecast/recipe.tsx`, `forecast/recipe/`, feature
  `features/forecast/recipe/`, API `forecast/recipe/` (with `import/`). The item recipe lives in module `production`
  (S3a, F1, F2). [Certain]
- Exists: permission keys `forecast:read`, `run`, `adjust`, `finalize`, `unfinalize`, `settings`, `horizon-settings`,
  `acuan-manage`, `edar-manage`, `history-clear`. No new key is needed. [Likely]
- Dev data (local `flamboyan`, 2026-12-08): 3,472 `forecasts`, 374 params, 32 groups, 2,437 `fg_safety_stocks`,
  255 `fg_recipes`, 1,282 `fg_recipe_items`, 0 `discontinue_anchors`, 0 `prodev_sales_copies`. No local database has
  the `items` table yet; the worktree database gets it in O3. [Certain]
- Practice: ADR 0023 decision 2: the balance at time T is the sum of the ledger before T; a forecast reads the live
  balance or the ledger for a past month (`slices-todo.md` → S8 note). [Certain]
- Practice: Parallel Change (expand → migrate → contract), Martin Fowler,
  <https://www.martinfowler.com/bliki/ParallelChange.html>. S8 is the expand and migrate step on these tables
  (`item_id` added, readers moved); S12 is the contract step (`fg_id` dropped after the script fills `item_id`). [Certain]

## Intended differences (for the release comparison)

| # | Old (`main`, FG) | New (`staging`, items) | Source |
|---|---|---|---|
| ID1 | Stock = GOOD `fg_stocks` row of the start month, Warehouses and outlets | Stock = live GOOD balance at Warehouses only, for every start month | User, 2026-12-07, confirmed 2026-12-08 |
| ID2 | Eligible: ACTIVE and FAVOURITE FG | Eligible: ACTIVE FG items | `ItemStatus`, confirmed 2026-12-08 |
| ID3 | History seed from FINISHED Prodev projections | No seed until S9 | Weak point 2 |
| ID4 | Outlet Safety Stock matched to the FG code | Matched to the item SKU | User, 2026-12-07, confirmed 2026-12-08 |
| ID5 | Old recipe screens and recipe import under Forecast | Removed; the item recipe in module `production` replaces them | User, 2026-12-08 |
| ID6 | Integration member `slug` = stored FG slug | No `slug` field: members carry `code` (= SKU), `name`, `role`, `status`. Breaking for integration clients | User, 2026-12-08 (later) |

## Rollout

- Integration API `GET /api/integration/v1/forecast-groups`: the member field `slug` is removed (BR14). Before the `staging` → `main`
  release, every integration client must read `code` (SKU) instead of `slug`. The user owns the client notice and the deploy.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | The FG Forecast plans FG items with status ACTIVE that are not in Trash. NEW_LAUNCHING and DISCONTINUE items are not planned | ID2 | service | implemented |
| BR2 | The sales history of an FG item is its item issuance per month, summed over every channel | S1b | service | implemented |
| BR3 | The stock of an FG item is its live GOOD balance summed over every live Warehouse (STANDARD, QC_INCOMING, IN_TRANSIT). Outlets, RETURN, REJECT, and HOLD do not count. Every start month reads the live balance | User, 2026-12-07 | service | implemented |
| BR4 | `forecasts`, `finish_good_forecast_params`, and `fg_safety_stocks` keep their rows. Each gets an `item_id` key. Old rows keep `fg_id` with no `item_id`; no row is deleted or moved | User, 2026-12-08 | migration | implemented |
| BR5 | Every forecast screen, run, export, print, and integration read uses rows with an `item_id` only. Old FG rows never show and never count | Consequence of BR4 | service | implemented |
| BR6 | Each FG item has at most one parameter row: z value, lead time, reference and distribution %, safety %, Forecast Group, and role. Only an FG item can have one | `FinishGoodForecastParam` | service, DB | implemented |
| BR7 | Forecast Groups keep their rows. Members are FG items with a parameter row. The member count of a group counts FG item members only | User, 2026-12-07 | service | implemented |
| BR8 | Run, adjust, finalize, unfinalize, reset, history clear, CSV, print, top 6 highlight, percentage settings, and the Others allocation keep their behavior and their permission keys, on items | In place decision | service, web | implemented |
| BR9 | Outlet Safety Stock matches the outlet sales code to the item SKU | User, 2026-12-07 | service | implemented |
| BR10 | Sales Analytics reads FG item issuance. Settings bootstrap suggests groups from the item name and finds Others by `Item.is_others`. No other behavior changes | User, 2026-12-08 | service | implemented |
| BR11 | The Others tab lists FG items with `is_others = true` | `Item.is_others` | service | implemented |
| BR12 | The FG item takes the old FG behavior for the Forecast Group and the forecast parameters. A "Forecast" step of the FG item Builder sets the group, the role, z value (default 1.65), lead time (default 30), and safety % (default 0). The FG item import sets the group, z value, lead time, and safety %. The FG item list shows a "Grup Forecast" column and filter. Setting any of these needs `forecast:read` and `forecast:settings` | User, 2026-12-07, 2026-12-08 | route, service, web | implemented |
| BR13 | The old FG master (`inventory/fg`) loses its Forecast Group and forecast parameter fields (z value, lead time, safety %): form, builder step, import columns, list columns, and group chip. The API ignores these fields. It keeps the rest until S12 | User, 2026-12-08 | route, web | implemented |
| BR14 | The integration `forecast-group` response keeps its wire shape, except the member field `slug`, which is removed (items have no slug). Members are FG items: `code` = SKU, `name`, `role`, `status` from the item | User, 2026-12-07, 2026-12-08 | service, contract | implemented |
| BR15 | Before any change to `forecast-group`, a baseline test saves its current wire shape (S0.1). After S8 the baseline stays green; its only edit is the removal of the member `slug` key (user decision 2026-12-08) | Decided input, BRIEF | test | implemented |
| BR16 | The old recipe screens, menu entry, routes, and recipe import under Forecast are removed. `fg_recipes` and `fg_recipe_items` stay untouched | User, 2026-12-08 | route, web | implemented |
| BR17 | Every forecast rule that reads the FG category reads the item category with the same slug or name rule: the Hampers tab of Sales Analytics (`slug LIKE 'hampers-%'`) and the member order of the forecast list (category name patterns, size) | Key change only (user, 2026-12-08); `sales-analytics.service.ts:105`, `forecast.read.shared.ts:60-75` | service | implemented |
| BR18 | The forecast contract identifies an FG item by `item_id` in requests and paths. Responses show `item_id`, `sku`, and the item name. The screens show "SKU" | User, 2026-12-08 | contract | implemented |
| BR19 | Forecast FG Sementara (`/forecast/tmp`) reads the item forecast with `temporary_view`. It shows no Safety Stock Toko and Gudang. A Top 6 FG item (current rank) with role MAIN_BOTTLE, VIAL, or ATOMIZER reads %Safety + 100: Safety Stock FC = stored quantity + `avg_forecast` of its `fg_safety_stocks` row with `item_id`. Nothing is stored. The page has no Finalize and no Unfinalize | back-merge #841/#842/#843 | service, web | implemented |
| BR20 | The Forecast FG list, Sementara included, orders groups by sales M−1 of their Main Bottle members (item parameter `forecast_role = MAIN_BOTTLE`). The Top 6 rank and its label keep the sales of every member | back-merge #841/#842/#843 | service | implemented |
| BR21 | Member percentages ACUAN, EDAR, and Safety accept 0 to 999.99 (`FORECAST_MEMBER_PERCENTAGE_MAX`, the `Decimal(5,2)` limit) in the group, item option, and history contracts. FG Grouping shows no diagnostics panel, warning count, or "Tidak eligible" label. Eligibility stays BR1 | back-merge #841/#842/#843 | contract, web | implemented |

## Acceptance criteria

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given FG items A (ACTIVE), B (NEW_LAUNCHING), C (DISCONTINUE), D (ACTIVE, in Trash), when a planner runs the forecast for 2027-01, then only A gets rows | `/forecast` | service test |
| AC2 | BR2 | Given item A has issuance 2026-10: channel 1 = 40, channel 2 = 60, when the run reads its history, then 2026-10 = 100 | - | service test |
| AC3 | BR3 | Given item A has GOOD 50 at Warehouse W1, GOOD 30 at W2, GOOD 20 at outlet O1, RETURN 5 at W1, when the run reads stock, then stock = 80 | - | service test |
| AC4 | BR3 | Given item A has no balance row, when the run reads stock, then stock = 0 | - | service test |
| AC5 | BR3 | Given item A has GOOD 10 at the QC Warehouse and GOOD 4 at "Dalam Perjalanan", and nothing else, when the run reads stock, then stock = 14 | - | service test |
| AC6 | BR4 | Given 3 `forecasts` rows, 2 params, and 4 `fg_safety_stocks` rows with `fg_id` before the migration, when the migration runs, then the tables hold the same 3, 2, and 4 rows with the same values and an empty `item_id` | - | migration test |
| AC7 | BR5 | Given an old FG row for 2027-01 and an item row for 2027-01, when a planner opens the forecast list for 2027-01, then only the item row shows and the totals count only it | `/forecast` | service test |
| AC8 | BR6, BR7 | Given group G with no members, when a planner with `forecast:settings` adds FG item A in Settings, then A shows in G and the member count is 1 | `/forecast/settings` | route test |
| AC9 | BR6 | Given an RM item R, when a planner adds R to group G, then the API refuses it (FG items only) | `/forecast/settings` | route test |
| AC10 | BR7 | Given group G has 2 old FG members (old params) and 1 FG item member, when a planner opens Settings, then G shows member count 1 | `/forecast/settings` | service test |
| AC11 | BR8 | Given a FINALIZED forecast row of item A, when a run for the same month runs, then the row does not change | - | service test |
| AC12 | BR8 | Given a token without `forecast:run`, when it calls the run, then 403 | - | route test |
| AC13 | BR9 | Given outlet sales with code `GOR-30` and item SKU `GOR-30`, when the forecast reads Outlet Safety Stock, then item `GOR-30` gets the value; an item with SKU `GOR-30X` gets 0 | - | service test |
| AC14 | BR10 | Given FG item A with issuance 120 in 2026-10, when a planner opens Sales Analytics for 2026-10, then A shows 120 | `/forecast/sales-analytics` | route test |
| AC15 | BR10, BR11 | Given item A `is_others = true` and item B `false`, when a planner opens the Others tab, then only A shows; when Settings bootstrap runs, then A is in Others | `/forecast/others` | route test |
| AC16 | BR12 | Given an editor with `item:fg:write`, `forecast:read`, and `forecast:settings`, when the editor saves FG item A with group G, then A is a member of G | `/item/fg` | route test |
| AC17 | BR12 | Given an editor with `item:fg:write` only, when the editor saves FG item A with a group, then 403; a save without the group field succeeds | `/item/fg` | route test |
| AC18 | BR12 | Given an FG item import row with a group name that does not exist, when the preview runs, then that row is an error | `/item/fg` | service test |
| AC19 | BR13 | Given the old FG form, when an editor opens it, then it shows no Forecast Group, z value, lead time, or safety % field; when a client sends `forecast_group` or `z_value` in the body, then no parameter row changes | `/inventory/fg` | route test + UI test |
| AC19b | BR12 | Given an editor with the forecast keys opens the FG item Builder for a new item and leaves the Forecast step at its defaults, when the editor saves, then the item has a parameter row with z value 1.65, lead time 30, safety % 0, and no group | `/item/fg` | route test |
| AC19c | BR17 | Given FG items A in item category `hampers-lebaran` and B in `parfum`, both with issuance, when a planner opens the Hampers tab of Sales Analytics, then only A shows | `/forecast/sales-analytics` | route test |
| AC19d | BR18 | Given FG item A with `item_id` X, when a planner resets the forecast of A for 2027-01 with path `/forecast/reset/X`, then the rows of A are reset; a path with an unknown id returns 404 | `/forecast` | route test |
| AC20 | BR14 | Given group G with FG items "Rose EDP 100 ml" (SKU `RS-100`) and "Lily EDP 50 ml" (SKU `LL-50`), when an integration client reads `forecast-groups`, then G has 2 members `{ code: "RS-100", name: "Rose EDP 100 ml", … }` and `{ code: "LL-50", … }`, and no member has a `slug` key | - | route test |
| AC20b | BR14 | Dropped 2026-12-08 (the member `slug` is removed; no slug is computed) | - | – |
| AC20c | BR5, BR14 | Given group G has one old FG member (param row with `fg_id`, no `item_id`) and FG item A as a member, when a client reads `forecast-groups`, then G has 1 member (A) and `member_count` = 1 | - | route test |
| AC21 | BR15 | Given the baseline file saved before the change, when the suite runs after S8, then the wire shape (keys, types, null, envelope, status codes) matches it | - | baseline test |
| AC22 | BR16 | Given a planner with `forecast:read`, when the planner opens the Forecast menu, then no recipe entry shows, and `GET /api/app/forecast/recipe` returns 404 | `/forecast` | route test + visual |
| AC23 | BR19 | Given a Top 6 group with a Percentage FG item of role MAIN_BOTTLE and a Toko addition, when the planner opens `/forecast/tmp`, then Safety Stock FC = stored + `avg_forecast`, no Toko or Gudang value shows, and the stored rows do not change | `/forecast/tmp` | API test (`forecast.safety-addition.test.ts`) + hook test |
| AC24 | BR20 | Given group A with more Main Bottle sales M−1 and group B with more sales of all members, when the list loads, then A comes before B and B keeps the higher Top 6 rank | `/forecast` | API test (`forecast.service.test.ts`) |
| AC25 | BR21 | Given a member with Safety above 200, when the planner opens and saves the group with Safety 999.99, then the detail loads and the save succeeds; a value above 999.99 is rejected | Forecast Settings → FG Grouping | route test (`settings.routes.test.ts`) + schema test |

QA scope: report needed: black box AC1–AC25 (with AC19b–AC19d, AC20c; AC20b dropped), white box BR1–BR21.

## Abuse cases

| ID | Case | Guard |
|---|---|---|
| AB1 | A user without `forecast:settings` moves an item into a group through the item form or import | The item routes check `forecast:read` and `forecast:settings` before a group write (BR12, AC17) |
| AB2 | A run is started twice at the same time | The existing run lock and queue job id stay (`run/queue/run.queue.ts`) |
| AB3 | A reader forgets the `item_id` filter, and old FG rows inflate a total | BR5; AC7 and AC10 test the filter |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | This README |
| C2 | Actors, permissions, scope | Clear | Existing keys (Codebase findings) |
| C3 | Scope and non-goals | Clear | User, 2026-12-08 |
| C4 | Rules and examples | Clear | BR1–BR18, AC1–AC22 (with AC19b–AC19d, AC20b, AC20c) |
| C5 | Data, lifecycle, delete | Clear | BR4 (rows kept, `item_id` added; S12 fills and drops `fg_id`) |
| C6 | States and transitions | Clear | DRAFT, ADJUSTED, FINALIZED unchanged |
| C7 | UX flow and list mode | Clear | Same screens and list modes; FG code shows as SKU; groups in Settings and on the FG item (BR12) |
| C8 | Edge, failure, abuse | Clear | AB1–AB3, weak points 6 and 7 |
| C9 | Integrations and background | Clear | BR14, BR15; run queue unchanged |
| C10 | Non-functional | Clear | Volume: 374 FG params in dev |
| C11 | Impact on modules and contract | Clear | Weak point 1; BR12, BR13, BR16; `@erp/shared` forecast, item, inventory/fg, integration/forecast-group |
| C12 | Terminology | Clear | Item, SKU, FG item (`docs/product-context.md`) |
| C13 | Completion signal | Clear | AC1–AC22 |

## Clarifications

### Session 2026-12-07 (withdrawn P1 job, reconfirmed 2026-12-08)

- Q: Stock for the FG Forecast on items? → A: Always the live balance, Warehouses only, no outlets. Applied: BR3, ID1.
- Q: Forecast Groups? → A: Groups stay; FG items get parameters and groups in Settings and on the FG item. Applied: BR6, BR7, BR12.
- Q: Outlet Safety Stock match? → A: The item SKU. Applied: BR9, ID4.
- Q: Which Warehouse roles count for stock? → A: Every live Warehouse. Applied: BR3, AC5.
- Q: The Forecast Group fields of the old FG master? → A: The FG item takes the old FG behavior; the old FG master loses the fields. Applied: BR12, BR13.

### Session 2026-12-08

- Q: Forecast Discontinue in S8 or S9? → A: S9. Applied: Non-goals.
- Q: BOM projection on the item recipe in S8 or S3b? → A: S3b. Applied: Non-goals, weak point 1.
- Q: Old recipe screens and recipe import? → A: Retire in S8; the `fg_recipes` tables stay. Applied: BR16, ID5, AC22.
- Q: Settings bootstrap and Sales Analytics? → A: Key change only (FG → FG item, Others from `is_others`). Applied: BR10, AC14, AC15.
- Q: Reuse the 2026-12-07 answers (stock, groups on the FG item, outlet SKU, ACTIVE only)? → A: Yes, all. Applied: BR1, BR3, BR9, BR12, BR13.
- Q: Archive tables for the old FG forecast rows? → A: No archive and no new table. "Pindah saja fg id ke items id": the
  existing tables get `item_id`; old rows keep `fg_id` with an empty `item_id`; S12 fills `item_id` by SKU and drops
  `fg_id`. "Itu juga berlaku nanti ke semua model": this replaces item 3 of the Decision 2026-12-07 for S8 and every
  later slice. Applied: BR4, BR5, AC6, AC7, `slices-todo.md` → Decision 2026-12-07.
- Q: Integration member `slug` (items have no slug)? → A: SKU is the code; `slug` comes from the item name with the FG
  slug rule. Applied: BR14, ID6, AC20.
- ASSUMPTION A1 — withdrawn 2026-12-08 (no slug is computed).
- Q (user, during T15): "bukankah slug sudah tidak kita gunakan di items" → A (choice): remove the member `slug` field from the integration wire (breaking). Applied: BR14, BR15, ID6, AC20; AC20b dropped; contract fix 3; Rollout note.

### Session 2026-12-08 (design choices, reopened BR12 and BR13)

- Q: Where does the FG item set the group, role, and parameters? → A: A new "Forecast" step in the FG item Builder; list column and filter; import columns FORECAST GROUP, Z VALUE, LEAD TIME, SAFETY. Applied: BR12, AC19b.
- Q: Contract key for an FG item (items have no slug)? → A: `item_id` in requests and paths; `item_id`, `sku`, name in responses. Applied: BR18, AC19d.
- Q: Old FG master forecast parameters? → A: Removed with the group fields; the data stays. Applied: BR13, AC19.
- Decision (ARC, during T4, 2026-12-08): the FG item import already has `LEAD TIME` for the supplier row (S2B). The forecast column is `FORECAST LEAD TIME`, so existing import files keep working. Applied: `api.md`, `ui.md`.
- Finding (no question, key change only): Sales Analytics Hampers and the forecast list order read the FG category; they read the item category with the same rule. Applied: BR17, AC19c.

### Back-merge #841/#842/#843 (2026-12-09)

- Decision (user, 2026-12-09): port the Sementara pages of main to items; they stay on `staging` and survive the release. Applied: BR19, BR20.
- Decision (user, 2026-12-09): apply the 999.99 bound of #842 to the staging schemas and hide the FG Grouping alerts. Applied: BR21.
- Decision (user, 2026-12-09): Recommendation Sementara (`/forecast/rm-tmp`) stays on the old RM code until S3b moves it. Its BOM projection reads old FG rows (`item_id` NULL). Applied: `item/slices-todo.md` §S3b.
- Finding (ARC): the Need Produce sort of the Sementara list drops Toko and Gudang but does not add the boost, as on main. Applied: BR19.

## Ready

Ready: 2026-12-08, user (SA: mikaeladityan.99@gmail.com). Next: SA (`ui.md` requirements, `feature-design` step 6 part A).

SA hand-off (2026-12-08): `ui.md` requirements written (screen design decisions, Screen flow, Elements, Permission
matrix). Self-review part A: PASS — every answer of both 2026-12-08 sessions is in a BR or AC; one ASSUMPTION (A1);
each AC is a black-box case; every screen has a Screen flow node and an Elements table; no empty matrix cell.
BR12 and BR13 were reopened by the design answers and need the Ready confirmation again in the start bundle.
Open questions for ARC: none. SA executor: claude opus 5.5 (this session). Next: ARC.
