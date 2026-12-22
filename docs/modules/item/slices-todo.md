> History note (S12b, 2026-12-18): this file uses terms of the old FG and RM masters ("Daftar Produk", "Daftar RM", RM barcode, FG code, paired RM). S12 removes those masters. Read each hit of these terms as history. Items replace them (`docs/modules/item/`).

# Items (FG + RM) — module impact and TODO order

Status: draft 2026-11-27, rev 2 (full sweep), for discussion. Not approved. It is not a `feature-plan` plan.
Update 2026-11-29: the user chose a new `item` module (2026-11-27), not the expand approach. S1 (PR #494, on `staging`) and S1b (PR #510) are done. S2 is rewritten and S2B added below. Every later slice still uses the expand text: rewrite it at its own discovery.
Base: `origin/main` 93903b7bb (latest migration `20261126111219_po_number_six_digits`).
Requirements: [item module README](README.md) (BR1–BR19, Target T1–T5).
Slice list: [impact map](impact-map-v2.md) → "Update 2026-11-27".

## 1. Rules for the order

1. Each slice is one branch and one PR to `staging` (user, 2026-11-28; was `main` on 2026-11-27).
2. Each slice follows expand → migrate → contract (Martin Fowler, "Parallel Change",
   <https://www.martinfowler.com/bliki/ParallelChange.html>).
3. A writer moves before its readers. A reader of `item_id` needs every writer to fill it.
4. A module moves in one slice: its tables, its `@erp/shared` schemas, its web feature, and its tests.
5. No old column or table is dropped before every reader uses the new one. The drops go in the last slice.

**Risk.** README → SOP decisions → Rollout says production does not take `main` until the last slice.
With about 13 slices, every other feature on `main` also waits for production. Section 8, D5, asks this again.

## 2. How this list was made

Sweep on `origin/main` 93903b7bb, 2026-11-27. Each step names what it searched.

| # | Source | Search |
|---|---|---|
| 1 | `schema.prisma` | Every `@relation` to `FinishGood`, `RawMaterial`, their stock, issuance, category, size, and unit models |
| 2 | `schema.prisma` | Every column named `*fg*`, `*rm*`, `*material*`, `entity_*`, `*code*`, `*barcode*`, `*snapshot*`, also without a FK |
| 3 | `prisma/migrations/*/migration.sql` | `CHECK`, partial unique index, trigger, function, and view on these tables |
| 4 | `apps/api/src` | Table, model, relation, and column names; `entity_type`; `"FG"` / `"RM"` literals; `barcode`, `fg_code`, `rm_code` |
| 5 | `packages/shared/src`, `apps/web/src` | The same, plus `paired`, `fg_*`, `rm_*` DTO fields |
| 6 | Queues, env, lib, scripts, docs, OpenAPI, Postman | Queue names, sheet tab names, ids in job payloads, hashes, hard-coded codes |

Modules with no hit: `auth`, `me`, `oidc`, `rbac` (except the permission keys), `user`, `activity-log`,
`suppliers` (fragrance suppliers do not link to RM), `master/charge-category`, `master/exchange-rate`,
`master/user`, `integration/auth`, `integration/outlet`, `integration-client` (except the OpenAPI docs).

## 3. Count per module

Non-test files with a hit (sweep steps 4–5). The web count finds field and literal names. It does not count
a file that only imports from an FG or RM feature folder.

| Module | API | Shared | Web | API tests | Web tests |
|---|---|---|---|---|---|
| inventory (fg, rm, shared, issuance, stock-condition) | 39 | 8 | 31 | 73 | 33 |
| master (fg-category, rm-category, size, unit) | 4 | — | — | 2 | — |
| warehouse (stock, transfer, stock-opname, service) | 11 | 3 (with `enums.ts`) | 18 | 22 | 19 |
| forecast (internal, run, recipe, rm, discontinue, settings, sales-analytics, sign-off) | 46 | 14 | 46 | 69 | 63 |
| prodev (internal, options, projection, forecast, recommendation, work-order, sign-off) | 10 | 4 | 13 | 9 | 10 |
| purchase (po, approval, receipt, internal, tracking) | 10 | 9 | 10 | 46 | 19 |
| qc (incoming, handover, issue, internal) | 6 | 1 | 7 | 9 | 7 |
| outlet (safety-stock, stock, upload, view) | 4 | 2 | 5 | 8 | 2 |
| integration (catalog, forecast-group, outlet-stock, stock-document, purchase-order) | 5 | 3 | 3 (integration-client) | 6 | 1 |
| lib (`stock-ledger`, `fg-slug`, `get-or-create`, `integration-openapi`, `planning/*`, `warehouse-destination`) | 7 | — | 2 (`lib/rm-cache.ts`, `lib/utils/error.ts`) | 3 | 3 |
| queues, config | 4 | — | — | 1 | — |
| seed, seed-data, scripts | 9 | — | — | 5 | — |
| migration tests | — | — | — | 24 | — |
| **Total** | **~155** | **44** | **~135** | **288** | **~160** |

## 4. Every table that points to FG or RM

### 4.1 Foreign keys (`@relation`)

| Owning module | Model → column |
|---|---|
| inventory | `RawMaterial.paired_fg_id`, `FGStock.fg_id`, `RMStock.rm_id`, `FGIssuance.fg_id`, `RMIssuance.rm_id` |
| master | `FinishGood.category_id` / `size_id` / `unit_id`, `RawMaterial.raw_mat_categories_id` / `unit_id` |
| forecast FG | `Forecast.fg_id`, `FinishGoodForecastParam.fg_id` (members of `ForecastGroup`), `FGSafetyStock.fg_id`, `FGRecipe.fg_id`, `FGRecipeItem.rm_id`, `DiscontinueAnchor.fg_id`, **`DiscontinueAnchor.anchor_rm_id`** |
| forecast RM | `RawMaterialForecastParam`, `RMForecast`, `RMSafetyStock`, `RMNeedOverride`, `RMPlanningVisibility`, `RMRecommendationCorrection`, `RmAnchorGroupItem`, `RmPlanningNote`, `RmPlanningNoteRevision`, `RMWorkOrder`, `RMWorkOrderChange` (all `rm_id`) |
| prodev | `ProdevProjectionMember.fg_id`, **`ProdevProjectionMember.reference_fg_id`**, `ProdevRecommendationCorrection.rm_id` |
| purchase | `PurchaseOrderItem.rm_id`, `SupplierMaterial.raw_material_id`, **`PurchaseApprovalCorrection.anchor_rm_id`** |
| qc | `QCHandoverItem.fg_id` |
| warehouse | `StockTransferItem.fg_id` / `rm_id` |

### 4.2 Keys without a direct FK to FG or RM

| Model | Column | How it links | Slice |
|---|---|---|---|
| `QCIncomingItem` | `rm_id` | Composite FK `(po_item_id, po_id, rm_id)` → `PurchaseOrderItem` | S4 |
| `QCLot` | `rm_id` | Composite FK `(incoming_item_id, incoming_id, po_item_id, rm_id)` → `QCIncomingItem` | S4 |
| `ProdevForecast`, `ProdevSalesCopy` | `fg_id` | FK → `ProdevProjectionMember.fg_id` | S9 |
| `StockMovement` (`stock_movements`) | `entity_type` + `entity_id` | Polymorphic, no FK | S7 |
| `StockConditionDocument` | `entity_type` + `entity_id` | Polymorphic, no FK | S7 |
| `StockOpnameItem` | `entity_type` + `entity_id` | Polymorphic, no FK | S7 |
| `StockTransfer` | `entity_type` | Says if the lines are FG or RM | S7 |
| `FGSheetSyncFailure`, `RawMaterialSheetSyncFailure` | `fg_id`, `raw_material_id` | No FK | S1 (check), S12 |
| `PurchaseOrderItem` | `rm_code_snapshot`, `rm_name_snapshot`, `rm_uom_snapshot` | Text copy | S4 |
| `FinishGood` | `count_fg_stock_in_rm_planning` | Pair setting F1–F3 (`docs/modules/forecast/paired-fg-stock/`) | S3, S5 |

The composite FK chain `PurchaseOrderItem` → `QCIncomingItem` → `QCLot` carries `rm_id` in each key.
These three tables must change in one migration.

### 4.3 Database rules on these tables

| Rule | Migration | Slice |
|---|---|---|
| Pair invariant constraint triggers `fg_rm_pair_invariant_rm` / `_fg` | `20261112090000_fg_rm_pair_invariant` | S5 |
| `stock_transfer_items`: exactly one of `rm_id`, `fg_id` | `20261122150100_stock_transfers` | S7 |
| `stock_opname_items`: whole numbers unless `entity_type = 'RM'` | `20261122160000_stock_opname` | S7 |
| `fg_stocks` and `stock_condition_documents`: no `HOLD` and whole numbers for `entity_type = 'FG'` | `20261016043000_inventory_stock_condition` | S7 |
| `rm_work_orders`: partial unique `(rm_id, month, year)` per source | `20261111080000_forecast_discontinue` | S3 |
| `fg_issuances` / `rm_issuances` qty ≥ 0 | `20260721092900`, `20260723110000` | S1b |

## 5. Hidden coupling (values built from ids or codes)

These break without a compile error.

| What | Where | Effect | Slice |
|---|---|---|---|
| Sign-off fingerprint = sha256 over `(work order id, rm_id, qty)` | `forecast/internal/sign-off/sign-off-content.shared.ts:22,31`; used by RM, Prodev, and Discontinue sign-off | A new id for an RM ends every active sign-off | S3 (D2) |
| Map keys `rm_id\|year\|month` and `fg_id\|year\|month` | `forecast/rm/internal/rm-forecast.{bom,issuance,run}.shared.ts`, `rm-planning.read.shared.ts:27`, `forecast/internal/forecast.run.shared.ts:407,668` | Two sources must use the same id, or the merge drops rows | S3, S8 |
| Hard-coded excluded barcode `["FO-ALK"]` | `forecast/rm/internal/rm-planning.scope.shared.ts:98`; also `forecast/discontinue/discontinue.read.shared.ts:22,26` | Keyed by barcode = SKU. Safe while the SKU stays | S3 |
| Warehouse type → `"RM"` / `"FG"` | `lib/warehouse-destination.ts:12-13` | An FG item received by PO goes to which warehouse type (D13) | S4 |
| Google Sheets tab names `GOOGLE_RM_TAB_NAME` = `RM`, `GOOGLE_FG_TAB_NAME` = `FG` | `config/env.ts:69,74` | External sheet layout | S1 (headers only) |
| Outlet upload matches `product_code` to `finish_goods.code` | `outlet/upload/upload.service.ts:79-82` | External files use the FG code. SKU = FG code keeps it | S10 |
| Job payload `{ fgId }` in Redis | `queues/fg-sheet.queue.ts:6-8` | In-flight jobs at deploy hold the old id | S12 |
| Queue names per type | `config/queue.ts:17-36` (`FG_SHEET_SYNC`, `FG_IMPORT`, `RM_IMPORT`, `FG_ISSUANCE_IMPORT`, `RM_ISSUANCE_IMPORT`, `RM_SHEET_SYNC`, `RM_FORECAST_RUN`, `RECIPE_IMPORT`, `SHEET_FAILURE_CLEANUP`) | Names stay. Check the payload of each | per slice |
| Permission keys per type | `packages/shared/src/rbac/permissions.ts:49-68`: `inventory:fg*`, `rm*`, `fg-stock`, `rm-stock`, `fg-forecast`, `rm-forecast`, `fg-issuance`, `rm-issuance` | Which key guards FG purchase data (D10) | S2 |
| Integration OpenAPI | `lib/integration-openapi.ts` (`fg_code` ×10, `barcode`), `docs/integration/openapi.v1.json`, web `integration-client/integration-docs.openapi.ts`, `apps/api/docs/postman/` | Wire shape stays (S0.1 rule, S11) | S0.1, S11 |
| Web cache helper | `apps/web/src/lib/rm-cache.ts` ("An FG delete or restore moves its paired RM") | Pair behavior | S5 |
| Sheet failure cleanup | `queues/sheet-failure-cleanup.processor.ts` | Reads FG and RM failure rows | S12 |

## 6. TODO order

### Decision 2026-12-07: in place, with archive tables

User decision (2026-12-07, at the S3b discovery). It binds S3b and every later item slice: S4, S8, S9, S10, and S11.

1. Each slice changes the existing module, routes, menu, and screens from FG and RM to items, in place, on `staging`. No new parallel module. No "(Lama)" screen. The "new module beside the old one" pattern was a miscommunication.
2. Production is safe: it gets the change only at the final `staging` → `main` release (D5).
3. Replaced 2026-12-08 (user, at the S8 discovery): Old history rows keyed by FG or RM ids (for example RM forecasts, sign-offs, Work Orders, planning notes) move to archive tables in the migration of their slice. Nothing is deleted. No map from old ids to items (fresh start). No UI for the archive.
   **New rule (2026-12-08):** no archive table and no new table. Each table keyed by an FG or RM id keeps its rows and gets an `item_id` key in the slice migration. Old rows keep `fg_id` or `rm_id` with an empty `item_id`, and every reader uses rows with an `item_id` only. The migration script (item 6) fills `item_id` by SKU; S12 drops the old key. User: "Pindah saja fg id ke items id … itu juga berlaku nanti ke semua model". The FG and RM master tables stay untouched until S12 ([S8 README](../forecast/fg-items/README.md) BR4, BR5).
4. Each such migration is data-preserving and gets a rehearsal on a database clone (production is never reset).
5. Already-built item modules stay as they are: `item`, the `production` recipe, and item issuance.
6. A migration script, built in its own job after the module moves below, moves FG and RM data (and the archive rows) to items with the map FG code or RM barcode = SKU. It is not part of a slice migration. It always runs on a production clone before the `staging` → `main` release (item 8); on production it runs by hand.
7. Withdrawn (user, later on 2026-12-07): "S8, S3b, S4, S9, and Forecast Discontinue move in one job, as four PRs P1–P4". Each module move gets its own discovery again, in the order of [Principle and order](#principle-and-order-user-2026-12-07). Between two module moves, the parts that are not moved yet can stop on `staging`.
8. Release gate (user, 2026-12-07): before `staging` merges into `main`, compare FG and RM against items on one production clone. Side A: the `main` build on the clone. Side B: the `staging` build on the same clone after the migration script. Compare two things. (1) Data per SKU: master rows, stock per Warehouse and condition, issuance per month, recipe lines, suppliers, open PO, and Work Orders. (2) Results per SKU and month: FG Forecast, BOM need, and RM Recommendation. A difference that is not on the "intended differences" list is a GAP and blocks the release.
9. Each module move writes its "intended differences" list in its module docs, for example: anchor group removed, tester safety dropped, rounding to the purchase unit, recipe lines in conversion units.

The slice texts below that say "expand", "new module", or "(Lama)" are older than this decision. Each slice rewrites its text at its own discovery.

`[ ]` = open. Status on `staging` (2026-12-17): S1 (PR #494), S1b (PR #510), S2 (PR #565), S2B (PR #575), S3a-1 (PR #621), S3a-2 (F2, PR #816), S7a–S7g (table in S7), S8 (PR #840), S3b (PRs #856 and #873), S4 (PRs #930 and #951), S9 (PR #966), S10 (PR #977), and S11 (PR #994) are merged. S5 is folded into S12 (docs PR #967). The staging CI drift #890 is fixed by PR #996. Only S12 is open (branch `feature/item-s12-release`, started 2026-12-17). Production (`main`) has no item slice (D5).

History (2026-12-07): the status line of that date listed S1, S1b, S2, S2B, S3a-1, and S7a–S7g as merged and S3a-2 as open.

### Decision 2026-12-08: stock module refactor and legacy scope

User decision (2026-12-08, branch `bugfix/sop-gate-gaps`). Plan: [2026-12-08-stock-module-refactor](../../plans/2026-12-08-stock-module-refactor.md).

1. The item stock module path becomes `warehouse/stock` (backend, contract, and frontend feature). The legacy Warehouse stock tab code is removed to free the name.
2. The move of legacy FG and RM to items is not done on this branch. S8 is done on `staging` (PR #840, merged into this branch on 2026-12-08). The remaining slice order stays: S3b, S4, S9, S5, S10, S11, S12.
3. Each of those slices keeps its own discovery. Item 7 of Decision 2026-12-07 stays. Their tables follow [ADR 0029](../../architecture/0029-item-key-on-legacy-tables.md) (an `item_id` key on the existing tables), not archive tables.
4. The outlet URL `/outlet/item-stock` becomes `/outlet/stock` in S10. S10 also removes the legacy outlet stock.
5. The integration `outlet-stock` belongs to S11.
6. Permission keys stay (`warehouse:item-stock:*`, `outlet:item-stock:*`). The RBAC naming is tech debt for later.

### Principle and order (user, 2026-12-07)

Items are the foundation that replaces FG and RM. First the item foundation is complete. Then each existing module that uses FG or RM (transactions, planning, integration) changes to items in place, one slice at a time, without a rebuild of the module ([Decision 2026-12-07](#decision-2026-12-07-in-place-with-archive-tables)).

The first S3b discovery (2026-12-07) was stopped and its draft branch deleted (user: "hapus saja s3b nanti kita bahas dari awal"). S3b starts again from its own discovery in the order below. The user inputs recorded in section S3b (KT/KA prefixes, no anchor settings, no D14 flag) and in section S4 (purchase unit) are inputs for those discoveries, not a design.

**A. Foundation (first; one PR per part into `staging`; no module moves to items here):**

| Part | What | Needed by | Status |
|---|---|---|---|
| F1 | Unit on recipe lines: `production_recipe_lines` holds a quantity only. Each line gets a unit of the component's unit conversion; the default is the item unit, so a normal line does not change (for example `1 PCS KTP` of KA, not `0.003910` KG). Recipe screen, import (optional `UNIT` column), and export show the unit. Model: see "Three unit roles" below. | S8 and S3b (the BOM) | Done: merged into `staging` (PR #797, 2026-12-07). Plan [2026-12-07-item-recipe-line-unit](../../plans/2026-12-07-item-recipe-line-unit.md) |
| F2 | S3a-2: the "Resep" step in the item FG Builder (section S3a-2). | Editors (a complete FG item in one save) | Done: merged into `staging` (PR #816, 2026-12-07). Plan [2026-12-07-item-fg-builder-recipe](../../plans/2026-12-07-item-fg-builder-recipe.md) |
| F3 | S6: master data guards count items (section S6). Discovery 2026-12-07: only the unit has a delete, and its guard is done (unit BR4); F3 holds the unit name rule (#796) and the S6 correction. | S12 (unit, size, and category stay safe when FG and RM go) | Done: merged into `staging` (PR #817, 2026-12-07). Plan [2026-12-07-item-master-data-guards](../../plans/2026-12-07-item-master-data-guards.md), [unit README](../master/unit/README.md) BR5–BR9 |
| F4 | S0.1: Integration API wire baseline tests (section S0). | No slice waits for it. A slice that changes an integration endpoint saves its baseline first (section S0.1) | Deferred (user, 2026-12-08: "skip dulu integrations; cukup foundation supaya bisa dikembangkan ke module yang sudah ada; integration nanti masuk ke phase items") |

**Three unit roles (user, 2026-12-07).** One item can use three units for three purposes. The item's unit conversion links them.

| Role | Stored in | Plastic shrink (`SHR-*`) | Kertas Absorb (`KA-*`) |
|---|---|---|---|
| Stock (balance, opname, receipt) | the item unit (`unit_id`) | PCS or ROLL (one of them) | KG (weighed) |
| Recipe (need per FG) | the recipe line unit (F1; default the item unit) | PCS | PCS KTP |
| Purchase (recommendation and PO) | the PO line unit (S4); maybe the supplier row (section S4, "Purchase unit") | ROLL or PCS | KG or PACK |

The recommendation computes the need in the recipe unit, converts it to the stock unit to subtract the stock, and converts the rest to the purchase unit. Data check (development database, 2026-12-07): the old recipes hold `SHR-*` (unit ROLL) at quantity 1 or 2, which means PCS per FG, and `KA-*` (unit KG) at 0.001724–0.006944, which means one KT piece in KG. The old data has no unit per line, so these lines are wrong or hidden decimals today. Items are entered again by hand (fresh start), so the editors set the units right at entry.

**Special cases (user, 2026-12-07).** Rule: the unit conversion of the item is the one path for every unit calculation. No other unit setting exists, so the user sees no duplicate setting. A recipe line unit (F1) and a PO line unit (S4) are picked from that conversion; they are not new settings.

| Case | Item type | What is special | Handled by |
|---|---|---|---|
| Kertas Absorb `KA-*` | RM | Stock in KG. One KA item feeds several KT products, each at its own piece size: KA-0.6MM is 1/232 KG per piece in KTP, about 1/256 in KTL, and 1/580 in KTP-PEL; KA-0.4MM is 1/144 in KTB (unit conversion README → Data). One unit per item cannot hold this, so the unit is per recipe line, picked from the branches of the KA conversion (BR4). | F1 (recipe line unit); conversion branches |
| Kertas Tester `KT*` | FG | A KT item is FG with a recipe of KA. It also appears in RM Recommendation, because it must be processed (made from KA) before it is used, as today in the Kertas Tester tab. | S3b (KT/KA grouping by SKU prefix, section S3b) |
| Plastic shrink `SHR-*` | RM | Used in the recipe per PCS. Bought by ROLL, and sometimes by PCS. | F1 (recipe in PCS, or the default when the stock unit is PCS); S4 (PO line unit, section S4 "Purchase unit") |

**B. Module moves to items (after the foundation; in place; one slice and one PR each into `staging`; each slice starts with its own discovery):**

| Order | Slice | Needs | Why this place |
|---|---|---|---|
| 1 | S8 Forecast FG (with Settings, Sales Analytics, and the integration forecast group) | F1; item issuance and item stock (done). Task 1: the S0.1 baseline of the integration forecast group | The default RM Recommendation mode reads the FG forecast × BOM. |
| 2 | S3b RM Recommendation | S8, F1 | It reads the FG forecast, the item recipe, and the item stock. Its Work Orders feed the PO. |
| 3 | S4 PO and QC (with the purchase unit, section S4). S4-1 PO done; S4-2a main Warehouse done; S4-2b QC at the QC Warehouse and Penyerahan done; S4-2c REJECT exits done (S4-1 #930 and S4-2 #951 merged into `staging`) | S3b | PO lines are allocated to Work Orders (`po_work_order_allocations`). |
| 4 | S9 Prodev and Forecast Discontinue | S8, S3b | Both read the forecast and the recipe, and write Work Orders. |
| 5 | S5 pair removal | S3b, S4 | Folded into S12 (2026-12-16). The pair lives only in the old FG and RM master, which S12 removes. |
| 6 | S10 Outlet and POS | S8 | The old outlet upload and safety stock feed the FG forecast. |
| 7 | S11 Integration API | S8, S10. Task 1: the S0.1 baseline of every integration endpoint without one | Same wire shape for the clients (S0.1 rule). |
| 8 | S12 migration script, release gate, removal of FG and RM, pair removal (S5), release to `main` | every slice above, F3 | Last step (D5). |

Between two module moves, the parts that are not moved yet can stop on `staging`. Production does not see this (D5).

**C. After S12 (user, 2026-12-17):** item stock Follow-ups 4–7, 9, and 10 ([item stock README → Follow-ups](../warehouse/item-stock/README.md)) start only after S12 is done. History: before 2026-12-17 this part read "Outside this order (when a need appears)".

### S0 — Preparation (no schema change, behavior-neutral; one small PR each)

- [x] **S0.1 Integration wire baseline** (Foundation F4, deferred 2026-12-08). Closed 2026-12-17: S8, S4, and S11 saved
  the baseline per endpoint as the rule below says (`apps/api/src/test/integration/*.baseline.test.ts` and the shape files in
  `apps/api/src/test/integration/baseline/`). S11 then changed the wire shape on purpose (S11 section). The text below is history. Rule: the integration endpoints keep the same
  wire shape for the clients (field names, types, null, pagination and error envelopes, status codes). No BR row holds this
  rule yet; the item README BR18 and AC22 mean other things. A slice that first changes an integration endpoint saves its
  baseline as its first task: S8 (forecast group), S4 (purchase order), S11 (the rest).
  Inputs from the F4 discovery (2026-12-08, [plan](../../plans/2026-12-08-defer-integration-wire-baseline.md)):
  - The module has 14 endpoints, not 6 groups: catalog finished goods (cursor feed, `/page`, `/filter-options`),
    catalog outlets, outlets list and detail, outlet stock, forecast groups, purchase orders list and detail,
    stock documents (POST), warehouses list and detail.
  - ADR 0019 golden fixtures fit calculations (`subject`, `intermediate`, `rounding` tags), not wire shapes.
  - A strict `@erp/shared` schema parse is weak: the slice changes the schema and the code together.
  - Proposed style (not decided): one frozen shape JSON per endpoint (status, keys sorted, type and null per field),
    edited by hand only. The OpenAPI document stays out; `openapi.test.ts` already checks its drift.
- [x] **S0.2 Stock table helper.** Closed 2026-12-17 as moot: item stock uses its own tables (ADR 0023). The direct SQL on
  the old stock tables (still in `forecast/internal/forecast.stock.shared.ts`, `inventory/{fg,rm}/stock`, `warehouse/transfer/carry`,
  `warehouse/stock-opname/count`, `purchase/po/receipt`, and others on 2026-12-17) goes away in S12. The text below is history. Move the direct SQL on `fg_stocks` / `rm_stocks` / `stock_movements` behind
  `lib/stock-ledger.ts`: `warehouse/transfer/carry/carry.service.ts`, `warehouse/transfer/transfer.service.ts`,
  `warehouse/stock-opname/count/*`, `warehouse/stock/stock.service.ts`, `warehouse/warehouse.service.ts`,
  `forecast/internal/forecast.stock.shared.ts`, `outlet/stock/stock.service.ts`,
  `integration/outlet-stock/outlet-stock.service.ts`, `integration/stock-document/stock-document.service.ts`.
- [x] **S0.3 FG status helper.** Closed 2026-12-17 as moot: the remaining inline filters (`inventory/issuance/fg/issuance.service.ts`
  `fg.status <> 'PENDING'`, 2026-12-17) read the old FG master, which S12 removes. The text below is history. Replace `status <> 'PENDING'` and the other inline status filters
  (for example `forecast/sales-analytics/sales-analytics.service.ts:116`) with one helper per rule.

### S1 — Item identity and SKU (expand) · `feature/items-fg-rm` · done as a new module

**Superseded 2026-11-27.** Built as the new `item` module without a link to FG or RM: [README.md](README.md) (PR #494, on `staging`). The expand text below is history.

Writers only. Every other module keeps its tables and behavior (BR19).

- [ ] Prisma: `items` (id, SKU unique, type FG/RM), `item_id` on `finish_goods` and `raw_materials`,
  backfill with the BR12/BR13 preconditions, generated SKU for an RM without a barcode (BR14).
- [ ] `@erp/shared` `inventory/fg`, `inventory/rm`: RM barcode required (BR9).
- [ ] Writers (BR15): `inventory/fg/fg.service.ts`, `fg/builder`, `fg/import/bulk/bulk.upsert.ts`,
  `inventory/rm/rm.service.ts`, `rm/import/bulk/bulk.upsert.ts`, `inventory/shared/{pair-rm,rm-trash,rm-write}.shared.ts`,
  `prodev/projection/{projection,finish}.service.ts`, `prisma/seed.ts`, `scripts/backfill-paired-rm.ts`,
  `scripts/benchmark/fixtures.ts`.
- [ ] Pair freeze (BR10): refuse `POST /inventory/fg/:slug/paired-rm`, hide "Pasangkan RM".
- [ ] Label "SKU" (BR16, BR17): web `inventory/fg`, `inventory/rm`, `inventory/issuance` (prints included),
  FG and RM stock screens, import templates, CSV exports, sheet sync headers (old headers stay as aliases).
- [ ] Decide D1: the mechanism that keeps the ~200 test fixtures unchanged.
- [ ] Decide D2 before the migration: it decides the work of S3 (fingerprint) and S7 (`entity_id`).
- [ ] Production recount script (read-only). It counts: pairs, BR12/BR13 matches, RM without a barcode,
  `rm_issuances` rows of paired RM, and `stock_movements` rows per `entity_type`.

### S1b — Issuance (expand, writers first)

**Superseded 2026-11-27.** The text below uses the expand approach (`item_id` on `fg_issuances` and `rm_issuances`). It cannot run: the item module of slice 1 has no link to FG or RM. S1b is now new item issuance in the `item` module, filled by CSV import: [issuance/README.md](issuance/README.md). D1 and D2 do not apply; D9 moves to its design.

Issuance is the demand history of the forecasts. Five modules read it, so its writers move before those readers.

Tables:
- `FGIssuance` (`fg_issuances`): `qty Int`, unique `(fg_id, channel_id, year, month)`.
- `RMIssuance` (`rm_issuances`): `qty Decimal(18,2)`, unique `(rm_id, channel_id, year, month)`.

Writers (API, not tests):
- `inventory/issuance/fg/issuance.service.ts`, `fg/import/bulk/bulk.upsert.ts`, `fg/import/queue/issuance-import.worker.ts`
- `inventory/issuance/rm/issuance.service.ts`, `rm/import/bulk/bulk.upsert.ts`, `rm/import/queue/issuance-import.worker.ts`
- `prisma/seed.ts`, `prisma/seed-data/extract-production.ts`

Readers (each moves in its own slice; until then it reads `fg_id` / `rm_id` as today):

| Reader | Files | Slice |
|---|---|---|
| Forecast FG | `forecast/internal/forecast.{db,mutation,read,run}.shared.ts`, `forecast/recipe/recipe-bom.shared.ts` | S8 |
| RM Recommendation | `forecast/rm/internal/rm-forecast.{bom,db,issuance,read}.shared.ts`, `rm-planning.scope.shared.ts` | S3 |
| Sales analytics | `forecast/sales-analytics/sales-analytics.service.ts` | S8 |
| Prodev | `prodev/options/options.service.ts`, `prodev/projection/projection.service.ts` | S9 |
| Integration | `integration/forecast-group/forecast-group.service.ts` | S11 |

TODO:
- [ ] Prisma: `item_id` on `fg_issuances` and `rm_issuances`, backfill from `finish_goods.item_id` / `raw_materials.item_id`.
- [ ] Decide D9: keep two issuance tables with `item_id`, or one `item_issuances` table.
- [ ] Every writer above fills `item_id` (same mechanism as D1).
- [ ] `@erp/shared` `inventory/issuance/{fg,rm}` (import and report schemas): no wire change expected; check it.
- [ ] Web `inventory/issuance`: the label "SKU" is already in S1 (BR16); nothing else unless D9 merges the tables.
- [ ] Tests: 17 files in `apps/api/src/test/inventory/issuance`, and `migration/unified-issuance.test.ts`.

### S2 — Item purchase data and "Rencanakan Pembelian" · `feature/item-fg-purchase`

**Rewritten 2026-11-29.** Requirements: [purchase/README.md](purchase/README.md).

- [ ] Supplier rows (supplier, unit price, currency, MOQ, lead time, preferred; at most 5) on RM items and on FG items.
- [ ] The FG item setting "Rencanakan Pembelian" (the old name "Bisa hitung rekomendasi"): form, FG Builder step, list column, filter, bulk set.
- [ ] Supplier filter and supplier name search on both item lists.
- [ ] D10 decided: `item:fg:write` / `item:rm:write`, no new key.
- [ ] No backfill; no reader changes. D8 and D14 move to S3.

### S2B — Purchase columns in import, export, and print

Needs S2. Split from S2 by the user, 2026-11-29.

- [x] Item import CSV: purchase columns (as RM import `MOQ`, `LEAD TIME`, `SUPPLIER`, `PRICE`, plus currency) and the FG setting column.
- [x] Item export CSV and print: the same columns, so an export file imports again (parent BR11).
- [x] Neutralize formula cells in the supplier name (purchase README AB5).

Done on `feature/item-purchase-csv` ([plan](../../plans/2026-11-29-item-purchase-csv.md), [module docs](purchase-csv/README.md)); also "exactly one preferred supplier row" (S2B BR9).

### S3a — Item recipe (BOM), new module `production`

Added 2026-11-30. S3 cannot run yet: RM Recommendation reads `fg_recipe_items`, `fg_issuances`, `rm_stocks`, `purchase_order_items.rm_id`, and `raw_materials`. Items have no recipe and no stock. The user chose recipe first (S3a). Stock gets its own slice later. Requirements: [production/recipe/README.md](../production/recipe/README.md) (Ready 2026-11-30; one document for S3a-1 and S3a-2). The user moved the BOM out of `forecast` and out of `item`: it is the first feature of the new `production` module (2026-11-30). The user split S3a in two at the Ready stop: S3a-1 now, S3a-2 after S3a-1 merges to `staging`.

#### S3a-1 — Recipe in module `production` · `feature/item-recipe`

Status: merged into `staging` (PR #621, 2026-12-01). Built on the branch `feature/item-recipe` (2026-11-30). Plan: [2026-11-30-production-recipe.md](../../plans/2026-11-30-production-recipe.md).

- [x] A new recipe on items in the new module `production` (backend `apps/api/src/modules/application/production/`, web `features/production/`, shared `packages/shared/src/production/`; sidebar group "Produksi" → "Resep (BOM)" at `/production/recipe`): an FG item has lines of component items with a quantity and the flag `use_size_calc`. It sits beside the current recipe (`forecast/recipe`, tables `fg_recipes`, `fg_recipe_items`).
- [x] Reuse the logic of `forecast/recipe`: validation, `use_size_calc`, the editor screen, CSV import, export.
- [x] The current data moves by CSV (export the current recipes, import into item recipes) with the SKU as the key. Same pattern as S1b. The CSV export and import are built; the move of the production data is a rollout step.
- [x] The current recipe and all its readers stay unchanged: forecast, forecast RM, forecast discontinue, inventory FG, inventory shared, prodev projection, recommendation, and work order.
- [x] Non-goal: change `/forecast/recipe` in place. The FKs point to `finish_goods` and `raw_materials`, and 19 non-test files read them. RM Recommendation, the anchor group, and outlet upload also depend on the old recipe screen and its contract. The old menu becomes "Resep (BOM) (Lama)" and stays until S12.
- [x] Keys `production:recipe:read` and `production:recipe:write`, granted by migration to every role that holds `forecast:recipe:<action>`.
- [x] Out of scope: item stock, RM Recommendation on items (S3b), PO and QC on items (S4).
- [x] Components (user, 2026-11-30): an RM item, or an FG item with "Rencanakan Pembelian" on (a bought FG item plays the RM role). The old pair line (FG X holds RM X) is skipped with a warning on import.
- [x] Import headers `FG SKU` and `RM SKU`. Item Trash, permanent delete, and retention skip items that have a recipe or are components. `NEW_LAUNCHING` FG items stay hidden until Prodev moves (S9).
- [x] The recipe screen has the layout and columns of the legacy "Resep (BOM)", with a quick edit sheet, infinite scroll, and the material detail page (user, 2026-11-30). "Sales" reads item issuance. Forecast, safety stock, and stock show "belum tersedia" until S8 and S7, and read no old table.
- [x] A bought FG item may have a recipe. Turning "Rencanakan Pembelian" off on an FG item that is a component of a live recipe answers 409 on every item write path: the edit (`PUT /item/fg/:id`, also used by the existing FG Builder), the bulk set, and the FG item import.
- [x] Decided at discovery: repeated component lines are allowed; every recipe loop is refused; a recipe save sends and increments the FG item `version`; a recipe delete and an import increment it without a check.
- [x] Open for ARC at design: the item delete and write paths that must see the recipe lines, production reads of item issuance and suppliers, and the other questions of the requirement document (README → Answers of ARC, 2–10; all answered).
- [x] Out of S3a-1: the FG Builder step "Resep" (S3a-2).

#### S3a-2 — "Resep" step in the item FG Builder · after S3a-1 merges to `staging`

Foundation F2. Needs S3a-1.

- [x] The item FG Builder gets an optional "Resep" step in create and edit, with inline new RM items (SKU, Nama, Kategori, Satuan only). FG item, recipe, and new RM items save together in one atomic write.
- [x] A Builder save with the step needs `production:recipe:write` as well as `item:fg:write`.
- [x] A repeated component is allowed in the step, as on the recipe screen.
- [x] Open for ARC at design: the atomic save across the `item` and `production` features (the backend forbids a cross-feature service import). Answered: the recipe write steps live in `src/lib/recipe-write.ts` (recipe flow.md → F2 delta).

### S3b — RM Recommendation reads items (migrate)

Rewritten at its discovery (2026-12-09): [forecast rm-items README](../forecast/rm-items/README.md) holds the scope, BR1–BR27, the intended differences ID1–ID8, and the `staging` gaps. Split: S3b-1 FG mode ([plan](../../plans/2026-12-09-item-s3b1-rm-recommendation.md), implemented on `feature/item-s3b-rm-recommendation`), S3b-2 RM_ENGINE mode ([plan](../../plans/2026-12-10-item-s3b2-rm-engine.md), implemented on `feature/item-s3b2-rm-engine`; restores the tests of S3b-1 plan note N6). The checklist below is history.

In place ([Decision 2026-12-07](#decision-2026-12-07-in-place-with-archive-tables)). History: the archive tables of that decision were replaced on 2026-12-08 by an `item_id` key on the existing tables ([ADR 0029](../../architecture/0029-item-key-on-legacy-tables.md)).

Was S3 until 2026-11-30. Needs S3a (item recipe, module `production`) and item stock (a later slice, not yet defined). The text below uses the expand approach: rewrite it at its own discovery.

Note from S3a (user, 2026-11-30): a bought FG item ("Rencanakan Pembelian" on) needs no recipe line for itself. Its demand goes directly to RM Recommendation. This replaces the 1:1 pair line. D8 (section 8, not edited here) decides the usage source. An FG item with the setting on can also be a component in the recipe of another FG item, in the RM role.

Note from item stock (2026-12-02): item stock exists as a live balance with a ledger (S7a and live balance, S7 above). The RM Recommendation of this slice reads the live balance through `readItemStockBalances` (`apps/api/src/lib/item-stock-ledger.ts`), not a month row. No month key exists (ADR 0023).

Note from the unit conversion discovery (user, 2026-12-01; [unit conversion README](../master/unit-conversion/README.md)). These decisions apply when S3b runs:

- A recipe line holds a quantity and a unit of the component's unit conversion. The KT recipe line is `1 PCS KTx` of KA; the units convert it to KG. No hidden decimal such as `0.003910`.
- The anchor group is removed. Its settings are not carried to items: the unit conversions replace its conversion fields.
- Changed 2026-12-07 (user): the Kertas Tester grouping is hardcoded by SKU prefix, FG `KT*` (Kertas Tester) and RM `KA*` (Kertas Absorb). It replaces the field on the item category ("Grup forecast") of 2026-12-01. Keep the prefixes in one named shared constant. Risk: a new tester SKU with another prefix leaves the group with no error. Confirm the exact prefixes at the S3b discovery if the code shows more (for example `KTL-*`, `KTP`).
- No tester-specific safety: the group `safety_percentage` (anchor BR14) is dropped. A KT item uses the standard item safety (it may be 0). Its safety converts to KA through the recipe units.
- The recommendation rounds up to a purchase unit. This replaces anchor BR19. Where the purchase unit is stored is open and belongs to the S4 scope (section S4, "Purchase unit"). Until S4 decides it, S3b rounds in the item unit.
- Decided 2026-12-07 (user): `count_fg_stock_in_rm_planning` is not used on items. An item is FG or RM itself, so a bought FG item counts its own stock. No flag (D14).
- Data check before entry: anchor group "Kertas Absorb 0.6MM" stores `140 pack = 5000 KG`; the user stated `5000 KG = 150 pack`.

The largest single module: 19 API files, 3 shared files, 30 API test files, 11 web test files.

- [ ] `forecast/rm` and its 11 tables (section 4.1) move from `rm_id` to `item_id`.
- [ ] RM Recommendation counts RM items plus FG items with the flag (T2), not the paired RM.
- [ ] Usage source (D8). Today an RM gets its usage two ways. The first is BOM: FG issuance × recipe (`rm-forecast.bom.shared.ts`).
  The second applies to an "Others" RM: its own `rm_issuances` (`rm-forecast.issuance.shared.ts:6-8`).
  A paired RM gets its usage through the 1:1 recipe line (FG P6). An FG item with the flag has no such line, so it needs its own source.
- [ ] Sign-off fingerprint (section 5): keep the same id (D2), or end and re-sign every active sign-off in the migration.
- [ ] Anchor groups, planning notes, buffers, planning visibility, need overrides, corrections.
- [ ] Work orders: `RMWorkOrder`, `RMWorkOrderChange`, partial unique indexes on `rm_id`; `prodev/work-order`.
- [ ] Excluded barcode `FO-ALK`: confirm it keys on the SKU.
- [ ] `@erp/shared` `forecast/rm`; web `forecast/rm`.
- [ ] Recommendation Sementara (`/forecast/rm-tmp`, `temporary_view` on RM reads, back-merge #843, 2026-12-09): move it to items with the rest of `forecast/rm`. Its BOM projection (`recipe-bom.shared.ts`) reads old FG rows today; the Top 6 boost must read the item `fg_safety_stocks` rows.

### S4 — PO and QC accept FG items (migrate)

Rewritten at its discovery (2026-12-11): [PO and QC on items README](../purchase/po-qc-items/README.md) holds the scope, the BR and AC rows, and the intended differences. Split: S4-1 PO is done ([plan](../../plans/2026-12-11-item-s4-1-po.md), implemented on `feature/item-s4-po-qc`; the integration purchase order is removed, BR19). S4-2 QC follows on `feature/item-s4-2-qc`: S4-2a (main Warehouse) and S4-2b (QC on items at the QC Warehouse, `Penyerahan`) are done ([plan S4-2b](../../plans/2026-12-15-item-s4-2b-qc-warehouse.md)); S4-2c (REJECT exits: release, disposal, opname at the QC Warehouse) is done, so S4-2 is complete; QA runs for S4-2b and S4-2c together. The checklist below is history.

In place ([Decision 2026-12-07](#decision-2026-12-07-in-place-with-archive-tables)). History: the archive tables of that decision were replaced on 2026-12-08 by an `item_id` key on the existing tables ([ADR 0029](../../architecture/0029-item-key-on-legacy-tables.md)).

Note from item stock (2026-12-02): when this slice moves a receipt to items, the receipt writes to the item stock ledger (`postItemStockEntries`), not to `fg_stocks` or `rm_stocks`. It posts at the posting time and never back-dates a movement (ADR 0023 decision 3). The line about `stock_movements` below describes the old ledger; rewrite it at the discovery of this slice.

- [ ] One migration for the composite FK chain: `PurchaseOrderItem.rm_id`, `QCIncomingItem.rm_id`, `QCLot.rm_id` → `item_id`.
- [ ] `purchase/po` (po, candidates, amend, suppliers), `purchase/po/approval`
  (`PurchaseApprovalCorrection.anchor_rm_id`), `purchase/internal`, `purchase/tracking` (`rm_code`).
  Snapshots stay (T5).
- [ ] `purchase/po/receipt/receipt.service.ts`: a receipt of an FG item writes FG stock and a `stock_movements` row with `entity_type = 'FG'`.
- [ ] Decide D13: the warehouse type that receives an FG item from a PO (`lib/warehouse-destination.ts:12-13`).
- [ ] `qc/incoming` (`incoming-arrival.shared.ts` `rm_code`), `qc/issue` (`entity_type`), `qc/internal`.
- [ ] `qc/handover`: `handover.service.ts` (`entity_type` "FG"/"RM"), `internal/fg-pair.shared.ts` reads the item type, not `paired_fg_id`.
- [ ] QC sampling standard: store the unit id of the item with the Incoming item; BR7 compares that id, not the unit text.
  `qc/internal/lot-unit.shared.ts` reads the unit of the item, not of `raw_materials`
  (`docs/modules/qc/sampling-standard/flow.md` → Notes for S4).
- [ ] Integration purchase order (`integration/purchase-order/purchase-order.service.ts`: `barcode`, `rm_code`): same wire shape; save the S0.1 baseline of the purchase order endpoints first.
- [ ] **Purchase unit** (user, 2026-12-07; open, decide at the S4 discovery). One supplier can sell one item in more than one unit, for example plastic shrink by ROLL and by PCS. One PO then holds two lines for the same item, one per unit. Every PO line gets a unit, the quantity in that unit, and the quantity in the item base unit. Receipt, QC, and item stock post in the base unit. The unit must be the item unit or a unit of the item's conversion with a fixed factor (unit conversion BR6, BR7).
  - Open: does the supplier row (`item_suppliers`) also hold a unit, with its own price, currency, MOQ, and lead time per unit? Today it has no unit, and its unique key is `(item_id, supplier_id)`. The user: "per unit bisa beda harga". Option A: the unit is on the PO line only, and the price converts through the factor. Option B: the supplier row holds a unit too; the unique key becomes `(item_id, supplier_id, unit_id)`, and the preferred row gives the default purchase unit.
  - Data check (development database, 2026-12-07; Guessing, confirm with purchasing): 607 old PO lines. 605 use the RM unit. No PO holds one RM on two lines. Two RM (`SHR-10`, `SHR-HB`, unit ROLL, one supplier) have older lines with the text "Pcs" at a price close to the ROLL lines. This is maybe a relabel of the RM unit, not a purchase per PCS. The supplier master price of `SHR-*` (0.003–0.02, MOQ 1000) looks like a price per piece, while the PO buys per roll.
  - Ask purchasing: does a supplier give a price per unit that is not proportional (for example PCS dearer than ROLL divided by its content)? Is the MOQ given per unit?
  - S3b rounds the recommendation in the item unit until this decision exists.
- [ ] `@erp/shared` `purchase/po`, `purchase/approval`, `integration/purchase-order`, `qc/incoming`, `qc/handover`;
  web `purchase/po`, `qc`.

### S5 — Pair removal (contract of the pair)

Status 2026-12-16: folded into S12 (user, discovery on `docs/item-s5-pair-into-s12`, plan [2026-12-16-item-s5-pair-into-s12](../../plans/2026-12-16-item-s5-pair-into-s12.md)). The checklist below predates [ADR 0029](../../architecture/0029-item-key-on-legacy-tables.md), which says a slice moves no old row. Items have no pair. The pair lives only in the old FG and RM master, and S12 removes that master. `raw_materials.paired_fg_id` stays until S12, because the S12 script needs it for D4.

Data check (development database `flamboyan`, not production; Guessing for production): 77 paired RM. All 77 have RM barcode = FG code. `items.sku` is unique for all types.

The checklist below is history.

Needs S2, S3b, S4 on `main`.

- [ ] Move the history rows of every paired RM to its FG item: stock, `stock_movements`, issuances, PO lines,
  QC lots, transfer lines, opname lines, work orders, planning notes, sign-off content.
- [ ] Issuance of a paired RM: a move into `fg_issuances` can hit the unique key `(fg_id, channel_id, year, month)`.
  It can also lose decimals, because `RMIssuance.qty` is `Decimal(18,2)` and `FGIssuance.qty` is `Int`.
  Local `flamboyan` (2026-11-27, not production) has 0 `rm_issuances` rows for the 77 paired RM.
- [ ] Remove the paired RM rows, `raw_materials.paired_fg_id`, the pair trigger, FG P1–P15, F1–F3 (T4).
- [ ] Remove `inventory/fg/paired-rm`, `inventory/shared/{pair-rm,pair-invariant}.shared.ts`, the pair UI,
  `apps/web/src/lib/rm-cache.ts` pair note, and the F1–F3 setting unless D14 keeps it.
- [ ] Update `docs/modules/forecast/paired-fg-stock/`, `docs/modules/qc/handover-to-fg/`, `docs/testing/fg-paired-rm-fe-uit.md`.

### S6 — Master data

Foundation F3.

Corrected by the F3 discovery (2026-12-07, [unit README](../master/unit/README.md) → Codebase findings).

- [x] `master/fg-category`, `master/size`, `master/unit`: only the unit has a delete endpoint, and its guard counts items (unit BR4, done). Size and FG category have a list only; nothing to guard.
- [x] `master/rm-category` (`RawMatCategories`): wrong premise. Items use `item_categories`; only `raw_materials` reads `raw_mat_categories`. It goes with S12, like `finish_good_categories`.
- [x] `lib/get-or-create.ts`: the item paths resolve unit, size, and category by `normalizeSlug`; case and spaces already match. No change.
- [x] Unit name rule (issue #796): one unit per slug, 409 `UNIT_NAME_TAKEN` (unit BR5–BR9).

### S7 — Stock, stock ledger, and warehouse (migrate)

Split and status (updated 2026-12-07). The first draft of this slice was one expand-and-migrate list. Item stock took another shape: a new ledger of its own with no link to the old FG and RM stock (D3 and D11 are answered by that choice). The old writers keep the old stock until their slice moves to items.

| Part | What | Status | Module docs |
|---|---|---|---|
| S7a | Item stock: the ledger, the adjust, the reads, the reports, the tab, the delete guards | Merged into `staging` (PR #623, 2026-12-01) | [item stock](../warehouse/item-stock/README.md) |
| Live balance | One live balance per item, Warehouse, and condition; Kartu Stok; the quantity model (ADR 0023) | Merged into `staging` (PR #652, 2026-12-02) | [item stock live](../warehouse/item-stock-live/README.md) |
| S7d | Import "Saldo Awal": one CSV per item type and Warehouse, posted by a worker (plan `docs/plans/2026-12-02-item-stock-opening-import.md`) | Merged into `staging` (PR #671, 2026-12-02) | [item stock](../warehouse/item-stock/README.md) (S7d rows) |
| S7b | FG reject and its reversal (plan `docs/plans/2026-12-02-item-stock-fg-reject.md`) | Merged into `staging` (PR #687, 2026-12-02) | [item stock](../warehouse/item-stock/README.md) (S7b rows) |
| S7c1 | Transfer on items, GOOD only: the reservation at draft creation, Send to "Dalam Perjalanan", Receive, return, and loss | Merged into `staging` (PR #723, 2026-12-04) | [item stock](../warehouse/item-stock/README.md) (S7c1 rows), ADR 0025 |
| S7c2 | Stock opname on items, GOOD only; the opname is the cut-off history (ADR 0023 decision 6); no carry job | Merged into `staging` (PR #742, 2026-12-05) | [item stock](../warehouse/item-stock/README.md) (S7c2 rows) |
| S7e | The condition RETURN, the condition moves, REJECT and RETURN on item transfers, the outlet return receipt, and the disposal "Pemusnahan" with approval | Merged into `staging` (PR #759, 2026-12-05) | [item stock](../warehouse/item-stock/README.md) (S7e rows) |
| S7f | Outlet item stock (Follow-up 1a): live outlets hold FG GOOD and RETURN; transfers to and from outlets; adjust at an outlet | Merged into `staging` (PR #771, 2026-12-06) | [item stock](../warehouse/item-stock/README.md) (S7f rows) |
| S7g | Outlet sales import "Impor Penjualan Outlet" (Follow-up 1b) | Merged into `staging` (PR #783, 2026-12-06) | [item stock](../warehouse/item-stock/README.md) (S7g rows) |

Every S7 part is on `staging` only. The PRD status stays `qa` until the release to `main`. The open item-stock work is in [item stock README → Follow-ups](../warehouse/item-stock/README.md) 4–7, 9, and 10.

S7d and the CSV rules of ADR 0024 (user decision, 2026-12-02; since the back-merge of #672 every CSV import uses them). S7d implements the primitives of ADR 0024 at the places the ADR names, and only the S7d import uses them: `parseCsvNumber` (`packages/shared/src/lib/csv-number.ts`, a verbatim copy of the file of the CSV branch), `DecodeCsv` and `DetectCsvDelimiter(text)` (`apps/api/src/lib/csv.ts`), the option `excelCompat` of `GetUploadedFile` (`apps/api/src/lib/get.file.ts`), and `CsvRulesAlert` (`apps/web/src/components/import/csv-rules-alert.tsx`). The other eight CSV imports stay unchanged here. The branch `bugfix/csv-excel-sheets-compat` rewires them later. Its merge rules are in ADR 0024 §8, which sits on that branch until it merges: the two branches hold the same copies of these files, so the second merge sees no conflict in them.

Items of the first draft (status 2026-12-07):

- [x] `warehouse/transfer` and `warehouse/stock-opname` on items: done by S7c1 and S7c2 with new item documents, not by `item_id` on the old tables. The old documents stay on the old stock until S12.
- [x] The `entity_type` CHECKs of section 4.3 (D6, D7): not needed. Item stock has its own tables with no `entity_type` and no link to the old stock.
- [ ] `@erp/shared` `enums.ts` (`MovementEntityType`), `integration/warehouse`; web `inventory` stock: these stay on the old stock. They move with S11 (integration) and S12 (contract).
- [ ] Still open in item stock: RETURN to GOOD through production rework, condition checks through the QC Warehouse, opname of REJECT and RETURN, REJECT and RETURN on RM items, GOOD back from an outlet, and opname at outlets ([item stock README → Follow-ups](../warehouse/item-stock/README.md) 4–7, 9, 10). POS and e-commerce on outlet item stock: S10 and S11.

### S8 — Forecast FG core (migrate)

Rewritten at its discovery (2026-12-08): [forecast fg-items README](../forecast/fg-items/README.md) holds the scope, BR1–BR18, and the intended differences ID1–ID6. Discontinue moves in S9; the BOM projection on the item recipe moves in S3b; the old `forecast/recipe` screens and import are removed in S8. The checklist below is history.

In place ([Decision 2026-12-07](#decision-2026-12-07-in-place-with-archive-tables)). History: the archive tables of that decision were replaced on 2026-12-08 by an `item_id` key on the existing tables ([ADR 0029](../../architecture/0029-item-key-on-legacy-tables.md)).

Note from item stock (2026-12-02): a forecast that reads item stock uses the live balance (`readItemStockBalances`) or the ledger for a past month, never a month row. A write that needs stock posts at the posting time and never back-dates (ADR 0023).

- [ ] Forecast FG reads the item recipe of S3a, in module `production` (from 2026-11-30). `FGRecipe` and `FGRecipeItem` get no `item_id`: the item recipe replaces them. Rewrite this slice at its own discovery.
- [ ] `Forecast`, `FinishGoodForecastParam` (with `ForecastGroup` members), `FGSafetyStock`,
  `DiscontinueAnchor` (`fg_id`, `anchor_rm_id`) → `item_id`.
- [ ] `forecast/internal`, `forecast/run` (queue), `forecast/forecast.service.ts` (`fg_code`), `forecast/recipe`
  (also `recipe/import`), `forecast/discontinue` (also its sign-off), `forecast/settings`, `forecast/sales-analytics`.
- [ ] `lib/planning/recipe-bom.utils.ts`, `lib/planning/settings.bootstrap.engine.ts`.
- [ ] `@erp/shared` `forecast/*`; web `forecast` (recipe, settings, discontinue, sales-analytics).

### S9 — Prodev (migrate)

Status 2026-12-17: merged into `staging` (PR #966; S9a Prodev and S9b Forecast Discontinue): [plan S9a](../../plans/2026-12-16-item-s9a-prodev.md), [plan S9b](../../plans/2026-12-16-item-s9b-discontinue.md), module docs [prodev items](../prodev/items/README.md) and [discontinue items](../forecast/discontinue-items/README.md). The checklist below is history.

In place ([Decision 2026-12-07](#decision-2026-12-07-in-place-with-archive-tables)). History: the archive tables of that decision were replaced on 2026-12-08 by an `item_id` key on the existing tables ([ADR 0029](../../architecture/0029-item-key-on-legacy-tables.md)).

- [ ] `ProdevProjectionMember` (`fg_id`, `reference_fg_id`), `ProdevForecast`, `ProdevSalesCopy`,
  `ProdevRecommendationCorrection` → `item_id`.
- [ ] `prodev/internal` (`prodev.role.utils.ts`), `prodev/options`, `prodev/projection`, `prodev/forecast`,
  `prodev/recommendation`, `prodev/sign-off`.
- [ ] `@erp/shared` `prodev/*`; web `prodev`.

### S10 — Outlet (migrate)

Rewritten at its discovery (2026-12-16): [outlet items README](../outlet/items/README.md) holds the scope, BR1–BR13, and
the intended differences ID1–ID6. The outlet sales data are JSON files keyed by the product code, so ADR 0029 does not
apply: only the master lookup moves to the FG item SKU. S10 also removes the old outlet stock and its key
`outlet:stock:read`, and moves the outlet item stock to `/outlet/stock` (Decision 2026-12-08 item 4). The checklist below is history.
Status 2026-12-17: merged into `staging` (PR #977, 85a78d43e). Next slice: S11.

- [ ] `outlet/safety-stock`, `outlet/stock`, `outlet/upload` (matches `product_code` to the FG code), `outlet/view`;
  `@erp/shared` `outlet/*`; web `outlet`.

### S11 — Integration API (migrate)

Rewritten at its discovery (2026-12-17): [integration items README](../integration/items/README.md) holds the scope,
BR1–BR21, and the intended differences ID1–ID11. The wire shape is not kept: the user removed `slug` and `fg_slug`,
refused negative balances from stock documents, and moved `refund` to RETURN (breaking for POS and Ecommerce; Rollout in
that README). No table gets `item_id` (ADR 0029 does not apply): the catalog and the outlet stock read items and the
item stock; the stock documents post to the item stock ledger. The ERP item outlet writers refuse an outlet that an
integration client owns. Branch `feature/item-s11-integration`. Status 2026-12-17: merged into `staging` (PR #994, 1a2ac5166). Next slice: S12. The checklist below is history.

- [ ] `integration/catalog`, `forecast-group`, `outlet-stock`, `stock-document`; the S0.1 baseline stays green.
- [ ] `lib/integration-openapi.ts`, `docs/integration/openapi.v1.json`, `apps/api/scripts/integration-openapi.ts`,
  web `integration-client/integration-docs.openapi.ts`, Postman collection (`apps/api/scripts/sync-postman.ts`).

### S12 — Contract and release

Status 2026-12-22: designed ([item release](release/README.md), ADR 0031), split into S12a–S12f (two releases). S12a, S12b, S12c-1, S12c-2, S12e, and S12f are merged into `staging` with QA PASS (PR #1004, #1013, #1012, #1016, #1025, #1048). Release 1 is not on `main` (the user's step). S12d waits for the release 1 sign-off: it is designed, its [plan](../../plans/2026-12-22-item-s12d-contract-migration.md) is written, and its build starts only after the written sign-off (BR17). The drop job of Q70 comes later. Details per sub-slice: S12a (migration script `item:migrate` and release gate tool `item:gate`) merged to `staging` (PR #1004, QA PASS); the development rehearsal moved 374 FG and 465 RM (77 paired) into 762 items with every control total equal. S12c-1 (gate rules of the earlier slices, GAP analysis, [runbook](release/runbook.md)) merged to `staging` (PR #1012, QA PASS): 0 GAP in production mode and in RM Issuance mode on development clones ([gap analysis](release/gap-analysis.md)); release 1 is forward-fix only. S12b (removal of the FG and RM code, records) implemented, QA PASS (PR #1013, [plan](../../plans/2026-12-18-item-s12b-removal.md)). S12c-2 (production clone rehearsal, final gate run) implemented 2026-12-19, merged into `staging` (PR #1016, QA PASS; [rehearsal](release/rehearsal.md)): 0 GAP on the three deployments in both modes. S12e (parity audit fixes, PR #1025) and S12f (full history on item keys, PR #1048) are merged into `staging` with QA PASS. S12d after the user sign-off of release 1. Item stock Follow-ups 4–7, 9, and 10 wait until S12 is done (part C).

- [ ] Drop every old `fg_id` / `rm_id` / `raw_material_id` / `anchor_rm_id` / `reference_fg_id` key that a slice replaced.
- [ ] Decide the end shape of `finish_goods` / `raw_materials`: detail tables of `items`, or merged into it.
- [x] (S12b, PR #1013) Sheet sync failure tables, `queues/fg-sheet.queue.ts` payload, `sheet-failure-cleanup`; drain the queues before deploy. Decided 2026-12-07 (user): the FG and RM sheet sync is likely not used. Items get no sheet sync; S12 removes the old one.
- [ ] Drop `finish_good_categories` and `raw_mat_categories` after S5 moves the forecast filters; remove `master/fg-category`, `master/rm-category`, and their web pickers. Sizes and units stay (items use them). Decided 2026-12-07 (user, F3).
- [x] (S12b, PR #1013; allowlist narrowed in S12f, PR #1048) Frozen-table arch test, seeds and `seed-data/*`, scripts (`benchmark/*`, `repair-forecast-percentage-data.ts`).
- [ ] Module docs with FG/RM terms: `docs/modules/{inventory,forecast,prodev,purchase,qc,warehouse,integration}`,
  `docs/modules/table-reports.md`, `docs/product-context.md` (item, SKU, type).
- [x] Runbook and a rehearsal on a fresh production copy (production database is never reset). Runbook written in S12c-1 ([runbook](release/runbook.md)); the rehearsal on the production clones of the three deployments ran in S12c-2 ([rehearsal](release/rehearsal.md)).
- [x] Pair removal, step 1 (S5, D4), S12a: the migration script maps the history rows of a paired RM to the FG item with the same SKU. Development database tables with rows: `rm_stocks`, `stock_opname_items`, `stock_movements`, `purchase_order_items`, `rm_work_orders`, `fg_recipe_items`, `supplier_materials`, `rm_anchor_group_items`. The script checks unique-key collisions on the FG item before it writes.
- [ ] Pair removal, step 2 (S5): after the script, remove the pair: `raw_materials.paired_fg_id`; the triggers `fg_rm_pair_invariant_rm` and `fg_rm_pair_invariant_fg` (migration `20261112090000_fg_rm_pair_invariant`); `finish_goods.count_fg_stock_in_rm_planning` (F1–F3); the pair code in `inventory/fg` (`pair-rm.service.ts`, `paired-rm/`, builder, import bulk) and `inventory/rm` (`rm.service.ts`, `rm-write.service.ts`, `rm-trash.service.ts`); `inventory/inventory-pair.service.ts`; the pair read in `forecast/rm/internal/rm-planning.legacy.shared.ts`; the web pair UI (`features/inventory/fg/components/form/*paired-rm*`, `features/inventory/fg/components/table/row-actions.tsx`); `apps/api/scripts/backfill-paired-rm.ts`; and the pair tests.
- [ ] Pair removal, step 3 (S5): update or archive `docs/modules/forecast/paired-fg-stock/`, `docs/modules/qc/handover-to-fg/`, and `docs/testing/fg-paired-rm-fe-uit.md`.

## 7. Dependencies

Current order (2026-12-07; it replaces the diagram below for the open work):

```
Foundation:  F1 recipe line unit ─┐
             F2 S3a-2 Resep step ─┤
             F3 S6 master guards ─┴─► S8 ─► S3b ─► S4 ─► S9 + Discontinue ─► S10 ─► S11 ─► S12
             (F4 S0.1 baseline: deferred 2026-12-08; S8, S4, and S11 save it per endpoint)
```

S5 is folded into S12 (2026-12-16).

F1–F3 touch separate folders. Two of them can run at the same time, each in its own worktree and test slot.

First draft (2026-11-27, history):

```
S0.1 ─► S1 ─► S1b ─┬─► S2 ─► S3b ┐   (S2 ─► S2B; S1 ─► S3a-1 ─► S3a-2; S3a-1 ─► S3b, S3a-1 ─► S8)
            │      │     └► S4 ──┼─► S5 ─► S12
            ├► S6 ─┼─────────────┤
S0.2 ───────┼► S7 ─┼─────────────┤
S0.3 ───────┼──────┴► S8 ─► S9 ──┤
            ├► S10 ──────────────┤
S0.1 ───────┴──────── S11 ───────┘   (S11 also needs S1b)
```

S1b comes before every issuance reader: S3, S8, S9, S11. After S1b, the slices S6–S11 touch separate
module folders. Two of them can run at the same time, each in its own worktree and test slot.
S3b and S4 both need S2. S3b also needs S3a and item stock. S8 reads the item recipe of S3a (module `production`). S5 needs S2, S3b, and S4.

## 8. Open decisions

| ID | Decision | Blocks |
|---|---|---|
| D1 | How every writer and the ~200 test fixtures fill `item_id`: a DB trigger on insert, or a service helper | S1 |
| D2 | `items.id`: reuse the FG id for FG items and the RM id for RM items, or a new id with a legacy map. Reuse keeps the sign-off fingerprints and the polymorphic `entity_id` values valid | S1; S3, S7 |
| D3 | Stock: one `item_stocks` table, or `item_id` on the two stock tables | S7 |
| D4 | History of a paired RM in S5: move every row to the FG item, or keep the old rows read-only | S5 |
| D5 | Production holds `main` until S12 (README Rollout). Alternative: make each slice safe for production and release it | every slice |
| D6 | Decimal quantity of an FG item with the flag in an RM warehouse (old Q4) | S4, S7 |
| D7 | Transfer from an RM warehouse to an FG warehouse (old Q6) | S7 |
| D8 | Usage of an FG item with the flag in RM Recommendation. Option A: its own FG issuance. Option B: the FG forecast | S3 |
| D9 | Issuance: two tables with `item_id`, or one `item_issuances` table (`qty` Int vs Decimal) | S1b, S5 |
| D10 | Permission key for FG purchase data (MOQ, price, suppliers, flag) | S2 |
| D11 | Polymorphic `entity_id` in the stock ledger, condition documents, and opname lines: rewrite or keep | S7 |
| D12 | Active sign-offs when an id changes: keep valid (D2 reuse) or end them in the migration | S3, S8, S9 |
| D13 | Warehouse type that receives an FG item from a PO | S4 |
| D14 | `count_fg_stock_in_rm_planning` (F1–F3): merge into the flag, keep, or drop | S2, S5 |

Status of these decisions (2026-12-07):

- Answered by the new `item` module and the fresh start: D1, D2, D3, D9, D11, D12 (no `item_id` on old tables, no reuse of old ids, item stock in its own tables).
- D5: production waits for the final `staging` → `main` release, with the release gate of the [Decision 2026-12-07](#decision-2026-12-07-in-place-with-archive-tables).
- D6, D7: not needed (section S7, "Items of the first draft").
- D10: `item:fg:write` / `item:rm:write` (section S2).
- D14: dropped. No flag on items (section S3b).
- Item status: stays ACTIVE, NEW_LAUNCHING, DISCONTINUE (user, 2026-12-07). No PENDING or FAVOURITE on items.
- D4: answered 2026-12-16 (user). The S12 migration script maps the history rows of a paired RM to the FG item with the same SKU. Development data: 77 of 77 paired RM have RM barcode = FG code, and `items.sku` is unique for all types.
- D8, D13, and the purchase unit: answered by S3b and S4 (see their module docs). No decision of this table is open (2026-12-17).
