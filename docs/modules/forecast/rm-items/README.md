> History note (S12b, 2026-12-18): this file uses terms of the old FG and RM masters ("Daftar Produk", "Daftar RM", RM barcode, FG code, paired RM). S12 removes those masters. Read each hit of these terms as history. Items replace them (`docs/modules/item/`).

# RM Recommendation on items (item slice S3b)

> **Since the Estimasi Pembelian job** (`docs/plans/2026-12-29-ppic-purchase-estimate.md`): the Kandidat WO page, its endpoints, the six candidate keys, and the old sign routes are removed. The unfinished legacy units move to the new flow at the release ([purchase-estimate README BR11–BR15](../purchase-estimate/README.md)). Text in this module folder about them is history.

Status: S3b-1 (FG mode, BR1–BR21) implemented on `feature/item-s3b-rm-recommendation` (PR #856); S3b-2 (BR22–BR27) implemented on `feature/item-s3b2-rm-engine` ([plan S3b-2](../../../plans/2026-12-10-item-s3b2-rm-engine.md)). Module docs: [data](data.md) · [flow](flow.md) · [api](api.md) · [ui](ui.md))
Owner modules: backend `apps/api/src/modules/application/forecast/rm/`, `apps/api/src/modules/application/forecast/recipe/recipe-bom.shared.ts`, `apps/api/src/lib/planning/recipe-bom.utils.ts`, `apps/api/src/modules/application/forecast/internal/sign-off/`; contract `packages/shared/src/forecast/rm/`; frontend `apps/web/src/features/forecast/rm/`, `apps/web/src/features/forecast/settings/` (anchor group section removed)
Base path: `/api/app/forecast/rm`
Branch: `feature/item-s3b-rm-recommendation` (from `staging` c7d64cd8d)
Job: item slice S3b, order 2 of the module moves ([item slices → Principle and order](../../item/slices-todo.md#principle-and-order-user-2026-12-07)). Data model: [ADR 0029](../../../architecture/0029-item-key-on-legacy-tables.md).

## Purpose

RM Recommendation plans the purchase of items, not `raw_materials`. The existing module, routes, menu, and
screens change in place on `staging`. The RM planning tables keep their rows and get an `item_id` key. Production
gets the change only at the final release, after the release gate comparison.

## Problem and impact

- **Problem.** RM Recommendation reads `raw_materials`, `fg_recipe_items`, `rm_stocks`, and the old FG forecast
  rows (`recipe-bom.shared.ts:133-139` filters `item_id: null`). After S8 the FG forecast plans FG items, so the
  FG mode of RM Recommendation and the BOM projection stop on `staging` until this slice. PO (S4) and Prodev (S9)
  cannot move to items until RM Recommendation does.
- **Who has it.** PPIC planners (Master RM, the group tabs FFO, FP Import, FP Local, Kertas Tester, Recommendation
  Sementara), makers and approvers of the Recommendation sign-off, and planners who write Work Orders.
- **Outcome.** A planner reads the need, the safety, the stock, and the recommendation of RM items and of FG items
  with "Rencanakan Pembelian", writes Work Orders and notes, and signs the Recommendation per group.
- **Success signal.** On a production clone after the S12 migration script, the BOM need and the RM
  Recommendation per SKU and month of the `staging` build equal the `main` build, except the intended differences
  below (release gate, decision item 8).
- **Delivery.** Two PRs into `staging` (user, 2026-12-09): **S3b-1** = FG mode (BR1–BR21); **S3b-2** = RM_ENGINE
  mode (BR22–BR27). This discovery covers both.
- **Non-goals.**
  - PO, Kandidat WO, PO allocation, QC, and the purchase unit: S4. Item Work Orders stay out of Purchase until S4 (BR15).
  - Prodev and Forecast Discontinue (their Work Orders, corrections, sign-off, and reads of notes): S9.
  - Rounding to a purchase unit: S4 (section S4 "Purchase unit"). S3b rounds in the item unit.
  - Any change to `raw_materials`, `rm_stocks`, `rm_issuances`, `fg_recipe_items`, and the anchor group tables:
    untouched, removed in S12.
  - The S12 migration script and the comparison tool (own job).
  - Organization isolation (open decision S09).
- **Affected modules and data.** `forecast/rm` (all sub-features), `forecast/recipe/recipe-bom.shared.ts`,
  `lib/planning/recipe-bom.utils.ts`, `forecast/internal/sign-off`, `forecast/settings` (anchor group section).
  Tables re-keyed (BR2): `rm_work_orders`, `rm_work_order_changes`, `rm_planning_notes`,
  `rm_planning_note_revisions`, `rm_planning_visibilities`, `rm_need_overrides`, `rm_recommendation_corrections`,
  `raw_material_forecast_params`, `rm_forecasts`, `rm_safety_stocks`, `rm_forecast_model_decisions`. Readers:
  `forecasts` and `fg_safety_stocks` item rows (S8), `production_recipes` and `production_recipe_lines` (S3a, F1),
  item unit conversions, `item_stock_balances` (ADR 0023), `item_suppliers` (S2), `item_issuances` (S1b, S3b-2).

### Weak points of the request

1. **Purchase stops for items between S3b and S4.** `rm_work_orders.rm_id` is NOT NULL today
   (`schema.prisma:1078`). PO create rejects a Work Order whose `rm_id` differs from the PO line RM
   (`purchase/po/po.service.ts:1021`). Kandidat WO joins `raw_materials` (`candidates.open-work-orders.shared.ts:18`).
   Item Work Orders cannot reach a PO until S4. Accepted (user, 2026-12-09; decision item 7). [Certain]
2. **One fingerprint helper, two key kinds.** RM, Prodev, and Discontinue sign-offs share
   `forecast/internal/sign-off/sign-off-content.shared.ts:22-24`. Prodev and Discontinue keep `rm_id` until S9.
   The helper must hash `item_id` for item Work Orders and `rm_id` for the others. [Certain]
3. **Kertas Tester is new logic, not moved logic.** No code holds a KT or KA prefix. TESTER comes from the anchor
   group membership today (`rm-planning.scope.shared.ts:289,455-462`). The prefix constant is a new rule. A new
   tester SKU with another prefix leaves the group with no error. [Certain]
4. **Items have no RM forecast parameters.** RM_ENGINE mode needs z value, total need horizon, and safety % per RM
   (`raw_material_forecast_params`, `schema.prisma:2614`). S3b-2 re-keys that table. Dev: `fg_forecast_active` =
   true and `rm_forecasts` holds 0 rows, so RM_ENGINE has no data to compare today. [Certain]
5. **`staging` stops in parts.** Between S3b-1 and S3b-2, RM_ENGINE mode stops on `staging`. Until S4, Open PO
   is 0 for items. Until S9, the Prodev supply adjustment (`rm-open-po.shared.ts:54,135`) is 0 for items. [Certain]
6. **Mixed rows in one table.** Old RM rows (with `rm_id`, `item_id` empty) stay beside item rows. A reader without
   the filter counts old rows (ADR 0029 consequence). [Certain]
7. **Fresh start.** Item stock, recipes, and suppliers on `staging` hold hand-entered data. A recommendation on
   `staging` proves the code, not the numbers. The release gate proves the numbers. [Certain]
8. **The Sementara copy doubles the read paths.** Main got `/forecast/rm-tmp` and the query flag `temporary_view`
   (#843, `docs/plans/2026-12-08-forecast-fg-tmp.md` Tasks 5–10). A back-merge brings it to `staging` on the old RM
   code. S3b moves it to items with the rest (BRIEF 2026-12-09). The S3b build starts after that back-merge. [Certain]

## Codebase findings

- Exists: read path. `rm-forecast.service.ts:82` `get` → `applyRecommendationSettings`
  (`internal/rm-recommendation-settings.shared.ts:16`) → `getForecastRm` (`internal/rm-forecast.read.shared.ts:279`).
  FG mode source: `loadRmPlanningSource` (`internal/rm-planning.source.shared.ts:78`) → `loadBomProjection`
  (`forecast/recipe/recipe-bom.shared.ts:92`). Formula: `calculatePlanning` (`internal/rm-planning.utils.ts:21`):
  max(0, Σ effective need over the horizon + safety − stock − covering). [Certain]
- Exists: RM_ENGINE run. `run/run.service.ts:50` → `run/queue/run.worker.ts:20` → `runRmForecast`
  (`internal/rm-forecast.run.shared.ts:798`). Usage switch `rmUsageSourceOf` (`internal/rm-usage.shared.ts:21`):
  FG active → `BOM_ONLY`; inactive → `RM_ISSUANCE_AND_BOM` (issuance-mode BR8). [Certain]
- Exists: S8 item FG forecast in `forecasts.item_id` and `fg_safety_stocks.item_id` (migration
  `20261208120000_forecast_item_key`). No RM code reads them yet. [Certain]
- Exists: item recipe `ProductionRecipe` (`schema.prisma:4696`) and `ProductionRecipeLine` (`:4716`) with
  `unit_id` (null = the component item unit, F1). Conversion: `quantityInItemUnit`
  (`packages/shared/src/lib/unit-ratio.ts:145`); the recipe report has a private copy
  (`production/recipe/recipe-report.shared.ts:119,145`). Reuse candidate for the BOM projection. [Certain]
- Exists: `readItemStockBalances` (`lib/item-stock-ledger.ts:255`) returns raw rows per item × location ×
  condition. `loadLiveItemStock` (`forecast/internal/forecast.stock.shared.ts:36`) sums GOOD over live STANDARD,
  QC_INCOMING, and IN_TRANSIT Warehouses, but is hard-coded to `item_type = 'FG'` (`:46`). [Certain]
- Exists: old RM stock = GOOD `rm_stocks` row of the month outside QC_INCOMING (`forecast.stock.shared.ts:61`);
  "Di QC" = HOLD + GOOD in QC (`:123`); "Belum SO bulan ini" from an earlier month row (`:88`). [Certain]
- Exists: Open PO = `fetchOpenPoQuantityMap` (`internal/rm-open-po.shared.ts:16`) on `purchase_order_items.rm_id`. [Certain]
- Exists: planning group from the single preferred supplier (fragrance → FFO, IMPORT → FP_IMPORT, else FP_LOCAL),
  fallback by category slug `fragrance-oil` → FFO, else FP_IMPORT (`rm-planning.scope.shared.ts:89-93,291-292`;
  `rm-planning.utils.ts:76`). `item_suppliers` allows at most one preferred row per item
  (`schema.prisma:4296`). [Certain]
- Exists: `EXCLUDED_FORECAST_RM_BARCODES = ["FO-ALK"]` (`rm-planning.scope.shared.ts:104`), compared with
  `raw_materials.barcode` in scope, sign-off content (`sign-off-content.shared.ts:55`), and Discontinue
  (`discontinue.read.shared.ts:22,26`). [Certain]
- Exists: Work Orders. `RMWorkOrder` (`schema.prisma:1076-1118`) with partial unique keys per source on
  `(rm_id, month, year)`; `RMWorkOrderChange` (`:1412-1429`). Writers: `rm-forecast.service.ts:241,295`,
  `internal/rm-work-order.shared.ts:79,178,215,251`, Discontinue `material.service.ts:243`, Prodev
  `work-order.service.ts:71,231`, Purchase `candidates.service.ts:160`, `approval.service.ts:89`. [Certain]
- Exists: sign-off fingerprint tuple `["wo", id, rm_id, qty]` (`sign-off-content.shared.ts:22`); stage DRAFT,
  DIAJUKAN, DIRILIS computed from the fingerprint (wo-signature BR21). [Certain]
- Exists: item issuance already applies the RM issuance mode (`item/issuance/internal/rm-issuance-mode.shared.ts`). [Certain]
- Exists: `Item.plan_purchase` (FG only, CHECK `items_plan_purchase_fg_check`), `Item.is_others`, `Item.status`
  ACTIVE, NEW_LAUNCHING, DISCONTINUE (`schema.prisma:4126-4160`). [Certain]
- Exists: web `/forecast/rm` (group by search param), dialogs for Work Orders, overrides, visibility, notes,
  sign-off, run, finalize; anchor group and buffer sections in `features/forecast/settings/components/`. Sidebar
  "Forecast RM": Master RM, FFO, FP Import, FP Local, Kertas Tester (`sidebar.config.ts:256-297`). [Certain]
- Exists: permission keys `forecast:rm:read`, `run`, `adjust`, `finalize`, `unfinalize`, `workorder-write`,
  `horizon-settings`, `anchor-groups`, `buffer` (`packages/shared/src/rbac/permissions.ts:108-117`). [Certain]
- Size: 45 API test files in `src/test/forecast/rm/`, 29 more that import `forecast/rm`; 64 web test files in
  `src/test/forecast/rm/`. [Certain]
- Dev data (local `flamboyan`, 2026-12-09): `fg_forecast_active` = true; 242 GENERAL Work Orders (latest
  2026-11); 0 active sign-offs; 2 anchor groups; 23 notes; 105 visibility rows; 0 overrides; 2 corrections;
  0 `rm_forecasts`; 464 RM, 0 Others; 5 FG with `count_fg_stock_in_rm_planning`. FG tester codes are `KTL-*`,
  `KTP-*`, `KTB-*` (63); absorb RM are `KA-0.6MM`, `KA-0.4MM`. [Certain]
- Practice: ADR 0029 (same table, second key; readers filter); ADR 0023 (live balance, no month row). [Certain]
- Practice: Parallel Change (expand → migrate → contract), Martin Fowler,
  <https://www.martinfowler.com/bliki/ParallelChange.html>. S3b is expand + migrate on these tables; S12 is the
  contract step. [Certain]

## Intended differences (for the release comparison)

| # | Old (`main`, RM) | New (`staging`, items) | Source |
|---|---|---|---|
| ID1 | Anchor group: KA need = sheets × stock per sheet; member rounding to whole sheets (BR19); group settings | Anchor group removed. KA need = KT need × the KT recipe line, converted by the KA unit conversion. No pack or yield rounding In RM Issuance mode a KA need is 0 when its KT items have no issuance; `main` forced the anchor members to the FG BOM (S12c-1 T7, user 2026-12-18). In RM Issuance mode a KT anchor member follows its own issuance, so its need is 0 while it has none; `main` forced the BOM path (S12c-1 Q32). | User, 2026-12-01, 2026-12-07 |
| ID2 | TESTER = members of a valid anchor group | TESTER = FG items with SKU prefix `KT` and "Rencanakan Pembelian", and RM items with SKU prefix `KA-` | User, 2026-12-07, 2026-12-09 |
| ID3 | Tester safety = group `safety_percentage` | A KT item uses its standard FG item safety | User, 2026-12-07 |
| ID4 | Stock = GOOD month row outside QC; "Di QC" (GOOD + HOLD in QC) covers the need; "Belum SO bulan ini" mark | Stock = one live GOOD total over every live Warehouse, QC included; no "Di QC" column; HOLD does not count; no "Belum SO" mark. Changed 2026-12-21 (QC back-merge BR16): HOLD in a QC Warehouse counts too (BR8) | User, 2026-12-09; user, 2026-12-21 |
| ID5 | A paired RM is planned; PS1 counts the paired FG stock (`count_fg_stock_in_rm_planning`) | No paired RM. An FG item with "Rencanakan Pembelian" is planned itself and counts its own stock. Without the stock flag, `main` planned the paired RM with the RM stock only, so the item recommendation drops by its stock (S12c-2 Q35) | User, 2026-12-07 (D14) |
| ID6 | Recipe lines without a unit (hidden decimals such as 0.003910 KG) | Item recipe lines with a unit, converted by the item unit conversion On a migrated recipe line (S12a) the quantity keeps its decimals; `main` floors each line to whole units, so the BOM need differs by less than one unit per line (S12c-1 T7, user 2026-12-18). The floor also moves the Safety column of `main` (S12e audit: 24 SKUs, less than one unit per line; release Q52). | F1, user 2026-12-07 |
| ID7 | Eligible FG in the BOM: ACTIVE and FAVOURITE | ACTIVE FG items (inherits S8 ID2) | S8 |
| ID8 | Several preferred suppliers keep an RM in "All" only | An item has at most one preferred supplier, so the case does not exist | `schema.prisma:4296` |
| ID9 | The BOM passes the final forecast of a paired FG to its recipe components | An FG item with "Rencanakan Pembelian" allocates its gross forecast against its stock and then its open PO before its components (BR26a); for example the components of an atomizer bought complete get no need for the months that its stock and open PO cover | User 2026-12-19 (S12c-2 Q35) |
| ID10 | The issuance of an FG outside ACTIVE and FAVOURITE adds nothing to the safety of its paired RM | An FG item counts its own issuance in its safety whatever its status (BR24); for example a NEW_LAUNCHING item with 1 issued in the window gets safety 1 / W | User 2026-12-19 (S12c-2 Q37) |
| ID11 | `main` plans an RM with the stock of the current month only ("Belum SO bulan ini" mark for a key without a current-month row) | Items plan an RM with the carried balance, the latest month up to the cutover month (BR9, Q38); for example a key with 30 in the previous month and no current-month row has stock 30 | User 2026-12-19 (S12c-2 Q41) |
| ID12 | The RM detail shows the z value of the RM forecast parameters | The item detail has no forecast block; `z_value` stays stored in the item parameter row and used by the RM run and the RM Recommendation response | User, 2026-12-19 (release Q50) |

`staging` gaps until a later slice (not release differences): Discontinue notes read-only until S9; Open PO = 0 and no Kandidat WO or PO allocation for
items until S4; Prodev supply = 0 until S9. The S3b-1 stop of RM_ENGINE mode (409 `RM_ENGINE_NOT_ON_ITEMS`) ended with S3b-2.

## Rollout

- At the release, every active RM_GROUP sign-off on production becomes STALE (BR14). Planners sign the open units
  again. The user owns the planner notice.
- S3b-2: drain the RM run queue (`RM_FORECAST_RUN`) before deploy. A job in flight holds old RM ids.
- The S12 migration script fills `item_id` on every table of BR2 by the map RM barcode = SKU.

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | RM Recommendation plans RM items and FG items with "Rencanakan Pembelian" (`plan_purchase`), not in Trash. Old RM, paired RM, and FG items without the flag are not planned. In FG mode an item without Others is listed when it has a need source (BR4, BR5), as today (issuance-mode BR11) | User, 2026-12-07 | service | implemented (S3b-1) |
| BR2 | The tables in "Affected modules and data" keep their rows. Each gets `item_id` and `item_type`. Old rows keep `rm_id` with no `item_id`. The migration writes no row. `raw_material_forecast_params` is a configuration row (Cascade, L514); the others keep Restrict | ADR 0029; user, 2026-12-09 | migration | implemented (S3b-1) |
| BR3 | Every RM Recommendation read, write, export, print, run, and sign-off uses rows with an `item_id` only. Old RM rows never show, count, lock, or change | ADR 0029 decision 6 | service | implemented (S3b-1) |
| BR4 | FG mode (`fg_forecast_active` = true): the need of a component item in month M = Σ over ACTIVE FG items of the FG forecast after the FG stock allocation (as today, `recipe-bom.utils.ts:83,121`) × the item recipe line, converted to the component item unit | User, 2026-12-08 (S3b owns the BOM) | service | implemented (S3b-1) |
| BR5 | FG mode: the need of an FG item with "Rencanakan Pembelian" in month M = its own gross item FG forecast of M + its need as a component (BR4) | User, 2026-12-09 (D8) | service | implemented (S3b-1) |
| BR6 | FG mode safety: a component item gets Σ FG safety line × recipe line (rm-model-safety BR2–BR6, on item rows). An FG item with "Rencanakan Pembelian" adds its own FG safety line. A KT item uses this same rule; no group safety % | User, 2026-12-07, 2026-12-09 | service | implemented (S3b-1) |
| BR7 | Every unit step uses the item unit conversion: recipe line unit → component item unit. No other unit setting exists. The BOM magnitude guard stays (400 above `Number.MAX_SAFE_INTEGER`) | Unit conversion BR4–BR9; F1 | service | implemented (S3b-1) |
| BR8 | Stock of an item = its live GOOD balance summed over every live Warehouse (STANDARD, QC_INCOMING, IN_TRANSIT), plus its HOLD balance in a QC Warehouse (changed 2026-12-21, QC back-merge BR16: a receipt posts HOLD in Gudang QC until the QC decision, so the planning must see it; source `PLANNING_STOCK_CONDITION`, `forecast.stock.shared.ts`). Outlets, REJECT, RETURN, and HOLD outside a QC Warehouse do not count. Master RM shows one "Stok" column. The group tables (FFO, FP Import, FP Local, Kertas Tester, and their Sementara copies) have no own Stok column: the Net Stock cell shows the same live total as "Stok: n", as before. No "Di QC" column; no "Belum SO" mark. Every period reads the live balance | User, 2026-12-09; ADR 0023; group-table wording: user, 2026-12-09 (QA Q1) | service, web | implemented (S3b-1) |
| BR9 | Open PO of an item is 0 until S4. The Prodev supply adjustment of an item is 0 until S9 | User, 2026-12-09 | service | implemented (S3b-1). Open PO part replaced by S4 BR17 (Open PO of items, [po-qc-items](../../purchase/po-qc-items/README.md)); the Prodev part stays until S9 |
| BR10 | Planning group of an item: from its preferred `item_suppliers` row (fragrance supplier → FFO, IMPORT → FP Import, LOCAL → FP Local); without one, item category slug `fragrance-oil` → FFO, else FP Import | Old rule, key change only (`rm-planning.scope.shared.ts:89-93,291-292`) | service | implemented (S3b-1) |
| BR11 | TESTER (Kertas Tester): FG items with SKU prefix `KT` and "Rencanakan Pembelian", and RM items with SKU prefix `KA-`. TESTER wins over the supplier group. The prefixes live in one named constant in `@erp/shared` | User, 2026-12-07, 2026-12-09 | service, contract | implemented (S3b-1) |
| BR12 | The anchor group feature is removed: the Settings section, routes, preview, and every read. Its tables and rows stay untouched. The recommendation stays in the item unit with the rounding of a regular RM | User, 2026-12-01, 2026-12-07 | route, service, web | implemented (S3b-1) |
| BR13 | Work Orders of items: one GENERAL Work Order per item and month. Save, reset, approve, correction, and history keep their behavior on items. Approve and correction of an item run through item endpoints under `/forecast/rm`, with the Purchase candidate keys of the item's bucket, because the Purchase candidate endpoints stay on RM until S4. Each change writes an item-keyed change row | ADR 0029; wo-signature | service, DB | implemented (S3b-1) |
| BR14 | Sign-off units stay (month, year, planning group). The fingerprint hashes `item_id` for item Work Orders; Prodev and Discontinue keep `rm_id` until S9. The migration ends no sign-off; an old active RM_GROUP sign-off reads STALE | User, 2026-12-09 | service | implemented (S3b-1) |
| BR15 | Until S4, item Work Orders do not show in Kandidat WO and cannot be allocated to a PO | User, 2026-12-09 | service | implemented (S3b-1). Replaced by S4 BR4 (Kandidat WO from item Work Orders, [po-qc-items](../../purchase/po-qc-items/README.md)) |
| BR16 | Notes (with revisions), visibility, need overrides, and corrections keep their rules on items (rm-notes BR1–BR9 and the existing planning rules). Discontinue keeps reading old RM notes until S9 | User, 2026-12-09 | service | implemented (S3b-1) |
| BR17 | The excluded SKU `FO-ALK` is not planned. It compares the item SKU | Slices-todo §5; FO-ALK = barcode = SKU | service | implemented (S3b-1) |
| BR18 | Recommendation Sementara (`/forecast/rm-tmp`, query flag `temporary_view`) moves to items with the rest: same item rows, its FG numbers without Toko and Gudang safety and with the Top 6 boost; no Finalize, Unfinalize, or sign-off | User, 2026-12-09 (BRIEF); #843 | service, web | implemented (S3b-1) |
| BR19 | The RM Recommendation contract identifies an item by `item_id` in requests and paths. Responses show `item_id`, `sku`, `item_type`, and the item name. The screens show "SKU" | S8 BR18 pattern | contract | implemented (S3b-1) |
| BR20 | Permission keys stay. Finalize, unfinalize, run, adjust, horizon settings, buffer, report, CSV, and print keep their behavior on items | In place decision | route, service | implemented (S3b-1) |
| BR21 | Readers outside this module that read RM planning rows keep the old key until their slice: Discontinue, Prodev (S9), Purchase (S4). The note column of Forecast Discontinue shows the old RM note as read-only text until S9: no edit and no history (the note endpoints take an item) | Decision item 7; user, 2026-12-09 (build) | service, web | implemented (S3b-1) |
| BR22 | S3b-2, RM_ENGINE mode (`fg_forecast_active` = false): the run plans RM items and FG items with "Rencanakan Pembelian". It writes item-keyed `rm_forecasts`, `rm_safety_stocks`, and model decisions. With FG Forecast active the run answers 409 `RM_RUN_FG_FORECAST_ACTIVE` and enqueues nothing (FG mode needs no run, BR4) | User, 2026-12-09 ("Dua mode"); ARC, 2026-12-10 (409) | route, service, worker | implemented (S3b-2) |
| BR23 | S3b-2: the usage of an RM item in month M = its item issuance of every channel + the FG item issuance of every channel × the item recipe (issuance-mode BR8 on items) | Issuance-mode BR8 | service | implemented (S3b-2) |
| BR24 | S3b-2: the usage of an FG item with "Rencanakan Pembelian" = its own item issuance of every channel + its usage as a component (BR23) | User, 2026-12-09 (D8 engine) | service | implemented (S3b-2) |
| BR25 | Each planned item has at most one forecast parameter row (z value, total need horizon, safety %). The horizon edit writes it (S3b-1); the safety % edit writes it (S3b-2). The run reads the z value of the row or the default; no endpoint edits the z value (as on `main`) | ADR 0029; `schema.prisma:2655` | service, DB | implemented (S3b-2) |
| BR26 | S3b-2: an Others item is forecast by hand only (issuance-mode BR15). The buffer applies as today (buffer apply BA1–BA9). Changed by S12c-1 (user 2026-12-18, T7 Y2): the RM run still plans an FG item with "Rencanakan Pembelian" when the item is Others; its FG Forecast stays by hand | Existing rules | service | implemented (S3b-2) |
| BR26a | S12c-1 (user 2026-12-18, Q31): an FG item with "Rencanakan Pembelian" nets its stock and then its open PO, month by month and never below 0, before its need is passed to its recipe components (for example a KT tester with 4,080,000 pieces on order adds no KA need) | User Q31 (item release README) | service | implemented (S12c-1 T8e) |
| BR27 | S3b-2: a FINALIZED item forecast row never changes on a run (as today) | Existing rule | service | implemented (S3b-2) |

## Acceptance criteria

Numbers assume need horizon 1, Open PO 0, and no override, unless the row says otherwise.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given ACTIVE FG item A with a recipe of RM items R1 and R2 (R2 in Trash), FG item B ACTIVE without the flag, FG item C ACTIVE with the flag and forecast 2027-01 = 10, when a planner opens Master RM for 2027-01, then R1 and C show; R2, A, and B do not | `/forecast/rm` | service test |
| AC2 | BR1 | Given old RM X (no item) with a recipe line and stock, when a planner opens Master RM, then X does not show | `/forecast/rm` | service test |
| AC3 | BR2 | Given 3 `rm_work_orders`, 2 notes, 4 visibility rows, and 1 correction with `rm_id` before the migration, when the migration runs, then the tables hold the same rows with the same values and an empty `item_id` | - | migration test |
| AC4 | BR3 | Given an old GENERAL Work Order of RM X for 2027-01 and an item Work Order of R1 for 2027-01, when a planner opens the Work Order list for 2027-01, then only R1's Work Order shows | `/forecast/rm` | service test |
| AC5 | BR3, BR14 | Given the old Work Order above, when the maker signs the FP Local unit of 2027-01, then the fingerprint covers R1's Work Order only | `/forecast/rm?group=FP_LOCAL` | service test |
| AC6 | BR4, BR7 | Given RM item R1 with unit KG and conversion 1 KG = 1000 GR, FG item A with recipe line R1 = 4 GR, A forecast 2027-01 = 100 and stock 0, when the planner opens 2027-01, then R1 need = 0.4 KG | `/forecast/rm` | service test |
| AC7 | BR4 | Given A forecast 2027-01 = 100 and 2027-02 = 100, A stock 150, recipe line R1 = 2 (item unit), when the planner opens 2027-01 with horizon 2, then R1 need 2027-01 = 0 and 2027-02 = 100 | `/forecast/rm` | service test |
| AC8 | BR5 | Given flagged FG item C forecast 2027-01 = 30, C stock 10, and FG item A forecast 2027-01 = 20 (stock 0) with recipe line C = 1, when the planner opens 2027-01, then C need = 50 and recommendation = 40 | `/forecast/rm` | service test |
| AC9 | BR6 | Given AC8, C's own FG safety line = 5, and A's FG safety line = 4, when the planner opens 2027-01, then C safety = 9 and recommendation = 49 | `/forecast/rm` | service test |
| AC10 | BR8 | Given R1 GOOD 50 at STANDARD W1, GOOD 20 at a QC Warehouse, HOLD 7 at the QC Warehouse, GOOD 3 at "Dalam Perjalanan", and REJECT 4 at W1, when the planner opens any month, then R1 Stok = 80 (changed 2026-12-21, BR16: the HOLD 7 at the QC Warehouse counts; it was 73) and no "Di QC" value shows. A HOLD in a non-QC Warehouse and the REJECT 4 do not count | `/forecast/rm` | service test + UI test |
| AC11 | BR8 | Given R1 has no balance row, when the planner opens the list, then Stok = 0 | `/forecast/rm` | service test |
| AC12 | BR9 | Given old RM X with an open PO of 100 and RM item R1 with the same SKU, when the planner opens R1, then Open PO = 0 | `/forecast/rm` | service test |
| AC13 | BR10 | Given RM items R1 (preferred supplier fragrance), R2 (preferred IMPORT), R3 (preferred LOCAL), R4 (no preferred, category `fragrance-oil`), and R5 (no preferred, other category), when the planner opens the groups, then R1 and R4 are in FFO, R3 in FP Local, R2 and R5 in FP Import | `/forecast/rm?group=…` | service test |
| AC14 | BR11 | Given flagged FG item `KTP-GOR`, FG item `KTL-HOL` without the flag, and RM item `KA-0.6MM` with a LOCAL preferred supplier, when the planner opens Kertas Tester, then `KTP-GOR` and `KA-0.6MM` show; `KTL-HOL` does not; `KA-0.6MM` is not in FP Local | `/forecast/rm?group=TESTER` | service test |
| AC15 | BR4, BR7, BR11 | Given `KA-0.6MM` unit KG with conversion 1 KG = 232 PCS KTP, flagged `KTP-GOR` with recipe line `KA-0.6MM` = 1 PCS KTP, `KTP-GOR` forecast 2027-01 = 464 and stock 232, when the planner opens Kertas Tester for 2027-01, then `KA-0.6MM` need = 1 KG and `KTP-GOR` recommendation = 232 | `/forecast/rm?group=TESTER` | service test |
| AC16 | BR12 | Given a planner with `forecast:rm:anchor-groups`, when the planner opens Forecast Settings, then no anchor group section shows, and `GET /api/app/forecast/rm/anchor-groups` returns no anchor data: the path reads as `GET /:item_id` and answers 422 (not a UUID) | `/forecast/settings` | route test + visual |
| AC17 | BR13 | Given R1 has a GENERAL Work Order for 2027-01, when a planner saves a second GENERAL Work Order for R1 in 2027-01, then the existing row changes (no second row) and one change row with R1's `item_id` is written | `/forecast/rm` | service test |
| AC17b | BR13 | Given R1 (bucket FP Local) has a DRAFT Work Order in a DIAJUKAN unit, when a user with `purchase:po:local:candidate-approve` approves it from the Recommendation, then it is APPROVED with the approver; a user with only `purchase:po:import:candidate-approve` gets 403 | `/forecast/rm?group=FP_LOCAL` | route test |
| AC18 | BR14 | Given an active maker sign-off of FP Local 2026-12 stored before the migration, when the planner opens FP Local 2026-12 after the migration, then its status is STALE and the stage is DRAFT | `/forecast/rm?group=FP_LOCAL` | service test |
| AC19 | BR14 | Given a Prodev unit with a Work Order of old RM X and a valid sign-off, when S3b is deployed, then the Prodev sign-off stays VALID | - | service test |
| AC20 | BR15 | Given an APPROVED item Work Order in a DIRILIS unit, when a buyer opens Kandidat WO, then the Work Order does not show | `/purchase/po/candidates` | service test |
| AC21 | BR16 | Given note version 1 on R1 for 2027-01, when a planner saves with version 0, then 409 and no revision row is written | `/forecast/rm` | route test |
| AC22 | BR17 | Given RM item `FO-ALK` used in an ACTIVE FG recipe, when the planner opens Master RM, then `FO-ALK` does not show | `/forecast/rm` | service test |
| AC23 | BR18 | Given FG item A in a Top 6 group with role MAIN_BOTTLE, a Percentage safety row (stored Safety Stock FC = 10, `avg_forecast` = 20), no Toko or Gudang safety, forecast 2027-01 = 100, stock 0, and recipe line R1 = 1 (item unit); R1 stock 0, when a planner opens 2027-01 on `/forecast/rm`, then R1 safety = 10 and recommendation = 110; on `/forecast/rm-tmp`, then R1 safety = 30 and recommendation = 130, and no Finalize, Unfinalize, or sign-off control shows | `/forecast/rm-tmp` | service test + UI test |
| AC24 | BR19 | Given R1 with `item_id` X, when a planner calls `DELETE /api/app/forecast/rm/workorder/X`, then R1's Work Order resets; an unknown id returns 404 | - | route test |
| AC25 | BR20 | Given a token without `forecast:rm:workorder-write`, when it saves a Work Order, then 403 | - | route test |
| AC26 | BR21 | Given an old Discontinue Work Order of RM X, when a planner opens Forecast Discontinue, then it still shows | `/forecast/discontinue` | service test |
| AC26b | BR21 | Given old RM X with a note for 2027-01, when a planner opens the Discontinue material view for 2027-01, then the note text shows and no edit or history control shows | `/forecast/discontinue` | UI test |
| AC27 | BR22, BR23 | Given FG Forecast inactive, RM item R1 with item issuance 2026-11 = 40 (channel 1) + 10 (channel 2), and FG item A issuance 2026-11 = 20 with recipe line R1 = 2, when the RM run runs, then R1 usage 2026-11 = 90 | - | service test |
| AC28 | BR24 | Given FG Forecast inactive and flagged FG item C with issuance 2026-11 = 15 and usage 5 as a component, when the RM run runs, then C usage 2026-11 = 20 | - | service test |
| AC29 | BR25 | Given R1 without a parameter row, when a planner sets the safety % of R1 to 10, then one parameter row with R1's `item_id` holds 10; a second save updates the same row | `/forecast/rm` | route test |
| AC30 | BR26 | Given Others RM item O1, when a global RM run runs, then O1 gets no computed row | - | service test |
| AC31 | BR27 | Given a FINALIZED `rm_forecasts` item row of R1 for 2027-01, when the RM run runs for 2027-01, then the row does not change | - | service test |
| AC32 | BR3, BR22 | Given an old `rm_forecasts` row of RM X and an item row of R1 for 2027-01, when the planner opens Master RM in RM_ENGINE mode, then only R1 shows and totals count only R1 | `/forecast/rm` | service test |
| AC33 | BR22 | Given FG Forecast active, when a planner with `forecast:rm:run` posts `/forecast/rm/run`, then the API answers 409 `RM_RUN_FG_FORECAST_ACTIVE` and no job is enqueued | `/forecast/rm` | route test |

QA scope: report needed per PR: S3b-1 black box AC1–AC26 (with AC17b, AC26b), white box BR1–BR21; S3b-2 black box AC27–AC33, white box BR22–BR27.

## Abuse cases

| ID | Case | Guard |
|---|---|---|
| AB1 | A reader forgets the `item_id` filter, and old RM rows inflate a total or a fingerprint | BR3; AC2, AC4, AC5, AC32 |
| AB2 | A client sends an old RM id or a FG item without the flag as `item_id` | Service 404 or 422 for an item that BR1 does not plan; route test per write |
| AB3 | A Work Order is saved twice at the same time for one item and month | Mirror partial unique key on `item_id` (BR13); P2002 mapped |
| AB4 | A signed unit changes through an item write | Existing BR22 of wo-signature (409 while DIAJUKAN or DIRILIS), on items |
| AB5 | An RM run starts twice | Existing run lock and queue job id (`run/queue/run.queue.ts`) |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | This README |
| C2 | Actors, permissions, scope | Clear | Existing keys (BR20) |
| C3 | Scope and non-goals | Clear | User, 2026-12-09 (split, PO gap) |
| C4 | Rules and examples | Clear | BR1–BR27, AC1–AC33 |
| C5 | Data, lifecycle, delete | Clear | BR2 (ADR 0029; params Cascade, history Restrict) |
| C6 | States and transitions | Clear | DRAFT, ADJUSTED, FINALIZED; sign-off stages unchanged (BR14) |
| C7 | UX flow and list mode | Partial | Same screens and list modes; "Di QC" removed; anchor section removed; wording SKU. `ui.md` in design |
| C8 | Edge, failure, abuse | Clear | AB1–AB5, weak points 1–8 |
| C9 | Integrations and background | Clear | RM run queue (S3b-2); no integration endpoint |
| C10 | Non-functional | Clear | Dev volume: 464 RM, 242 Work Orders |
| C11 | Impact on modules and contract | Clear | BR15, BR21; `@erp/shared` `forecast/rm` |
| C12 | Terminology | Clear | Item, SKU, FG item, RM item (`docs/product-context.md`) |
| C13 | Completion signal | Clear | AC1–AC33; release gate with ID1–ID8 |

## Clarifications

### Session 2026-12-09

- Q: RM_ENGINE mode on items? → A: Both modes move ("Dua mode"). Applied: BR22–BR27, weak point 4.
- Q: D8, the need of an FG item with "Rencanakan Pembelian" in FG mode? → A: its own item FG forecast (gross) plus its use as a component. Applied: BR5, AC8.
- Q: Purchase between S3b and S4? → A: accept the gap; Open PO 0, no Kandidat WO or allocation until S4. Applied: BR9, BR15, AC12, AC20.
- Q: Sign-off fingerprint? → A: tuple with `item_id`, no data migration; old active sign-offs read STALE. Applied: BR14, AC18, AC19, Rollout.
- Q: Split? → A: S3b-1 FG mode, S3b-2 RM_ENGINE. Applied: Problem and impact → Delivery; QA scope.
- Q: Which tables get the item key? → A: every table that stays in use; anchor group tables untouched and the feature removed; buffer and settings global. Applied: BR2, BR12, BR16.
- Q: Kertas Tester rows? → A: a KT FG item needs "Rencanakan Pembelian" to show (not every KT). Applied: BR11, AC14, ID2.
- Q: RM_ENGINE usage of a flagged FG item? → A: its own item issuance plus BOM. Applied: BR24, AC28.
- Q: Stock of an item? → A (user text): "di QC itu untuk GOOD gabung jadi 1 column yaitu stock saja … di QC ini tidak akan ditampilkan di rekomendasi" (PO, QC, and RM Warehouse flows can change later). Applied: BR8, ID4, AC10.
- Q: Safety of a flagged FG item in FG mode? → A: its own FG safety line plus the component safety. Applied: BR6, AC9.

### Session 2026-12-09 (design)

- Q: Labels after the move to items? → A: labels stay (Forecast RM, Master RM, group tabs); first column "SKU", "Nama" with an FG or RM chip. Applied: `ui.md`.
- Decision (ARC, no question): legacy RM- and FG-keyed planning helpers stay for Prodev, Discontinue, and Purchase until S4 and S9; the item versions live beside them (S8 pattern). Applied: `flow.md`.
- Decision (ARC, no question): the item permanent delete check counts the planning history tables (409 `ITEM_HAS_FORECAST`). Applied: `data.md`.
- ~~ASSUMPTION A1~~ replaced 2026-12-21 (QC back-merge BR16, user): HOLD in a QC Warehouse counts as stock. Applied: BR8, AC10. The first answer named GOOD only.
- ASSUMPTION A2: the tester prefixes are FG `KT` and RM `KA-` (dev data: 63 FG `KTL-`/`KTP-`/`KTB-`, RM `KA-0.6MM`, `KA-0.4MM`). Applied: BR11.
- ASSUMPTION A3: the contract identifies an item by `item_id` (S8 BR18 pattern). Applied: BR19, AC24.

### Session 2026-12-09 (build)

- Decision (ARC, T13, no question): AC16 expected 404 for the removed anchor path; `GET /:item_id` catches it and answers 422 (UUID validation). A placeholder route only for a 404 is not allowed (flow §6.2 step 3), so AC16 now expects 422 and no anchor data.
- Finding (CODE review fe r1, slice 3 F1): the Review Work Order dialog called the Purchase candidate approve and correction endpoints, which stay on RM until S4. Q: approve and correction of item Work Orders? → A: item endpoints under `/forecast/rm` with the same keys. Applied: BR13, AC17b, `api.md`.
- Finding (T19): Forecast Discontinue reuses `RmNoteCell`, and the note endpoints now take `item_id`, so a Discontinue note edit would fail until S9. Q: Discontinue notes until S9? → A: read-only until S9 (text only, no edit or history). Applied: BR21, AC26b, `staging` gaps.

### Session 2026-12-10 (S3b-2 plan, codebase check)

- Finding: `api.md` and `flow.md` said "FG Forecast active → 409 as today". On `main` (`fc032c5c9^:…/rm-forecast.run.shared.ts:150,204`) the run also ran in FG mode (`BOM_ONLY`, MAE safety); only the web hid Run. Decision (ARC; user confirmed in the S3b-2 start bundle, 2026-12-10: "409, tidak ada job"): on items FG mode needs no run (BR4 computes the need on read), so the run answers 409 with FG Forecast active. Applied: BR22, AC33, `api.md`, `flow.md`.
- Finding: BR25 said S3b-2 edits the z value. On `main` no endpoint writes `raw_material_forecast_params.z_value`; the run reads the row value or `DEFAULT_RM_Z_VALUE`. Decision (ARC): keep it read-only; only safety % gets an editor (`/safety-percentage`). Applied: BR25.
- Finding: the S3b-1 migration `20261209120000_rm_planning_item_key` already re-keyed `raw_material_forecast_params` (`item_id` unique). S3b-2 adds no migration. Weak point 4 is history.

## Ready

Ready: 2026-12-09, user (SA: mikaeladityan.99@gmail.com). Next: SA (`ui.md` requirements, `feature-design` step 6 part A).

SA hand-off (2026-12-09): `ui.md` requirements written (Screen design decisions, Screen flow, Elements, Permission
matrix). Self-review part A: PASS — every answer of the 2026-12-09 sessions is in a BR, AC, or `ui.md`; three
ASSUMPTION rows (A1–A3); each AC is a black-box case; every screen has a Screen flow node and an Elements table; no
empty matrix cell. Open questions for ARC: none. SA executor: claude opus 5.5 (this session). Next: ARC.
