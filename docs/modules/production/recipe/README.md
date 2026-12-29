> History note (S12b, 2026-12-18): this file uses terms of the old FG and RM masters ("Daftar Produk", "Daftar RM", RM barcode, FG code, paired RM). S12 removes those masters. Read each hit of these terms as history. Items replace them (`docs/modules/item/`).

# Production — Resep (BOM) on items

Status: P0b (recipe data for production) Ready, 2026-12-22, on `feature/production-recipe-data`: requirements and `ui.md` only, no design and no code. F2 (S3a-2, the step "Resep" in the item FG Builder) implemented, QA pending ([plan](../../../plans/2026-12-07-item-fg-builder-recipe.md)), on `feature/item-fg-builder-recipe` (2026-12-07). F1 (unit on recipe lines) merged to `staging` (PR #797, 2026-12-07); earlier text: F1 implemented, QA pending ([plan](../../../plans/2026-12-07-item-recipe-line-unit.md)) on `feature/item-recipe-line-unit` (2026-12-07). S3a-1 implemented on the branch, QA pending (2026-11-30); S3a-2 planned; slice S3a of the item master, split in two (see Slices). S3a-1 is on branch `feature/item-recipe`. S3a-2 gets its own branch after S3a-1 merges to `staging`.
Owner modules: backend `apps/api/src/modules/application/production/` (new, the first module of the domain), contract `packages/shared/src/production/` (new), frontend `apps/web/src/features/production/` (new). The FG Builder step lives in the item feature, `apps/web/src/features/item/`.
Base screen: `/production/recipe` (sidebar group "Produksi" → "Resep (BOM)")
Parent: [item module README](../../item/README.md) (BR1–BR27, Target T1–T7). Slice list: [slices-todo.md](../../item/slices-todo.md) → S3a
Design: [ui.md](ui.md) (SA, 2026-11-30)
Pattern: [item issuance README](../../item/issuance/README.md) (slice S1b: new data beside the old data, history by CSV)
Purchase data: [item purchase README](../../item/purchase/README.md) (slice S2: the setting "Rencanakan Pembelian")
Plans: [S3a-1: docs/plans/2026-11-30-production-recipe.md](../../../plans/2026-11-30-production-recipe.md) (implemented on the branch, QA pending). S3a-2 (F2): [docs/plans/2026-12-07-item-fg-builder-recipe.md](../../../plans/2026-12-07-item-fg-builder-recipe.md) (implemented, QA pending)

## Purpose

A recipe (BOM) lists the components that one FG needs, with a quantity per line. Today it exists only for `finish_goods` and `raw_materials` (`fg_recipes`, `fg_recipe_items`) under the menu "Forecast FG". Five readers depend on it.

Slice S3a keeps its name in the item master plan, but it builds a new `production` module. The item recipe belongs to production, not to forecast (user, 2026-11-30). An FG item has lines of component items with a quantity. A component is an RM item, or an FG item that is bought ("Rencanakan Pembelian" on). The slice reuses the rules, the screens, the import, and the export of the current recipe. The current recipe stays unchanged. Its data moves by CSV with the SKU as the key.

## Slices

The user split S3a in two at the Ready stop (2026-11-30, "Pisah S3a-1 dan S3a-2"). One requirement document serves both. A row of S3a-2 carries "S3a-2" in its status column.

| Slice | Branch and PR | Scope | Rows |
|---|---|---|---|
| S3a-1 | `feature/item-recipe`, this PR into `staging` | Module `production`; the recipe and its rules; the screens (list, detail, quick edit sheet, component detail); import, export, and print; the keys and the grant; the menu; the block on turning "Rencanakan Pembelian" off on every item write path (BR30); the choice to delete the recipe when the FG item moves to Trash (BR36) | BR1–BR26, BR28–BR36; AC1–AC44, AC46–AC53, AC56–AC70, AC73, AC74, AC76–AC85; AB1–AB12, AB14–AB16, AB18, AB19 |
| S3a-2 | `feature/item-fg-builder-recipe` (F2, 2026-12-07); needs S3a-1 | The step "Resep" in the item FG Builder, with inline new RM items and the atomic save (BR27). ARC question 1 (atomic save across features) belongs here | BR27; AC45, AC54, AC55, AC71, AC72, AC75; AB13, AB17; F2: BR49–BR55, AC108–AC119, AB24–AB27 |
| F1 | `feature/item-recipe-line-unit`, its own PR into `staging` (2026-12-07) | Foundation F1 of the item slices: a unit on each recipe line, picked from the component's unit conversion; screen, import, export, and print; guards in the conversion edit and the item edit | BR37–BR48; AC86–AC107; AB20–AB23 |
| P0b | `feature/production-recipe-data`, from `staging` (2026-12-22) | Recipe data that production needs: overfill per FG size, alternate components, and RM items without a stock record | BR56–BR77; AC120–AC145; AB28–AB33 |

Order: S3a-1 first. S3a-1 has a complete recipe screen, so PPIC can create and edit recipes without the Builder step. S3a-2 adds the shortcut inside the FG Builder.

## Problem and impact

- **Problem.** Items have no recipe. RM Recommendation (S3b), Forecast FG (S8), Forecast Discontinue, and Prodev must read a recipe by item later. The current recipe has foreign keys to `finish_goods` and `raw_materials`, and items have no link to them (item parent BR18). The only mapping key is the SKU (parent BR3, T6). The BOM also sits under the wrong menu: it is production data, and the ERP has no "Produksi" menu yet.
- **Who has it.** PPIC, who keep the recipes. Planners and Purchase staff, who read them through the forecasts later.
- **Outcome.** PPIC can create, edit, delete, import, export, and print the recipe of an FG item, on a screen that looks like the legacy "Resep (BOM)", under a new menu "Produksi". In S3a-2 the FG Builder also creates the FG item, its recipe, and its new RM items in one save.
- **Success signal.** In staging, a user exports the recipes from the current screen, renames the two key headers (`FG CODE` to `FG SKU`, `RM BARCODE` to `RM SKU`), and imports the file into item recipes. The item recipes then show the same lines, quantities, and flags per SKU. SKUs without a matching item show as row errors, not as wrong links.
- **Non-goals.**
  - Changing `/forecast/recipe` in place to read items (user, 2026-11-30; asked twice, then replaced by the new module). Reasons:
    1. `FGRecipe.fg_id` points to `finish_goods` and `FGRecipeItem.rm_id` points to `raw_materials`. 19 non-test files read these tables: forecast (recipe, discontinue, RM planning, anchor group), prodev, inventory FG, and the seed.
    2. RM Recommendation links to `/forecast/recipe/materials/$rm_slug` with the old RM slug (`apps/web/src/features/forecast/rm/components/recommendation-columns.tsx:178`). Items have no slug.
    3. The anchor group uses the recipe schemas and the BOM projection of the recipe module (`apps/api/src/modules/application/forecast/rm/anchor-group/anchor-group.schema.ts:6`; `anchor-group.service.ts:17`).
    4. Outlet upload shares `recipeKeys` with the recipe screen (`apps/web/src/features/outlet/upload/use.upload.ts:14`).
    5. The BOM calculation on staging would turn into "belum tersedia", because items have no forecast.
  - Any change to the current recipe tables, screens, import, export, or readers (forecast, RM planning, discontinue, prodev, inventory FG). Its menu only gets the label "Resep (BOM) (Lama)" (BR25).
  - Work orders, production orders, and every other production feature. S3a holds the BOM only.
  - Item stock, RM Recommendation on items (S3b), PO and QC on items (S4), Prodev on items (S9).
  - Real values for forecast, safety stock, opening FG stock, and RM stock on the recipe screen. They come when Forecast FG (S8) and stock (S7) move to items. Until then the screen shows "belum tersedia", and it reads no old table and no SKU bridge (BR28, user, 2026-11-30).
  - Versioning, effective dates, scrap or yield, a unit per line (F1 adds it later: BR37), alternate BOM, and phantom BOM. The current recipe has none of them, and the user chose reuse. P0b adds alternate components (BR60); the other parts stay non-goals. The Practice lines below show that other ERP products have them.
  - A copy job or script from the current recipe. The user moves the data by CSV.
  - The two endpoints `GET /export/csv` and `GET /export/print` of the current recipe. No screen calls them (dead code, reported in the recipe-discontinue README).
  - The Prodev OPEN guard of the current recipe. It reads `finish_goods`, and items are not Prodev members (Codebase findings).
  - The column DESCRIPTION in the import, export, and print (BR21). The description stays in the editor and the detail.
- **Note for S3b (not an S3a rule).** A bought FG item needs no recipe line for itself. Its demand goes directly to RM Recommendation. This replaces the 1:1 pair line of the current recipe. D8 of the item `slices-todo.md` (usage of an FG item with the flag) decides the mechanism in S3b (user, 2026-11-30).
- **Affected modules and data.** New: module `production` (recipe). Changed: the permission registry and roles (new keys), the sidebar (new group "Produksi", relabeled old menu), the item FG Builder (a recipe step, S3a-2), item permanent delete, Clean Trash, and retention, and the write paths that turn "Rencanakan Pembelian" off (BR30). Read only: `items`, item suppliers and item categories (component detail), and item issuance (history). No change to `fg_recipes`, `fg_recipe_items`, or their readers.

### F1 — Unit on recipe lines (discovery 2026-12-07)

Foundation part F1 of [slices-todo → Principle and order](../../item/slices-todo.md#principle-and-order-user-2026-12-07). It changes this module in place.

- **Problem.** A line holds a quantity in the component's item unit only (BR7). One KA item feeds several KT products at a different piece size each. One item unit cannot hold this, so the editor writes a hidden decimal, for example `0.003910` KG for one piece of KTL. A reader cannot see what the decimal means, and a factor fix does not reach it.
- **Who has it.** PPIC, who keep the recipes. Later the readers of the BOM: Forecast FG (S8) and RM Recommendation (S3b).
- **Outcome.** A line has a unit. The default is the component's item unit, so a normal line does not change. For a component with a unit conversion, the editor can pick another unit of that conversion, for example `1 PCS KTP` of KA-0.6MM. The screen, the export, and the print also show the value in the item unit, computed from the conversion.
- **Success signal.** An editor saves the line `KA-0.6MM 1 PCS KTP` in the recipe of a KTP item. The detail shows `1 PCS KTP` and `0,001437 KG`. The export holds `UNIT` = `PCS KTP` and imports again to the same line.
- **Non-goals (F1).**
  - The old recipe `fg_recipe_items` and its screens.
  - The readers of the BOM: Forecast FG (S8), RM Recommendation and the Kertas Tester grouping (S3b), Forecast Discontinue and Prodev (S9). No module reads the item recipe yet (BR23).
  - The anchor group and the KT/KA grouping (S3b).
  - The purchase unit and the PO line unit (S4).
  - A correction of the old KT data. Items are entered again by hand (fresh start).
  - A second unit setting on the item or the line. The unit conversion of the item is the one path for unit calculations (user, 2026-12-07).
- **Affected modules and data.** Changed: `production` recipe (lines, save, read, report, import, screen), `master/unit-conversion` (edit guard, BR46), and the item edit paths that clear or change the conversion (BR47). Data: `production_recipe_lines` gets a unit; the existing lines keep their quantity in the item unit (BR48).

### F2 — Step "Resep" in the item FG Builder (S3a-2, discovery 2026-12-07)

Foundation part F2 of [slices-todo → Principle and order](../../item/slices-todo.md#principle-and-order-user-2026-12-07). It is slice S3a-2 of this document (BR27). It changes the item FG Builder in place and reuses the recipe rules of this module.

- **Problem.** An editor creates an FG item in the FG Builder, then opens a second screen ("Resep (BOM)") to enter its recipe. A new RM component must first be created in the RM form. Three screens and three saves make one complete product. A failure between the saves leaves an FG item without its recipe.
- **Who has it.** Master data editors and PPIC, who add new products.
- **Outcome.** The FG Builder has a step "Resep". One save creates or changes the FG item, its recipe, and new RM items together, or saves nothing.
- **Success signal.** AC54: one Builder save creates `NEW-FG-1`, the new RM item `BTL-NEW`, and the recipe. AC45: a Builder edit changes the recipe of `GOR-30`.
- **Non-goals (F2).**
  - The readers of the recipe: S8, S3b, S4, S9.
  - The anchor group and the KT/KA grouping (S3b).
  - The purchase unit (S4).
  - An edit of a unit conversion from the Builder. A new RM item has no conversion (BR51).
  - The other RM fields in the step: supplier rows, minimum stock, conversion, Others. They stay in the RM form (BR27).
  - A recipe delete from the Builder. The recipe screen and the Trash choice (BR36) delete a recipe (BR50).
  - The old FG Builder (`inventory/fg/builder`) and the old recipe.
- **Affected modules and data.** Changed: the item FG Builder (web `features/item/fg/builder/`), the FG item create and edit (`POST /item/fg`, `PUT /item/fg/:id`), and the `@erp/shared` item request. Written in one transaction: `items` (the FG item and new RM items), `item_categories` and `units` (created on the fly as today), `production_recipes`, `production_recipe_lines`. No new table and no migration are expected; ARC confirms at design.

### P0b — Recipe data for production (discovery 2026-12-22)

Slice P0b of the Production roadmap. It changes this module in place. In the business rules, "proposed" is a default that the SA accepted at the Ready stop.

- **Problem.** The item recipe cannot give production a correct list of materials. It has no overfill. It cannot hold two ways to make the same FG. It cannot say that a material has no stock record.
- **Who has it.** Admin Produksi and Gudang Produksi, when P1 calculates materials. PPIC and planners, because RM Recommendation reads the same recipe.
- **Outcome.** One recipe gives the correct need to production and to planning.
- **Success signal.** For the FG items on the DAY 1 sheet of 21 December, the ERP calculates the same oil need as the sheet. For 2 ml vials it calculates one bottle per vial, where the sheet shows three.
- **Non-goals.**
  - The production request, its stock check, and its reservation (P1).
  - The choice of an alternate for one request (P1).
  - Recipe versions and effective dates.
  - Cartons (P6).
  - Scrap and reject percentages. Production records the reject (P3).
- **Affected modules.** `production/recipe`, `item` (RM flag), `forecast/rm-items`, `forecast/discontinue-items`, `prodev/items`.

## Codebase findings

Discovery on `feature/item-recipe` (from `origin/main` a3a895b09), 2026-11-30. The development database `flamboyan` is read only. It is not production. It has no `items` table, so item counts are unknown there.

### Exists

- Exists: `FGRecipe` (`fg_recipes`, key `fg_id`, `description`, `updated_by`) and `FGRecipeItem` (`fg_recipe_items`: `rm_id`, `quantity Decimal(18,6)`, `use_size_calc`). There is no unique key on `(fg_id, rm_id)`. The FK from the recipe to the FG is `onDelete: Cascade`. The FK from a line to the RM is `onDelete: Restrict` (`apps/api/prisma/schema.prisma:694-723`).
- Exists: `Item` has `sku`, `type`, `status` (ACTIVE, NEW_LAUNCHING, DISCONTINUE), `size_id` (required for FG), `is_others`, `plan_purchase`, `version`, and a Trash column. It has no link to FG or RM (`docs/modules/item/data.md`; `schema.prisma:3789-3790`).
- Exists: `plan_purchase` ("Rencanakan Pembelian") is FG only and off by default. Turning it off is refused with 409 `ITEM_HAS_SUPPLIERS` while the FG item keeps supplier rows (item purchase README BR1, BR6, implemented).
- Exists: four paths can turn `plan_purchase` off on an existing FG item. Each one needs the new component check (BR30):
  1. `PUT /api/app/item/fg/:id` → `updateItem` (`apps/api/src/modules/application/item/fg/fg.route.ts:97-107`; `shared/item.shared.ts:301-357`). It locks the item row, then checks the final state at step 4 (`item.shared.ts:323-329`, `assertPlanPurchaseAllowsRows` in `shared/item-supplier.shared.ts:81-88`).
  2. `PATCH /api/app/item/fg/plan-purchase`, the bulk set of S2 for 1 to 500 items (`fg.route.ts:49-59`; `bulkChangeItemPlanPurchase` in `shared/item-plan-purchase.shared.ts:37-60`). It locks the rows in id order and refuses the whole batch with 409 and the SKU list (`:20-32`).
  3. The FG item import, column `PLAN PURCHASE` = `FALSE` (`import/import-purchase.shared.ts:54-59`; write in `import/bulk/bulk.upsert.ts:174,211`). Today it gives a row error when supplier rows exist.
  4. The FG Builder saves through path 1 (edit) and `POST /api/app/item/fg` (create, setting off by default; no existing recipe to protect).
- Exists: item issuance for an FG item exists for a live FG item in any status. Item issuance for an RM item exists only while Others is on (item issuance README BR3). A component RM item has Others off, so it has no issuance of its own.
- Exists: the recipe has no link to Google Sheets, no queue besides the import queue, and no Integration API route. A search of `apps/api/src/queues` and `apps/api/src/config` finds only `QUEUES.RECIPE_IMPORT` (`apps/api/src/config/queue.ts`).
- Exists: the item feature has exactly one soft-delete path, the single Trash. `DELETE /api/app/item/fg/:id` (`apps/api/src/modules/application/item/fg/fg.route.ts:115`, `requirePerm(item:fg:delete)`, `validate("param")` only) calls `trashFGItemHandler` (`fg.controller.ts:62-67`), which calls `trashItem("FG", …)` and `changeTrashState` (`shared/item-trash.shared.ts:35-62`): one conditional `updateMany` on `(id, type, deleted_at IS NULL)` that sets `deleted_at` and `version + 1`. The RM route is the same (`rm.route.ts:102`, `rm.controller.ts:63`). No bulk Trash route exists: `fg.route.ts` holds only `DELETE /trash` (Clean Trash, permanent), `DELETE /:id`, and `DELETE /:id/permanent`. The bulk writers (`/status`, `/others`, `/plan-purchase`) and the import never set `deleted_at` (the import only clears it, `import/bulk/bulk.upsert.ts:212`). The web dialog is the confirmation of the row action "Hapus" (`apps/web/src/features/item/components/item-list-screen.tsx:170-172`), with the toast "Produk GOR-30 dipindah ke Sampah" (`features/item/fg/use.fg.ts:107`).
- Exists: readers of `fg_recipe_items` outside the recipe module. They stay unchanged in S3a: `forecast/discontinue/discontinue.read.shared.ts`, `forecast/discontinue/material/material.service.ts`, `forecast/rm/anchor-group/anchor-group.read.shared.ts`, `forecast/rm/internal/rm-planning.{scope,source}.shared.ts`, `rm-forecast.{db,bom}.shared.ts`, `prodev/{recommendation,work-order,projection}`, `inventory/fg/fg.service.ts`, `inventory/fg/builder/builder.service.ts`, `inventory/shared/pair-rm.shared.ts`, and `prisma/seed.ts:364-388`.
- Exists: the list route always adds `start_month`, `start_year`, and `horizon` to the URL (a redirect in `app/(application)/forecast/recipe/index.tsx` `beforeLoad`, default the current UTC month and 4), so the BOM columns show on every visit of the tab "Sudah Ada Resep". The columns are "Sales", "Forecast", and "Safety Stock". The expanded row shows per line "BOM Qty", "Needs Buy", and "Safety Stock × BOM" (`apps/web/src/features/forecast/recipe/components/recipe-bom-columns.tsx:30-64`; `recipe-material-details.tsx:15-24`). Each cell has a "missing" label, for example "Belum ada Forecast" and "FG tidak memenuhi syarat".
- Exists: the history of one FG is its issuance summed over all channels, with zero for a month without rows (`recipe-bom.shared.ts:102-109,126-130`). The material detail page converts that history per line: `floor(history × quantity × size factor)` (`materials/materials.service.ts:89-107`; `lib/planning/recipe-bom.utils.ts:57-64`).
- Exists: the BOM sums every line of a recipe. It floors each line, then adds the results. Two lines of one component add up (`recipe-bom.utils.ts:57-64`).
- Exists: the infinite list mode (mode 2) is a documented pattern: the API stays offset-based, the screen loads a batch, a button "Muat lagi" loads the next batch, a live count shows the loaded rows, the page number is not in the URL, and `maxPages` caps the rows in memory (`.agents/skills/frontend-route/references/list-modes.md`; the pattern uses 50 rows per batch and 20 pages).

### The production domain (new)

- Not found: no module `production` exists today. `docs/product-context.md:180-183` lists "Sales dan produksi" as a target or unverified domain: no application or shared module verifies it as implemented. A search of `apps/api/src/modules/application`, `apps/web/src/features`, and `packages/shared/src` finds no `production` folder. The sidebar has no group "Produksi" (`apps/web/src/components/layout/sidebar.config.ts`). The old recipe menu "Resep (BOM)" sits in the group "Forecast FG" (`sidebar.config.ts:235-239`).
- Consequence: S3a creates the first module of the domain: backend `apps/api/src/modules/application/production/`, web `apps/web/src/features/production/`, shared `packages/shared/src/production/`. `docs/product-context.md` gets "production" and "recipe" in design.
- Consequence (S3a-2): the FG Builder step "Resep" lives in the item feature (`/item/fg`). It must save the FG item, the recipe, and the new RM items atomically, into tables that `production` owns. The backend forbids a cross-feature service import. The mechanism is a design question for ARC (S3a-2).

### BOM data on items (what a legacy column needs)

| Legacy column or field | Legacy source | On items today |
|---|---|---|
| "Sales", 4 months | FG issuance (`recipe-bom.shared.ts:102-109`) | Item issuance (S1b): available |
| "Forecast" | stored forecasts (`recipe-bom.shared.ts:95-100`) | None. Comes with S8 |
| "Safety Stock" | FG safety stock rows, or average sales × the FG safety percentage (`recipe-bom.shared.ts:111-116,172`) | None. Comes with S8 |
| Opening FG stock inside the net forecast | `loadOpeningFgStock` (`recipe-bom.shared.ts:101`) | None. Comes with S7 |
| "Needs Buy" and "Safety Stock × BOM" per line | forecast and safety × quantity (`recipe-material-details.tsx:15-24`) | None. Comes with S8 |
| Material detail: RM stock and stock gap | `loadOperationalRmStock` (`materials.service.ts:80`) | None. Comes with S7 |
| Material detail: supplier, price, currency, category | preferred supplier row (`materials.service.ts:38-43,130-136`) | Item suppliers (S2) and item category: available |
| Material detail: FG that use the component, and their history | recipes and FG issuance | Item recipe and item issuance: available |

### Inventory of the current recipe (L327)

Each behavior of the current recipe from code, and where it goes in S3a.

| # | Current behavior | Evidence | Goes to |
|---|---|---|---|
| 1 | One recipe per FG: `description` plus ordered lines. A save replaces all lines in one transaction | `recipe.service.ts:159-214` | BR1, BR9 |
| 2 | A save needs at least one line (`Resep minimal punya 1 bahan baku`) | `packages/shared/src/forecast/recipe/recipe.schema.ts:20-21` | BR2 |
| 3 | Line: `rm_slug`, `quantity` (0.000001 up to below 1 trillion, at most 6 decimals), `use_size_calc` (default off) | `recipe.schema.ts:9-16` | BR3 |
| 4 | Description: trimmed, at most 500 characters, optional | `recipe.schema.ts:19` | BR4 |
| 5 | The FG must be live. Detail and list hide `NEW_LAUNCHING`. Save, delete, and import do not check the status | `recipe.service.ts:152,167-172`; `recipe-read.shared.ts:38-39`; `import.service.ts:136` | BR5 |
| 6 | A component is a live RM with Others off. A trashed or Others RM gives 400 `Satu atau lebih bahan baku tidak ditemukan atau tidak valid` | `recipe.service.ts:177-184`; lookup `recipe.service.ts:243-250` | BR6 |
| 7 | Duplicate RM lines stay separate rows. The BOM adds each line. The legacy builder refuses a repeated existing RM in one save | `recipe.service.ts:182`; `recipe-bom.utils.ts:57-64`; builder schema V4 | BR35 (the item builder follows the screen) |
| 8 | The quantity unit is the unit of the RM. A line has no unit of its own | `recipe-read.shared.ts:21-28` | BR7 |
| 9 | `use_size_calc` multiplies the need by the FG size. A missing size gives factor 0 | `apps/api/src/lib/planning/recipe-bom.utils.ts:11-20` | BR8 |
| 10 | The save locks the FG row `FOR UPDATE` and the RM rows `FOR SHARE`. The last save wins; there is no version check | `recipe.service.ts:166-185` | AB4, AB5, BR33 |
| 11 | Delete removes the recipe and its lines. It answers 404 when no recipe exists. It is a hard delete | `recipe.service.ts:219-236` | BR10 |
| 12 | A saved line whose RM is in Trash shows as `valid: false`. The next save refuses it until the user removes the line | `recipe.service.ts:40,57,182-184` | BR11 |
| 13 | An FG in an OPEN Prodev projection refuses recipe save, delete, and import (409 `PRODEV_OPEN_MEMBER`) | `internal/prodev-member.shared.ts:5-27`; `docs/modules/prodev/flow.md:104` | Non-goal |
| 14 | Keys: `forecast:recipe:read` (list, detail, export, report, material detail) and `forecast:recipe:write` (save, delete, lookup, import) | `recipe.route.ts:22-69`; `import.route.ts:10-13`; `permissions.ts:120-121` | BR12 |
| 15 | List: tabs "Sudah Ada Resep" and "Belum Ada Resep"; search over FG code, FG name, RM name, RM barcode; filters category, size, FG status; sort by FG code, FG name, update time; paged with the list window | `recipe-read.shared.ts:35-69`; `recipe.schema.ts:114-125`; `components/index.tsx:42-46` | BR13 (infinite scroll replaces paging) |
| 16 | The row expands to its lines. The columns show the line count and the last update | `components/table/columns.tsx:9-58`; `recipe-read.shared.ts:30-31` | BR14 |
| 17 | Quick edit in a right side sheet: description, line list, add and remove line, flag per line. It also creates the first recipe of an FG in the tab "Belum Ada Resep" | `components/recipe-dialog.tsx:59-160`; `recipe-table.tsx` (row action "Buat resep") | BR32 |
| 18 | Table report (`POST /report/csv`, `/report/print`): column picker, scope all or selected, cap 50,000 emitted rows, read-only transaction, a changed selection answers 409 | `recipe.service.ts:261-293`; `recipe.route.ts:22-23` | BR15 |
| 19 | CSV text that starts with `=`, `+`, `-`, `@` gets the marker `'ERP-TEXT:`. The import removes it | `packages/shared/src/forecast/recipe/import/import.schema.ts:4-12` | BR15, BR18 |
| 20 | Import: preview, then execute in a BullMQ worker. Limits: 10 MiB, 50,000 rows. Required headers `FG CODE`, `DESCRIPTION`, `RM BARCODE`, `QUANTITY`, `USE SIZE CALC`. The parser checks only duplicate and required headers | `import-parse.shared.ts:6-7,44-52`; `import.schema.ts:26-32` | BR16, BR21 |
| 21 | The import groups rows by FG code. Any invalid row skips the whole FG group. The description must be equal in all rows of a group | `import.service.ts:99-130,150-191`; `bulk.upsert.ts:80-104` | BR17 (description rule removed; exception BR29) |
| 22 | Row checks: FG found and live, RM found, live, Others off, quantity digits with at most 6 decimals, flag exactly `TRUE` or `FALSE`, FG code at most 255 characters | `import.service.ts:62-75,87-95,134-148`; `import.schema.ts:41-53` | BR18 |
| 23 | Modes `replace` and `append`. Replace removes the old lines of valid groups and takes the CSV description. Append keeps old lines and the description of a populated recipe | `bulk.upsert.ts:119-142` | BR19 (description part removed) |
| 24 | One execute per preview session. A second execute returns the retained job. A different mode answers 409. A foreign session answers 404 | `import.service.ts:229-327` | BR20 |
| 25 | The worker saves groups in chunks of about 500 rows under an advisory lock and re-checks the FG and the RM under row locks | `bulk.upsert.ts:22-44,49-76,209-219` | BR16 |
| 26 | The activity log has one row for each save, delete, import preview, import execute, print, and CSV report | `recipe.controller.ts:43-70`; `import.controller.ts:10-30` | BR24 |
| 27 | The list calculates a BOM per row: history of 4 months, forecast, and safety stock. It reads forecast, FG safety stock, opening FG stock, and FG issuance | `recipe.service.ts:19-71`; `recipe-bom.shared.ts:61-183` | BR28 (same layout; data per the table above) |
| 28 | The material detail page (`/materials/:rm_slug`) adds RM stock, supplier, and price. Supplier and price need `inventory:rm:read` | `materials/materials.service.ts:23-139`; `apps/api/docs/application/forecast/recipe/README.md:26` | BR28 |
| 29 | The legacy FG Builder creates a recipe, and it can create a new RM inline (name, unit, barcode, category, min stock, z value, suppliers). It refuses a repeated existing RM and a repeated new RM name. The recipe is optional, but a present recipe needs one line | `inventory/fg/builder/builder.service.ts:150-225`; `packages/shared/src/inventory/fg/builder/builder.schema.ts:83-105` | BR27 |
| 30 | A paired RM has a recipe line in its own FG (1:1). The FG delete refuses while another recipe uses a paired RM | `inventory/shared/pair-rm.shared.ts:81-91`; `inventory/fg/fg.service.ts:602-606` | BR29 |
| 31 | Seeds fill `fg_recipes` from a fixture | `prisma/seed.ts:364-388` | Non-goal |
| 32 | No unique key stops a duplicate recipe import; the preview marker and the job id stop it | `import.service.ts:229-247` | BR20 |

### Data (development database `flamboyan`, read only, 2026-11-30)

The orchestrator's query is `/private/tmp/item-recipe/anomali.sql`. This worker ran it again and got the same counts.

- 255 recipes, 1,282 lines, 386 lines with `use_size_calc` on. No empty recipe, no deleted FG or RM in a recipe, no quantity of 0 or less, no `use_size_calc` on an FG without a size, no Others RM in a recipe. No recipe has a description (0 of 255).
- Recipes by FG status: 183 ACTIVE, 63 DISCONTINUE, 9 NEW_LAUNCHING (`15GL-MAG`, `A10M-HOL-EX`, `DU120E-MAG`, `DW110E-HOL-EX`, `DW110E-HOL-EX-T`, `PU120E-MAG`, `PW110E-HOL-EX`, `V2E-HOL-EX`, `V2E-MAG`). The current export hides NEW_LAUNCHING, so 246 recipes (1,228 lines) can leave through the export.
- Pairs: 77 FG hold a line of their own paired RM (the pair line). The RM barcode equals the FG code, so after the move both SKUs are one item.
  - 9 FG hold only the pair line: `BUK-L`, `BUK-M`, `BUK-P`, `BUK-S`, `GB-10`, `GBS-10`, `KEM-CAN`, `KEM-GIF`, `KEM-KAR`.
  - 68 FG hold the pair line and one other line: `KA-0.6MM` in 59 FG (`KTL-*`, `KTP-*`), `KEM-GIF` in 5 FG (`GS15-B`, `GS15-B5`, `GS15-P`, `GS15-W`, `GS15-W5`), and `KA-0.4MM` in 4 FG (`KTB-GOR`, `KTB-HOL`, `KTB-NO1`, `KTB-OTB`).
  - Example: `KTB-GOR` holds `KTB-GOR` 1 (pair line) and `KA-0.4MM` 0.006944 with `use_size_calc` on. After the move `KTB-GOR` is a bought FG item with the line `KA-0.4MM` only.
- Bought FG as a component of another FG: `KEM-GIF` only, in the 5 gift sets. `KEM-GIF` itself holds only its pair line, so it has no recipe after the move.
- SKU collisions: 7 FG whose code equals the barcode of an unpaired RM, and whose own recipe uses that RM: the atomizers `A10M-CHA`, `A10M-GOR`, `A10M-HOL`, `A10M-HOL-EX`, `A10M-NO1`, `A10M-ONL`, `A10M-UNS`. Their file row has `FG CODE` = `RM BARCODE`, like a pair line. `A10M-HOL-EX` is NEW_LAUNCHING, so 6 of the 7 leave through the export. `PB15-HS` (FG and RM share one name and one code, no pair) is no collision, because no recipe line uses that RM.
- Duplicate `(FG, RM)` lines: 4 FG and 8 pairs (`HAM120E-MRF`, `HAM120P-MRF`, `HAME-THE`, `HAMP-THE`). Each pair is one fixed quantity plus one `use_size_calc` quantity, for example `HAME-THE` with `FO-ALK` 10.85 and 0.70 per size. The BOM adds both lines (inventory #7).
- Value shapes (L322): no FG code or RM barcode starts with `=`, `+`, `-`, `@`, or `'`, and none has edge spaces. The longest FG code has 15 characters. The SKU rule (item parent BR4) accepts all of them.
- What cannot be checked: `flamboyan` has no `items` table. The clone `flamboyan_item_qa` has 6 QA items (3 FG, 2 with `plan_purchase` on). It holds no real item data. So the future `plan_purchase` value of the 7 colliding FG is unknown. It depends on what the user enters. BR29 handles both values.

### Not found

- No path creates a recipe for an FG item. The item module has no recipe (L260 check: after S3a, PPIC creates it in the FG Builder step, in the quick edit sheet, or by import).
- No recipe of an item is read by any module (item parent BR18).
- No document for versioning, scrap, or effective dates in the current recipe.

### Practice

Each source below is a search result summary read on 2026-11-30. Pages were not read in full. Facts can change with the product version.

- Practice: ERP products place the BOM in the manufacturing area, not in the planning or forecast area. Odoo keeps "Bills of Materials" in the Manufacturing app (menu "Manufacturing ‣ Products ‣ Bills of Materials"; the page sits under `inventory_and_mrp/manufacturing`). ERPNext documents "Bill of Materials" in its Manufacturing manual. SAP S/4HANA teaches "Managing BOMs" in the course "Exploring Basic Data for Manufacturing and Product Management". Sources: Odoo 18, <https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/basic_setup/bill_configuration.html>; ERPNext, <https://docs.frappe.io/erpnext/user/manual/en/manufacturing/bill-of-materials>; SAP Learning, <https://learning.sap.com/courses/exploring-basic-data-for-manufacturing-and-product-management-in-sap-s-4hana/managing-boms>.
- Practice: a BOM lists the components and the quantity of each. The unit of a line is limited to the unit category of the product. Odoo 18 page above; unit rule in the source, <https://sources.debian.org/src/odoo/18.0.0%2Bdfsg-2/addons/mrp/models/mrp_bom.py>.
- Practice: scrap and yield are separate from the component quantity. Odoo records scrap as a by-product. ERPNext has a process loss percentage per secondary item since version 16. Sources: Odoo 18 page above; ERPNext "Production Scrap Management", <https://docs.frappe.io/erpnext/scrap-management.md>; ERPNext "Secondary items", <https://docs.frappe.io/erpnext/secondary-items.md>.
- Practice: versions and dates. SAP gives a BOM or a BOM item a valid-from date through a change number. The old state ends at 00:00 of that date. ERPNext marks one BOM as default, and a submitted BOM cannot be edited. Sources: SAP Library, "Validity Period", <https://help.sap.com/saphelp_470/helpdata/EN/ea/e9b7094c7211d189520000e829fbbd/content.htm>; ERPNext "Bill of Materials", <https://docs.frappe.io/erpnext/bill-of-materials>. The current ERP recipe has one editable recipe per FG with no date. This is the reuse baseline.
- Practice: circular reference. OpenERP and early Odoo reject a BOM line whose product equals the BOM product (message "BoM line product should not be same as BoM product"). An older bug report describes a recursion limit error when a BOM loops. A forum answer says Odoo 15 allows the own product again. ERPNext handles multi-level BOMs as a tree of sub-assemblies. Sources: Launchpad bug 1015679, <https://bugs.launchpad.net/bugs/1015679>; Launchpad bug 713221, <https://bugs.launchpad.net/bugs/713221>; Odoo forum "using same product in the bom of the the product", <https://www.odoo.com/forum/help-1/using-same-product-in-the-bom-of-the-the-product-201181>; ERPNext "Bill of Materials" above. BR34 rejects every loop (user, 2026-11-30).
- Practice: inactive component. Odoo 18 warns when a product is archived while an active BOM uses it, and the BOM keeps it. Oracle E-Business Suite expects that an inactive item cannot be added to a BOM, but one already in the BOM stays. Sources: Odoo 18 `mrp/models/product.py`, <https://sources.debian.org/data/main/o/odoo/18.0.0%2Bdfsg-2/addons/mrp/models/product.py>; Oracle Support note 2045775.1, <https://support.oracle.com/knowledge/Oracle%20E-Business%20Suite/2045775_1.html> (title and summary only). BR11 follows it: keep the line, flag it, block new use. BR30 is stricter than Odoo: it blocks the change at the source (user, 2026-11-30).
- Practice: one product record that can be bought, made, or both. Source: Odoo 18 "Product type", <https://www.odoo.com/documentation/18.0/fr/applications/inventory_and_mrp/inventory/product_management/configure/type.html> (read 2026-11-26, as the item parent README).
- Practice: keep the BOM of a discontinued item so planning can use up its components. Sources: see `docs/modules/forecast/recipe-discontinue/README.md` (SAP, Oracle PeopleSoft, Infor LN).
- Practice: replace a legacy part beside the new one, then move callers. Source: Martin Fowler, "Strangler Fig Application", <https://martinfowler.com/bliki/StranglerFigApplication.html> (as the item parent README).

### Recommendation

Build the item recipe in the new module `production`, beside the current recipe. Copy the rules and the screens of the inventory above, and follow the SKU mapping of BR22 and BR29. Move no reader. Reason: the pattern of slices 1 and S1b, zero blast radius on five modules, and the BOM is production data.

### F1 findings (2026-12-07)

Discovery on `feature/item-recipe-line-unit` (from `origin/staging` 7d39ea9e4), 2026-12-07.

- Exists: `production_recipe_lines` has `component_item_id`, `quantity Decimal(18,6)`, and `use_size_calc`, no unit (`apps/api/prisma/schema.prisma:4689-4705`).
- Exists: the save writes the lines with `createMany` after a `deleteMany` (`recipe-write.shared.ts` → `replaceRecipe`). The FG item and every component are locked `FOR UPDATE` first (`lockItemsInOrder`).
- Exists: the line response carries `component_unit` (the item unit name) and `quantity` as a number (`packages/shared/src/production/recipe/recipe.schema.ts` → `ResponseProductionRecipeLineSchema`).
- Exists: the CSV and print rows join the component unit as `RM UNIT` (`recipe-report.shared.ts:104-115`). The import reads `QUANTITY` and `USE SIZE CALC` through one row schema (`import/import-classify.shared.ts:76-87`).
- Exists: the recipe screen computes no need today. The BOM cells show "Belum tersedia" (BR28). The web reads `quantity` only in the row expansion (`recipe-item-row.tsx:68`) and the edit sheet.
- Exists: exact fraction arithmetic for unit conversions (`apps/api/src/lib/unit-ratio.ts`; unit-conversion BR5). The conversion service walks the tree to compute each unit in the base unit (`unit-conversion.service.ts:76-112`).
- Exists: a conversion edit replaces all its levels in one transaction (`unit-conversion.service.ts:316-317`). It checks only the base unit against items (BR11). Nothing checks a removed unit against recipe lines.
- Exists: an item with a conversion cannot change its unit (unit-conversion BR14). An item without a conversion can change its unit on the item edit and the item import (`item/import/bulk/bulk.upsert.ts:257`). Today the recipe quantity is then read in the new unit, without a warning.
- Exists: the item create and edit check the conversion against the unit (`item.shared.ts` → `assertConversionMatchesUnit`). The item import does not set a conversion (unit-conversion Q17).
- Data (development database, 2026-12-07, from slices-todo → Three unit roles): old recipes hold `SHR-*` (unit ROLL) at 1 or 2, which means PCS per FG, and `KA-*` (unit KG) at 0.001724–0.006944, which means LEMBAR per piece. Table `items` holds no real data yet (fresh start).
- Practice: SAP converts an alternative unit to the base unit by a fixed factor in the material master. A BOM item quantity relates to the item unit, which can be the base unit or the issue unit (an alternative unit). Sources: SAP Help, "Units of Measure", <https://help.sap.com/saphelp_46c/helpdata/en/ff/515f4349d811d182b80000e829fbfe/content.htm>; SAP community answer, <https://answers.sap.com/questions/7823579/unit-of-issue-or-base-unit-of-measure-to-be-mainta.html> (search result summaries, 2026-12-07; community answer, not official).
- Practice: Odoo converts a quantity between two units only inside one unit category, by a stored factor. Source: Odoo 18 documentation, "Units of measure", <https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/inventory/product_management/configure/uom.html> (search result summary, 2026-12-07). The official page does not describe a unit per BOM line; that part is [Guessing] from forum answers.
- Practice (this repo): the unit conversion of an item is the category of the item's units (unit-conversion README, Codebase findings). A line unit picked from that conversion is the Odoo category rule applied to the BOM line.
- Recommendation: a unit per line, picked from the component's conversion, default the item unit; the value in the item unit computed on read with the exact helper. This is the user's decision 1–2 (Clarifications, Session 2026-12-07).

### F2 findings (2026-12-07)

Discovery on `feature/item-fg-builder-recipe` (from `origin/staging` 452a5f658, with F1), 2026-12-07.

- Exists: the FG Builder steps are Identitas, Detail, Pembelian, Tinjau (`apps/web/src/features/item/fg/builder/builder.utils.ts:9`). The comment there says recipe and other steps "come later".
- Exists: create sends `POST /item/fg`, edit sends `PUT /item/fg/:id` with the loaded `version` (`builder.utils.ts:24-48`; `fg-builder-form.tsx:154-166`).
- Exists: `createItem` and `updateItem` run one `prisma.$transaction` each. The edit locks the supplier rows, then the item row `FOR UPDATE`, then checks the version (`apps/api/src/modules/application/item/shared/item.shared.ts:345-460`).
- Exists: the item save already creates rows that another feature owns inside its own transaction: new suppliers from a supplier row (`item/shared/item-supplier.shared.ts`, `new_supplier`). It writes the rows with Prisma, with no service import. This is the precedent for ARC question 1.
- Exists: a key check that depends on the body: `fg.controller.ts:74` refuses with 403 when a part of the body needs `production:recipe:write` (`hasPerm`). A Builder section that a user may not edit is left out of the body (`canEditItemSuppliers`, `item-supplier-form.ts:207`).
- Exists: the recipe write helpers live in the production feature (`production/recipe/recipe-write.shared.ts`: `lockItemsInOrder`, `lockConversionsInOrder`, `normalizeLineUnits`, `componentRefusals`, `replaceRecipe`, `bumpItemVersion`). The loop check is in `recipe-loop.shared.ts`. The item feature may not import them (no cross-feature service import; A08). `src/lib/recipe-usage.ts` already holds the recipe code that the item feature uses.
- Exists: the save body of the recipe requires 1 to `PRODUCTION_RECIPE_MAX_LINES` lines and is strict (`packages/shared/src/production/recipe/recipe.schema.ts:40-43`).
- Exists: the component lookup `GET /production/recipe/lookup/components` needs `production:recipe:write` (`recipe.route.ts:49-53`). The web edit sheet has the line row, the component picker, the unit select, and the exact preview (`features/production/recipe/components/recipe-sheet-lines.tsx`, `recipe-item-row.tsx`, `recipe-component-picker.tsx`, `recipe-unit.ts`).
- Exists: validation failures answer 422 (`apps/api/src/lib/validator.ts:10`). A taken SKU answers 409 `SKU_TAKEN` with the field `sku` (item api.md). A refused component answers 400 `INVALID_RECIPE_COMPONENT`, a loop 400 `RECIPE_LOOP`, a bad line unit 400 `INVALID_RECIPE_UNIT`, a stale version 409 `STALE_VERSION` (recipe api.md).
- Practice (legacy FG Builder): steps Produk → Resep → Bahan Baku → Forecast → Review; the recipe step shows only when the editor turns the recipe on. The choice "Buat Material Baru" shows only with `inventory:rm:write` (`apps/web/src/features/inventory/fg/builder/components/recipe-item-row.tsx:27-28`; `use.fg-builder.ts:20-27`).
- Practice (SAP Fiori wizard, "Wizard Floorplan"): each step holds one topic; an optional step stays in the sequence and may be left empty; the last step is a read-only summary with an edit link per section. Source: https://experience.sap.com/fiori-design-web/wizard/ (the item Builder already follows it, item ui.md → FG Builder).

### P0b findings (2026-12-22)

Read on `staging` at `3460ef1`.

- Exists: need = demand × quantity × FG size when "Hitung per ukuran" is on (recipe BR8).
- Exists: a line with the flag off is an absolute quantity per FG (BR3). Two lines of one component are allowed (BR35).
- Exists: RM Recommendation reads every recipe line of an ACTIVE FG item (`forecast/rm-items/README.md:161`) and subtracts live stock (`:165`).
- Exists: Forecast Discontinue and Prodev also read the recipe lines (`forecast/discontinue-items/README.md:115`, `prodev/items/README.md:129`).
- Exists: `FinishGoodSize` holds only an integer size (`schema.prisma:468-475`). No permission key for sizes exists.
- Exists: a planner can hide an item from RM Recommendation, for one month at a time (`RMPlanningVisibility`, `schema.prisma:3009-3023`).
- Exists: an alternate BOM is a non-goal of the recipe module (`production/recipe/README.md:49`). P0b reverses that for components.
- Not found: overfill, an alternate component, or a "not stock-tracked" flag.
- Practice: SAP groups alternative items and gives each a priority and a usage probability. A main item at 100 and alternates at 0 keep the alternates out of planning. ([Alternative Items](https://help.sap.com/saphelp_46c/helpdata/en/f4/7d2b9344af11d182b40000e829fbfe/content.htm), [Alternative Items in BOM Explosion](https://help.sap.com/saphelp_46C/helpdata/EN/f4/7d2ba044af11d182b40000e829fbfe/content.htm); search summary)
- Practice: ERPNext lets a Work Order replace a component with an alternative item, one item for one item. ([Item Alternative](https://docs.frappe.io/erpnext/item-alternative); search summary)
- Practice: Odoo has a "Track Inventory" setting on a product. Without it, the product has no stock record. ([Bill of materials](https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/basic_setup/bill_configuration.html); search summary)
- Practice: Indonesian rules on packaged goods limit how far the content can be below the label. The limit for perfume was not found, so no rule here depends on it. ([Permendag 24/2024](https://peraturan.go.id/filespengundangan/permendag-no-24-tahun-2024.pdf); search summary)

#### Workbook findings

Read on 22 December from "DECEMBER 2026": 207 products and 1,350 BOM lines.

- **Overfill** depends only on the size. The 11 exception SKUs in the formulas are in no December recipe, so the two lists that disagree have no effect.
- **Overfill effect:** 825,402 ml of oil with overfill and 818,218 ml without it, for the new output of December. That is 0.9%.
- **Overfill of 10 ml and 2 ml is in doubt:** the DAY sheets of 17–21 December record the oil issued for eight 10 ml orders. Each one is exactly quantity × ratio × 10 ml, without the 0.5 ml. Two 2 ml orders took more than planned: 1,575 ml against 1,120, and 250 against 100. The production team confirms both values (BR57).
- **Marked alternates:** 25 vial recipes have a branded bottle and marked alternates (plain bottle or generic bottle, plus a trans sticker).
- **Atomizers:** A10M-ONL and A10M-CHA list two atomizers. The production team confirmed that they are alternates: the engraved atomizer, or A10M-BL with a trans sticker. A10M-HOL-EX changes from A10M-LP to its engraved atomizer. A10M-UNS uses only A10M-R1955C.
- **Vial stickers:** each plain bottle needs its own sticker. The local bottle GB-2L needs the full text. The import bottle has "Mandalika" on it and needs only the variant name. The sheet has one sticker SKU per variant, and December used it with GB-2L. GB-2 is probably the import bottle; the production team confirms it. The merged list leaves GB-2 out until its sticker has a SKU.
- **Rework:** the TOTAL column of `PRODUCTION OUTPUT` adds rework to new output. December has 37,409 new units and 4,467 reworked units. The counts in this section use new units only.
- **Inactive lines:** `_INACTIVE_BOM` listed old components, mostly of the 110 ml recipes. The December BOM no longer has them, but the ERP recipes still do. They are a different thing from the "TIDAK BERSIFAT PERMANENT" lines.
- **Hampers:** the second pair of liquid lines is absolute. For HAM120E-MRF, 4.65 + 10.85 = 15.5 ml, a 15 ml atomizer with its overfill. HAM120P-MRF has 6.98 ml of oil (45%). The current flag handles this.
- **Alcohol:** 200 of 207 recipes use FO-ALK, about 1,740 litres by the BOM this month. The sheet has no stock, transfer, or use for it.

#### ERP recipes and the December BOM

The ERP export of 22 December has 251 recipes and 1,258 lines. It has the columns of the old recipe screen (`fg code`, `rm barcode`). The release script copies each old recipe to the item recipe (`item/release` BR8), so these differences move with it.

| | Recipes |
|---|---|
| In both | 172 |
| The same in both | 94 |
| Different | 78 |
| Only in the December BOM | 35, of which 4 were produced this month |
| Only in the ERP | 79: testers, boxes, gift sets, and similar items. Planning uses them. Keep them |

Of the 67 recipes in both that were produced this month, 35 differ. They cover 20,383 of 36,163 units.

**Decision (user, 2026-12-22):** load a merged list. It starts from the December BOM. It keeps the ERP value where December use agrees with the ERP. The production team confirms the open lines before the load. Where the team answered, its answer decides.

The production team answered the open lines on 2026-12-22. The merged list has 284 recipes and 1,480 lines: 231 recipes are final, 50 wait for one answer, and 3 are discontinued. Since 2026-12-23, 22 of the final recipes are in doubt again (see "Head sprayer" below). V2E-NO2 and V2P-NO2 never existed, so the list does not have them.

Neither source is correct everywhere:

| Pattern | ERP | December BOM | December use | Merged list | Status |
|---|---|---|---|---|---|
| Obsolete 110 ml lines (23 recipes) | Has PB15-HS, HS-GMFK or HS-SMFK, and 2 TRANS | Removed, except TRANS on PW110E-UNS and PW110P-UNS | 0 of PB15-HS, HS-GMFK, and HS-SMFK, for 7,967 units | December BOM | final, except the head sprayer parts of 22 recipes (see below) |
| Size switch off on vials (11) | Oil for 1 ml, not 2 ml | Correct | - | December BOM | final |
| New recipes (33) | Missing, PP120E-ONL-D included (952 new, 1,838 reworked) | Present | - | December BOM, with the answers below | final, except the lines below |
| Liquid ratio (7) | V2P-MRF adds up to 1.1, V2E-REM has no oil | Adds up to 1 | - | V2P-MRF 0.45. DW110E-SWE and DW110E-FEE 0.35. The others as in the BOM | final |
| Vial bottles | 5 recipes list three parts together | Three bottles together | One bottle per vial | 25 alternate sets: the branded bottle, or GB-2L with its sticker. 18 vials without a branded bottle use GB-2L with its sticker | final |
| 10 ml atomizers (7) | One atomizer | Two on some recipes | One | 3 alternate sets (ONL, CHA, HOL-EX). The engraved atomizer is the main option. For CHA and HOL-EX that is proposed, because it is the next one in use | final |
| Shrink wrap SHR-HB | 1 on 8 recipes where the BOM has 2 | 2 | Near 1 per unit | 1 on every recipe, except hampers | final |
| Shrink wrap on hampers (6) | None | SHR-SEM 1 or 2, and SHR-HB 2 on MRF | About 1 SHR-SEM per unit, and some SHR-HB: 132 for 403 hampers on 15 December | SHR-SEM 1, no SHR-HB (proposed) | open |
| Hampers liquid (4) | 15.5 ml for the 15 ml atomizer | THE has 10 ml. HAM120P-MRF has the oil ratio of the EXT product | - | ERP. TRANS is 3 | final |
| Spray for ONL 120 ml, not doff (4) | Black | Gold | 9 December: 3,148 black and 0 gold for 3,001 units | Gold, as the production team answered | open: December use disagrees |
| Display bottles, testers | Display bottles (DP-) | Display bottles, except DP100E-CHA-T | Display bottles are used | Display bottles | final |
| Display bottles, not testers (38) | Mostly display bottles | Normal bottles on some recipes | 2 December: bottle use points to normal bottles for all 299 units | Display bottles, as the production team answered | open: December use disagrees |
| Box of 15GL-ROM | PB15-GR | PB15-LR | - | December BOM | final |
| DP100P-NO1, DP100E-NO1, DP100P-ONL, PP120P-CHA-D | Missing | On the DP100 recipes, every bottle part is marked temporary | Not produced | December BOM | open: still made or not |

- **Discontinued:** A10M-MOR, A10M-ICO, and PP120P-CHA. DW110E-FEE stops after one last run before February. Their recipes stay in the list, because Forecast Discontinue reads them. Their FG status in the ERP must be DISCONTINUE.

Four more points:

- **Unit of shrink wrap.** The ERP recipes have SHR-HB, SHR-10, and SHR-15 at 1 ROLL per unit, on 68 lines. The sheet counts pieces.
- **Planning today.** While the ERP uses these recipes, it plans PB15-HS, HS-GMFK, and TRANS for 110 ml products. The December BOM does not have PB15-HS and HS-GMFK on these products. It keeps TRANS on 2 of them, PW110E-UNS and PW110P-UNS. Do not change these recipes before the answer on the head sprayer.
- **Head sprayer, open since 2026-12-23.** In December, the sheet moved 12,500 PB15-HS and 13,000 HS-GMFK to Gudang Produksi. The recorded use of both is 0. The merged list removed PB15-HS from 22 recipes of 110 ml, and HS-GMFK from 20 of them. The production team must say what these parts are for. The answer changes recipe data only, not a rule.
- **Materials that ERP lacks.** 31 materials of the merged list are not in the RM export of 22 December. They stand on 102 lines of 73 recipes. The import skips a recipe with an unknown component (BR17, BR18), so these materials come first. 28 of them are among the 76 missing items of the stock adjustment (P8). The other three are the hangtags `HTME-HOL`, `HTMP-GOR`, and `HTMP-HOL`. The go-live plan has the step (`docs/modules/production/go-live/README.md` BR7, on `feature/production-go-live`).

## Weak points of the request

Each point has its evidence. The user decided the approach; these points do not reopen it.

1. **"An FG item has lines of RM items" did not fit 82 lines.** 77 pair lines and 5 `KEM-GIF` lines. Status: answered. A component is an RM item or a bought FG item (BR6); the pair line is skipped (BR29).
2. **The SKU match can link a line to the wrong good.** 7 FG codes equal the barcode of an unpaired RM that their own recipe uses. Status: answered (Q7). An own-item line of an FG with the setting off is a row error. Residual risk: if the user turns the setting on for one of these 7 FG, its atomizer line is skipped with a warning. The warning names the SKU.
3. **A group with one bad row loses the whole recipe.** The import skips the whole FG group on any row error. Status: answered for the pair line only (BR29). Other row errors keep the rule (BR17).
4. **Two recipes drift apart.** Until S3b and S8 move the readers, PPIC can edit the current recipe (the forecast source) and the item recipe. Nothing reads the item recipe. Evidence: the readers list above; item parent BR18. → BR23 (final re-import before the readers move).
5. **"Reuse the calculation" meets missing data.** Status: answered (Q11). The layout is the legacy one; cells without data show "belum tersedia" (BR28).
6. **The Prodev guard does not carry over.** Status: accepted as a non-goal (BR5). Prodev still writes `fg_recipes` for `NEW_LAUNCHING` FG (9 in the dev data).
7. **The old behavior has two inconsistencies.** Status: answered (Q4: hide and reject). The two export endpoints with no caller stay a non-goal.
8. **Two places edit a recipe.** The FG Builder step (S3a-2) and the quick edit sheet can save the same recipe. Status: answered (Q15, BR33). In S3a-1 two quick edit sheets can collide (AC65).
9. **"Same as legacy" meets missing data.** The legacy columns "Forecast", "Safety Stock", "Needs Buy", and the stock on the detail page have no source on items. Status: answered (Q11): "belum tersedia", no bridge to the old tables.
10. **The block on turning the setting off spans four write paths.** The edit, the bulk set, the item import, and the FG Builder all write the setting. Each one needs the check. A race between a recipe save and a bulk set needs the row locks of D14. Status: answered (Q8B, BR30, AB14, AB15).
11. **The in-place change of `/forecast/recipe` costs more than the new module.** Evidence: Non-goals, reasons 1–5. Status: the user chose the new module `production` (2026-11-30).
12. **Three features need data that another feature owns.** The FG Builder step (item, S3a-2) saves into `production` tables. The item delete paths (BR26) and the item write paths (BR30) must see the recipe lines. The recipe screen reads item issuance and item suppliers. The backend forbids a cross-feature service import. Evidence: AGENTS.md → Backend rules ("No cross-feature service import"; `src/lib/` never imports `src/modules/`). Status: not a requirement question; ARC decides the mechanism in design (Answers of ARC, 2).
13. **(F1) The brief writes "`1 PCS KTP` (1/232 KG)". That is not the KG value.** By the conversion "Absorb 0.6MM" (unit-conversion AC4), 1 PCS KTP = 1/232 LEMBAR = 5000 ÷ 150 ÷ 100 ÷ 232 = 0,001437 KG. The old decimal 1/232 is LEMBAR per piece. The F1 examples use the conversion values. Status: no question; the conversion is the one path (user decision 1).
14. **(F1) The tier is Full, not Standard.** F1 has a backend and a frontend track, a changed `@erp/shared` contract that both apps use, and guards in two other modules (BR46, BR47). `docs/ai-development-flow.md` §2 table rates each of these as Full. Effect: a DESIGN review and a PLAN review (two reviews), and the contract lock before the FE track. Status: answered at the Ready stop (user, 2026-12-07): Full.
15. **(F1) A default line follows a change of the item unit.** An item without a conversion can change its unit (F1 findings). The line then reads in the new unit, as today. Status: answered (Q-F1-3): accepted; the alternative needs guards in the item edit, the item import, and the FG Builder.

16. **(F2) An inline new RM item writes RM master data.** BR27 named only `item:fg:write` and `production:recipe:write`. S01 asks for the key of the data written, and the legacy Builder hid "Buat Material Baru" without the RM write key. Status: answered (Q-F2-3): `item:rm:write` too (BR51).
17. **(F2) One atomic save crosses two features.** The item save must write the recipe tables, and the item feature may not import production services. Evidence: AGENTS.md → Backend rules; F2 findings (supplier precedent, `src/lib/recipe-usage.ts`). Status: not a user question; ARC decides at design (Answers of ARC, 1).
18. **(F2) An empty step is ambiguous in edit.** "No recipe in the body" keeps the recipe (AC45, AC74). An emptied step could mean "delete". Status: answered (Q-F2-4): refused; a delete stays on the recipe screen or in Trash (BR50).
19. **(F2) An inline new RM item has no conversion.** Its line can use only its item unit (BR38). Status: answered (Q-F2-5): accepted, four fields stay (BR51).

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| PPIC | See item recipes: list, detail, export, print, "Sales", component detail | `production:recipe:read` | global master data | proposed |
| PPIC | Save and delete a recipe, look up components, import CSV | `production:recipe:write` | global master data | proposed |
| Master data editor | Create or edit an FG item with its recipe in the FG Builder | `item:fg:write` and `production:recipe:write` | global master data | implemented ([plan](../../../plans/2026-12-07-item-fg-builder-recipe.md)) |
| Master data editor | Create a new RM item inline in the Builder step "Resep" (BR51) | `item:fg:write`, `production:recipe:write`, and `item:rm:write` | global master data | implemented ([plan](../../../plans/2026-12-07-item-fg-builder-recipe.md)) |
| Master data editor | Trash and delete items (unchanged keys) | `item:fg:delete`, `item:rm:delete` | global | exists |
| Master data editor with recipe rights | Choose "Hapus juga Resep (BOM)" when an FG item moves to Trash (BR36) | `item:fg:delete` and `production:recipe:write` | global master data | proposed |
| Recipe editor | Change alternate sets and the overfill of a size (P0b) | `production:recipe:write` | global master data | planned |
| Master data editor | Set "Tidak dilacak stok" on an RM item (P0b) | `item:rm:write`; with stock left also `warehouse:item-stock:rm:write` (BR76) | global master data | planned |

`production:recipe:write` needs `production:recipe:read` (as `forecast:recipe:write` does in `permission-dependencies.ts:102`). A system position passes every check. Do not use it to show a 403 or a hidden control. Supplier and price on the component detail follow BR28.

## Scope

In scope (S3a-1, this PR):
- The recipe of an FG item: description and ordered lines (component, quantity, flag).
- The new module `production`, the sidebar group "Produksi", and the recipe screen `/production/recipe` with the layout and columns of the legacy "Resep (BOM)": list in infinite scroll, tabs, search, filters, quick edit sheet, delete, export, print, import CSV, and the material (component) detail page.
- Data move by CSV from the current recipe export, with the SKU as the key.
- The permission keys `production:recipe:*` and their grant from the current keys.
- The relabel of the old menu to "Resep (BOM) (Lama)".
- Recipe checks in item permanent delete, Clean Trash, and retention (BR26), and in every write path that turns the setting off (BR30), the existing FG Builder included.

In scope (S3a-2, a later PR after S3a-1 merges):
- A recipe step in the item FG Builder, with inline creation of a new RM item and the atomic save across the two features (BR27). A Builder save with a recipe step needs `production:recipe:write` as well as `item:fg:write`.

In scope (F1, `feature/item-recipe-line-unit`, its own PR into `staging`):
- A unit on each recipe line, default the item unit (BR37–BR42), with the data-preserving migration (BR48).
- The edit sheet, the row expansion, and the detail with the line unit and the value in the item unit (BR43).
- The `UNIT` and `QUANTITY RM UNIT` columns in the CSV and the print, and the optional `UNIT` column in the import (BR44, BR45).
- The guards in the conversion edit and the item edit paths (BR46, BR47).

In scope (P0b, `feature/production-recipe-data`):
- One overfill per FG size, for production and for purchase planning (BR56–BR59, BR73).
- Alternate sets in a recipe, on the recipe screen, in the FG Builder, and in the import and export (BR60–BR67, BR74).
- The flag "Tidak dilacak stok" on RM items (BR68–BR72, BR75–BR77).

Out of scope (P0b): see Problem and impact → P0b → Non-goals.

Out of scope (F1): see Problem and impact → F1 → Non-goals.

Out of scope (S3a-1 and S3a-2): see Problem and impact → Non-goals.

## Business rules

One rule per row.

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | An FG item has at most one item recipe: a description and an ordered list of lines. An RM item has none. | inventory #1; `schema.prisma:694`; item parent BR1 | DB + service | implemented |
| BR2 | A saved recipe has at least one line. An FG item without lines is "Belum Ada Resep". | inventory #2; `recipe-read.shared.ts:57-59` | contract + service | implemented |
| BR3 | A line has a component, a quantity, and the flag "use size calc". Quantity: 0.000001 or more, below 1,000,000,000,000, at most 6 decimals. The flag defaults to off. | inventory #3 | contract | implemented |
| BR4 | The description is optional, trimmed, and at most 500 characters. The editor and the detail show it. The import, the export, and the print do not carry it (BR21). | inventory #4; user, 2026-11-30 (Q6) | contract | implemented |
| BR5 | A recipe belongs to a live FG item with the status ACTIVE or DISCONTINUE. An FG item in Trash takes no recipe change; the one exception is the recipe delete that the Trash transaction runs itself (BR36). An FG item with the status NEW_LAUNCHING is hidden in the list, the detail, and the export. A save for it answers 404. An import row for it is a row error, until Prodev moves to items (S9). | user, 2026-11-30 (Q4); `recipe-read.shared.ts:38-39`; D11 | service + import | implemented |
| BR6 | A component is a live item with Others off. It is an RM item, or an FG item whose "Rencanakan Pembelian" is on. An FG item with the setting off cannot be a component. A component equal to the recipe's own FG item is refused. | user, 2026-11-30 (Q1, follow-up, "Terima semua" for the Others rule); inventory #6, #30; purchase README BR1 | service + import | implemented |
| BR7 | The quantity of a line is in the unit of its component item. A line has no unit of its own. Replaced by BR37 in F1. | inventory #7, #8 | contract + UI | implemented; replaced by BR37 (F1) |
| BR8 | With the flag on, the need of a line is demand × quantity × the size of the FG item. The size of an FG item is required, so the factor is never missing. Example: demand 100, quantity 0.9, size 30 gives 2,700. P0b adds the overfill to the size (BR58). | inventory #9; item `data.md` CHECK `size_id IS NOT NULL` for FG | contract + DB | implemented |
| BR9 | A save replaces the description and all lines in one atomic write. The save sends the FG item `version` (BR33). The FG item row is locked during the write. The activity log gets CREATE when the recipe had no lines, otherwise UPDATE. | inventory #1, #10, #26 | service | implemented |
| BR10 | Delete removes the recipe and its lines. The FG item stays. A delete of a missing recipe answers 404. | inventory #11; user, 2026-11-30 ("Terima semua": hard delete, as today) | service | implemented |
| BR11 | A saved line whose component is no longer eligible stays visible and is flagged "tidak valid" while the item is in that state. The states are: the component is in Trash, Others is on, or an FG component has the setting off. A save that still holds the line is refused until the user removes it. | user, 2026-11-30 (Q3); inventory #12; Practice (inactive component) | service + UI | implemented |
| BR12 | `production:recipe:read` guards list, detail, export, print, and component detail. `production:recipe:write` guards save, delete, component lookup, and import, and it needs `production:recipe:read`. A migration grants each key to every role that holds `forecast:recipe:<action>` with the same action. | inventory #14; item parent BR15 and issuance BR15 (user, 2026-11-27); user, 2026-11-30 (location change, "Terima semua") | route + data migration | implemented |
| BR13 | The list has two tabs ("Sudah Ada Resep", "Belum Ada Resep"). Both tabs load in infinite scroll: the table shows a batch of 50 rows, the button "Muat lagi" loads the next 50, and a live count "Menampilkan N dari total" shows the loaded rows. The page number is not in the URL, and a reload starts at the first rows. At the cap of loaded rows the screen stops loading and asks the user to narrow the filter. Search matches the FG SKU, the FG name, the component SKU, and the component name. Filters: category, size, status (ACTIVE, DISCONTINUE). Sort: FG SKU, FG name, last update (default: newest first; an FG item without recipe uses its own update time). The API stays offset-based with the ADR 0013 window. An invalid URL value falls back to its default. | user, 2026-11-30 (Q13: "Infinite scroll"); `list-modes.md`; inventory #15; item parent BR27 | API + UI | implemented |
| BR14 | A list row expands to its lines in saved order. The row shows the line count and the last update with its author. | inventory #16 | UI | implemented |
| BR15 | Export CSV and print follow the table report: the report request carries the columns (the screen sends the default columns and shows no picker, as the legacy screen), scope all filtered rows or selected rows, at most 50,000 emitted rows, a read-only snapshot, and a 409 when the selection changed. The default CSV columns are `FG SKU`, `FG NAME`, `FG UNIT`, `RM SKU`, `RM NAME`, `RM UNIT`, `QUANTITY`, `USE SIZE CALC`, so an export file imports again. The column DESCRIPTION is in no export or print. Cells that start with a formula character are protected. "Selected rows" are the loaded rows that the user selected. | inventory #18, #19; item parent BR11, BR25; user, 2026-11-30 (Q6) | report | implemented |
| BR16 | Import runs as preview, then execute in the worker. The file limit is 10 MiB and 50,000 data rows. The worker writes in chunks and re-checks the FG item and the components under row locks. | inventory #20, #25 | import job | implemented |
| BR17 | The import groups rows by FG SKU. One invalid row skips the whole group, except the pair line of BR29. A missing FG SKU, or one longer than 255 characters, is a row error outside any group. | inventory #21 | import preview + job | implemented |
| BR18 | An import row is an error when: the FG SKU is unknown, belongs to an item that BR5 excludes, or is not an FG item; the component SKU is unknown or not eligible (BR6); the quantity is not digits with at most 6 decimals; or the flag is not exactly `TRUE` or `FALSE`. An own-item line is an error, except the pair line of BR29. A recipe loop is an error (BR34). | inventory #22; issuance BR9; user (Q1, Q4, Q7, Q14) | import | implemented |
| BR19 | Import has two modes. Replace removes the old lines of every valid group. Append keeps the old lines and adds the file lines. An import never changes a description. A recipe holds at most 100 lines (S22). A file group over 100 lines is a row error (security F2). An Append group is a row error when its stored lines plus its file lines exceed 100. The worker checks that total under the lock. The preview has no mode, so it does not check the Append total (accepted deviation). | inventory #23; user, 2026-11-30 (Q6) | import job | implemented |
| BR20 | One preview session has one effect. A second execute of the same session returns the same job. A different mode answers 409. Another user's session answers 404. | inventory #24, #32 | import service | implemented |
| BR21 | The key columns of the import file are `FG SKU` and `RM SKU`. The column `RM SKU` means "component in the RM role". It also holds the SKU of a bought FG item. The required headers are `FG SKU`, `RM SKU`, `QUANTITY`, and `USE SIZE CALC`. The old headers `FG CODE` and `RM BARCODE` are not accepted. The columns `DESCRIPTION`, `FG NAME`, `FG UNIT`, `RM NAME`, and `RM UNIT` are accepted and ignored, so an old export and a new export both import. A file without a required header is refused as a whole. | user, 2026-11-30 (Q2, Q6); item issuance BR8 (SKU only); `feature/item-ui-revisions` BR7; `import-parse.shared.ts:44-52` | contract + import | implemented |
| BR22 | The current recipes move by CSV: the user exports from the current screen and imports into item recipes. A line maps by SKU: FG code to the FG item, RM barcode to the component item. A group whose SKU has no eligible item is skipped with a row error that names the SKU. The import creates no item. The FG items and their setting "Rencanakan Pembelian" exist before the recipe import. | user, 2026-11-30 (Q7); issuance BR19 (same pattern) | SOP + import | implemented |
| BR23 | No existing module reads or writes the item recipe in S3a. The current recipe, its screens, and its readers keep their behavior. The current recipe stays the source for the forecasts until S3b and S8. Before the readers move, the user imports the current export again in Replace mode. The old menu "Resep (BOM)" stays until S12 and is relabeled "Resep (BOM) (Lama)". | user, 2026-11-30 (location change); item parent BR18; issuance BR16 and BR19 | tests of those modules + SOP | implemented |
| BR24 | Every save, delete, import preview, import execute, print, and CSV report writes the activity log. | inventory #26; AGENTS.md → Backend rules | controller | implemented |
| BR25 | The sidebar has a new group "Produksi" with the entry "Resep (BOM)" (route `/production/recipe`) for a user with `production:recipe:read`. The old entry in the group "Forecast FG" is relabeled "Resep (BOM) (Lama)". | user, 2026-11-30 (location change: "menu grup baru 'Produksi' → 'Resep (BOM)'"); item parent BR13; issuance BR16 | UI | implemented |
| BR26 | Trash is allowed for an item that has a recipe or is a component. Hapus Permanen, Clean Trash, and retention skip such an item. Clean Trash reports how many items it skipped. A recipe stays with its FG item until the user deletes the recipe, or chooses to delete it when the FG item moves to Trash (BR36). | user, 2026-11-30 (Q3, option 1); issuance BR13; D11 "unreferenced rows" (`rules.md:119`) | service + job + DB FK | implemented |
| BR27 | The item FG Builder has an optional step "Resep" in create and edit. The step picks components by BR6 and can create a new RM item inline. The inline RM item has the fields SKU, Nama, Kategori, and Satuan only. Supplier rows and the other RM fields go through the RM form. The FG item, the recipe, and the new RM items save together in one atomic write. Any validation, permission, or write error saves nothing. The activity log is written after the commit, as for every item write (S02); a failed log write does not undo the save. A repeated new RM name in one save is refused, as in the legacy builder. A repeated component is allowed (BR35). A save with a recipe step needs `production:recipe:write` as well as `item:fg:write`; an inline new RM item also needs `item:rm:write` (BR51). F2 details: BR49–BR55. | user, 2026-11-30 (Q5, Q10, Q12); item parent Clarifications round 4; `builder.service.ts:150-225`; builder schema V5; AGENTS.md → S01 (the key of the data written); split: user, 2026-11-30 (Ready stop) | UI + service | implemented ([plan](../../../plans/2026-12-07-item-fg-builder-recipe.md)) |
| BR28 | The recipe screen has the same layout, columns, and component detail page as the legacy "Resep (BOM)". "Sales" comes from item issuance: the FG item issuance over all channels for the 4 months before the anchor month, with 0 for a month without rows. The cells "Forecast", "Safety Stock", "Needs Buy", "Safety Stock × BOM", and the stock of the detail page show one label "Belum tersedia" per column, and one info strip for the stock card of the detail page, in place of the month cells (user, Q1 of the design session). They read no old table and no SKU bridge. An FG item that is not ACTIVE shows "FG tidak memenuhi syarat" in the calculated cells, as the legacy screen does. The detail page shows the FG items that use the component with their history, and the supplier, price, currency, and category from the preferred item supplier row. "Sales" and the history need `production:recipe:read` only. Supplier and price also need the read key of the component type (`item:rm:read` or `item:fg:read`) and obey the supplier keys of item purchase BR8. | user, 2026-11-30 (Q9, Q11 option 1, "Terima semua" for the access and status rules); table "BOM data on items"; `BOM_ELIGIBLE_FG_STATUSES`; recipe-discontinue BR4; `apps/api/docs/application/forecast/recipe/README.md:26` | API + UI | implemented |
| BR29 | In an import file, an own-item line (`FG SKU` = `RM SKU`) is skipped with a warning only when that FG item has "Rencanakan Pembelian" on. Otherwise it is a row error that names the SKU. The warning names the SKU too. The other lines of that recipe still import. A recipe that has no other line is not created. The import result reports how many recipes it did not create for that reason. This is the only row problem that does not skip the group. | user, 2026-11-30 ("Dilewati + peringatan"; Q7 option 1); Data (77 pair lines, 9 pair-only recipes, 7 collisions) | import preview + job | implemented |
| BR30 | Turning "Rencanakan Pembelian" off on an FG item that is a component of any live recipe is refused with 409 until the lines are removed. The reply names the FG items whose recipes use it. A live recipe is the recipe of an FG item that is not in Trash. The rule holds on all write paths: the item edit, the bulk set (all or nothing, with the SKUs of the blocking items), the item import (row error), and the FG Builder. The check runs under the item row lock. | user, 2026-11-30 (Q8B: "Ditolak 409 selama dipakai"; "Terima semua" for the live-recipe rule); item purchase README BR6, BR10; issuance BR13 | service | implemented |
| BR31 | A bought FG item (setting on) may have a recipe of its own. | user, 2026-11-30 (Q8A: "Boleh"); Data (68 pair FG hold another line) | service | implemented |
| BR32 | The recipe screen has a quick edit sheet, as the legacy `recipe-dialog.tsx`: the description and the lines. It also creates the first recipe of an FG item from the tab "Belum Ada Resep". It saves as BR9. | user, 2026-11-30 (Q10, option 2); inventory #17 | UI | implemented |
| BR33 | Every recipe save, from the quick edit sheet and (in S3a-2) from the FG Builder step, sends the FG item `version`. An edit of the existing Builder steps keeps the recipe and increments the version as today. A stale save answers 409 `STALE_VERSION` and changes nothing. A recipe save increments the FG item `version`. A recipe delete and a recipe import also increment it, without a version check. | user, 2026-11-30 (Q15, option 1); item purchase README BR13; item parent D12, AB6; `item.shared.ts:317-320`; the import and delete part: applied without a question, so a stale sheet cannot overwrite an import | service | implemented |
| BR34 | A recipe has no loop of any length. A save or an import row is refused when the new line closes a chain of recipes back to its own FG item, for example A holds B, B holds C, and C holds A. The message names the chain. In an import, every group that is part of a loop is a row error, and the check reads the stored recipes and the other groups of the file. The own-item line is the loop of length 1 (BR6, BR29). | user, 2026-11-30 (Q14, option 1); Practice (circular reference) | service + import | implemented |
| BR35 | Two lines of the same component in one recipe are allowed, on the screen, in the quick edit sheet, in the import, and (in S3a-2) in the FG Builder. The BOM adds each line, floored per line. | user, 2026-11-30 (Q12, option 1); inventory #7; `recipe-bom.utils.ts:57-64`; Data (8 pairs in 4 FG) | contract + service | implemented |
| BR36 | When the user moves an FG item that has a recipe to Trash, the confirmation asks "Hapus juga Resep (BOM)", with the answer "tidak" as the default. With "ya", the recipe (header and lines) is hard deleted in the same transaction as the Trash, the FG item `version` increments once, and one activity log row names both. With "tidak", the item goes to Trash and keeps its recipe (BR26). The choice needs `production:recipe:write` as well as `item:fg:delete`: a user without it sees no choice, and a request that asks for the recipe delete answers 403. A request that asks for the recipe delete sends the `version` that the user saw, and a stale one answers 409 `STALE_VERSION`. An FG item without a recipe gets no question. The Trash of an RM item does not change. The item feature has one soft-delete path (the single Trash); no bulk Trash exists and S3a-1 adds none. | user, 2026-11-30 ("Gini saja: if FG di soft_delete ada konfirmasi, hapus sekalian recipes (BOM) dulu atau tidak"); AGENTS.md → S01 (the key of the data written); D12 | item service + UI | implemented |
| BR37 | (F1) A line has a quantity and a unit. The unit is the component's item unit or another unit of the component's unit conversion. The default is the item unit, so a normal line does not change. A line with the default unit follows a change of the item unit, as today (BR7). | user, 2026-12-07 (decisions 1–2; Q-F1-3); slices-todo → Three unit roles | contract + service + DB | implemented (F1, [plan](../../../plans/2026-12-07-item-recipe-line-unit.md)) |
| BR38 | (F1) A save or an import row with a unit that is not the component's item unit and not a unit of its conversion is refused. A component without a conversion takes only its item unit. | user, 2026-12-07 (decision 3); unit-conversion BR6, BR8 | service + import | implemented (F1, [plan](../../../plans/2026-12-07-item-recipe-line-unit.md)) |
| BR39 | (F1) The value of a line in the item unit is the quantity times the ratio from the line unit to the item unit along the conversion tree (unit-conversion BR5). The server computes it exactly on each read and stores it nowhere. The screen, the export, and the print round only the shown value, half-up to 6 decimals, without trailing zeros. With the flag on, the need is demand × the exact value in the item unit × the FG size (BR8); only the final result rounds. | user, 2026-12-07 (Q-F1-1); unit-conversion BR5, Q15 | service | implemented (F1, [plan](../../../plans/2026-12-07-item-recipe-line-unit.md)) |
| BR40 | (F1) A change of the conversion factors (unit-conversion BR9) changes the value of a line in the item unit at the next read. The line keeps its quantity and its unit. | user, 2026-12-07 (Q-F1-2); unit-conversion BR9 | service | implemented (F1, [plan](../../../plans/2026-12-07-item-recipe-line-unit.md)) |
| BR41 | (F1) The bounds of BR3 apply to the quantity in the line unit. | BR3; derived | contract | implemented (F1, [plan](../../../plans/2026-12-07-item-recipe-line-unit.md)) |
| BR42 | (F1) Two lines of one component may use different units in one recipe (BR35). | BR35; ASSUMPTION A-F1-1 | contract + service | implemented (F1, [plan](../../../plans/2026-12-07-item-recipe-line-unit.md)) |
| BR43 | (F1) The edit sheet has a unit select on each line. Its options are the item unit (first, the default) and the other units of the component's conversion in tree order. A component without a conversion shows its item unit only. A change of the component resets the unit to the new item unit. When the unit is not the item unit, the line shows its value in the item unit. The row expansion and the detail show the quantity with the line unit, and the value in the item unit when the units differ. | user, 2026-12-07 (decision 1; scope seed "Cek hitung" style); unit-conversion BR16 | UI | implemented (F1, [plan](../../../plans/2026-12-07-item-recipe-line-unit.md)) |
| BR44 | (F1) The CSV and print default columns add `UNIT` (the line unit name) after `QUANTITY`, and `QUANTITY RM UNIT` (the BR39 value in the item unit) after `UNIT`. `RM UNIT` stays the item unit. An export file imports again to the same lines. | user, 2026-12-07 (Q-F1-4); BR15 | report | implemented (F1, [plan](../../../plans/2026-12-07-item-recipe-line-unit.md)) |
| BR45 | (F1) The import accepts an optional column `UNIT`. An absent column or an empty cell means the item unit. A cell matches a unit name, trimmed and case-insensitive. A cell that BR38 refuses, or that matches no unit, is a row error that names the cell; the group is skipped (BR17). The column `QUANTITY RM UNIT` is accepted and ignored. An old file without `UNIT` imports as before. The worker checks the unit again under the locks. | user, 2026-12-07 (scope seed); BR17, BR21; ADR 0024; ASSUMPTION A-F1-4 | import preview + job | implemented (F1, [plan](../../../plans/2026-12-07-item-recipe-line-unit.md)) |
| BR46 | (F1) A conversion edit that removes a unit that a recipe line uses is refused with 409. The message names the recipes (FG SKUs). A line uses a unit when its component selects the conversion and the line unit is not the item unit. Recipes of FG items in Trash count too. | user, 2026-12-07 (scope seed); unit-conversion BR9, BR10; ASSUMPTION A-F1-2 | service (unit-conversion) | implemented (F1, [plan](../../../plans/2026-12-07-item-recipe-line-unit.md)) |
| BR47 | (F1) An item edit that clears its conversion, or changes it to a conversion without a unit that a recipe line of this component uses, is refused with 409. The message names the recipes. The rule holds on the RM form and the FG Builder (the item edit paths). Recipes of FG items in Trash count too. | user, 2026-12-07 (scope seed); unit-conversion BR7, BR14; ASSUMPTION A-F1-2 | service (item) | implemented (F1, [plan](../../../plans/2026-12-07-item-recipe-line-unit.md)) |
| BR48 | (F1) The migration is data-preserving. Every existing line gets the default unit (the item unit) and keeps its quantity. No line is removed or rewritten. | user, 2026-12-07 (scope seed); production DB never reset (Rollout) | migration | implemented (F1, [plan](../../../plans/2026-12-07-item-recipe-line-unit.md)) |
| BR49 | (F2) The Builder steps are Identitas, Detail, Resep, Pembelian, Tinjau. The step "Resep" shows only to a user with `production:recipe:write`. Without the key the Builder has its four steps of today, and a save sends no recipe, so the recipe stays (AC72, AC74). | user, 2026-12-07 (Q-F2-2: after Detail; Q-F2-6: hidden); BR12 (write needs read) | UI + service | implemented ([plan](../../../plans/2026-12-07-item-fg-builder-recipe.md)) |
| BR50 | (F2) Create: a step with no line creates no recipe. Edit: the step loads the stored description and lines with their units; a step that the editor did not change sends no recipe, and the recipe stays (AC45). A changed step replaces the description and all lines (BR9) and needs at least 1 line. The Builder never deletes a recipe; the recipe screen and the Trash choice do (BR36). | user, 2026-12-07 (Q-F2-4); recipe save schema `min(1)` | UI + contract | implemented ([plan](../../../plans/2026-12-07-item-fg-builder-recipe.md)) |
| BR51 | (F2) An inline new RM item has SKU, Nama, Kategori, and Satuan only. It is created ACTIVE, Others off, without a conversion, supplier rows, or minimum stock. Kategori and Satuan are created on the fly as in the RM form. Its SKU is unique among all items (BR2 of the item module) and within the save. A repeated new name in one save is refused. Its line uses its item unit only (BR38). The inline create needs `item:rm:write`; without it the option is hidden and the API answers 403. | user, 2026-11-30 (BR27); user, 2026-12-07 (Q-F2-3, Q-F2-5); legacy `recipe-item-row.tsx:27-28`; S01 | UI + contract + service | implemented ([plan](../../../plans/2026-12-07-item-fg-builder-recipe.md)) |
| BR52 | (F2) A line in the step follows the rules of the recipe screen: components by BR6, repeated components (BR35), units by BR37–BR43 with the exact preview in the item unit, no loop (BR34). A refused line saves nothing: no FG item change, no new RM item, no recipe (AB13). | BR27; F1 (user, 2026-12-07, decision 3) | UI + service | implemented ([plan](../../../plans/2026-12-07-item-fg-builder-recipe.md)) |
| BR53 | (F2) An edit save sends the loaded FG item `version` (BR33). A stale version answers 409 `STALE_VERSION` and saves nothing (AC75). One Builder save increments the version once, also when it changes the item and the recipe together. | BR33; ASSUMPTION A-F2-1 | service | implemented ([plan](../../../plans/2026-12-07-item-fg-builder-recipe.md)) |
| BR54 | (F2) The step Tinjau shows the recipe section: per line the component SKU and name, the quantity with its unit, the value in the item unit (for example "= 0,001437 KG"), "Hitung Ukuran", and a mark "Baru" for an inline new RM item; then the recipe description; with "Ubah" to the step "Resep". | user, 2026-12-07 (Q-F2-7); BR43; item ui.md → FG Builder (summary with "Ubah" per section) | UI | implemented ([plan](../../../plans/2026-12-07-item-fg-builder-recipe.md)) |
| BR55 | (F2) The step "Resep" is locked when the status chosen in Detail is NEW_LAUNCHING (BR5): it shows "Resep bisa diisi setelah status Active atau Discontinue" and no line, and the save sends no recipe. A body with `recipe` and the status NEW_LAUNCHING is refused with 422 and nothing is saved. In edit, a stored recipe stays (the item edit does not change it). F2 does not change the status paths: an FG item whose status becomes NEW_LAUNCHING after its recipe was saved keeps a hidden recipe, as S3a-1 accepted (flow.md → Trash with the recipe; BR5 hides it in the list, the detail, and the export). | user, 2026-12-07 (Q-F2-9); BR5; `recipe-write.shared.ts` → `requireFgRecipeTarget` | UI + contract | implemented ([plan](../../../plans/2026-12-07-item-fg-builder-recipe.md)) |
| BR56 | (P0b) Each FG size has one overfill in ml: 0 or more, at most 2 decimals. The default is 0. | user, 2026-12-22; `DAY 1!E12` | DB CHECK + contract | planned |
| BR57 | (P0b) The first values are 2 ml for size 120, 3 ml for 100, and 0.5 ml for 10 and 15. Sizes 110 and 2 have 0. | `DAY 1!E12` | migration | planned |
| BR58 | (P0b) With "Hitung per ukuran" on, need = demand × quantity × (size + overfill). A line with the flag off does not use the overfill. | user, 2026-12-22; changes BR8 | service | planned |
| BR59 | (P0b) Production and every planning reader use BR58. | user, 2026-12-22 | service | planned |
| BR60 | (P0b) A recipe can have alternate sets. A set has one main option and one or more alternate options. Each option has one or more lines. | user, 2026-12-22 | contract + DB | planned |
| BR61 | (P0b) One FG unit uses exactly one option of each set. | user, 2026-12-22; December usage | service | planned |
| BR62 | (P0b) Every planning reader counts the ordinary lines and the main options only. | user, 2026-12-22; Practice (SAP) | service | planned |
| BR63 | (P0b) The alternate options have an order. The first one is the first choice when the main option is short. | Practice (SAP priority); proposed | DB + UI | planned |
| BR64 | (P0b) A set with fewer than two options, or without a main option, is refused. | proposed | contract + service | planned |
| BR65 | (P0b) The rules for a recipe line also apply to a line in an option: BR6, BR11, BR30, BR34, BR38, BR46, and BR47. | derived | service + import | planned |
| BR66 | (P0b) The lines of all options count toward the limit of 100 lines. | BR19; derived | contract | planned |
| BR67 | (P0b) Export and import keep the sets, the options, and the main option. A file without these columns imports every line as an ordinary line. | BR15, BR21; derived | report + import | planned |
| BR68 | (P0b) An RM item can be set to "Tidak dilacak stok". The default is off. An FG item cannot have it. | user, 2026-12-22 | contract + DB CHECK | planned |
| BR69 | (P0b) Production shows the need of an untracked item. It does not check, reserve, or transfer its stock, and the item never blocks a request. | user, 2026-12-22 | service (P1) | planned |
| BR70 | (P0b) An item can become untracked while it still has stock. The switch posts the rest out, so the stock is 0 in every Warehouse. The ledger keeps the quantity per Warehouse, the user, the time, and the reason "Tidak dilacak stok". | user, 2026-12-22 (PPIC request); the posting is proposed | service + stock ledger | planned |
| BR71 | (P0b) A stock posting for an untracked item is refused. Its stock stays 0. | proposed; one writer posts all item stock (ADR 0023) | stock ledger | planned |
| BR72 | (P0b) Purchase planning leaves out untracked items: RM Recommendation, Forecast Discontinue, and Prodev. The need appears only on the production request (BR69). | user, 2026-12-22 | service | planned |
| BR73 | (P0b) A user with `production:recipe:write` can change the overfill of a size. The change writes the activity log. | user, 2026-12-22; BR24 | route | planned |
| BR74 | (P0b) The step "Resep" of the FG Builder shows and saves the alternate sets by the same rules as the recipe screen. | derived from BR50 and BR52 | UI + service | planned |
| BR75 | (P0b) The switch is refused while a reservation, or an open transfer, PO, or QC document names the item. Until then the item stays tracked, and purchase planning still shows it. | proposed; pattern of `po-qc-items` BR30 | service | planned |
| BR76 | (P0b) A switch with stock left also needs `warehouse:item-stock:rm:write`, the permission to adjust RM stock. | proposed; without it, the RM form would go around that permission | route + service | planned |
| BR77 | (P0b) An item that becomes tracked again starts with a stock of 0. | derived from BR70 and BR71 | service | planned |

## Acceptance criteria

Examples use these items. FG items: `GOR-30` (size 30, ACTIVE), `MYS-50` (DISCONTINUE), `NEW-01` (NEW_LAUNCHING), `KEM-GIF` (gift card, ACTIVE, "Rencanakan Pembelian" on), `KTB-GOR`, `KTB-HOL` (ACTIVE, setting on), `FG-X` (ACTIVE, setting off), `A10M-GOR` (ACTIVE, setting off), `GS15-B` (ACTIVE). RM items: `FO-AAA` (unit ML), `FO-ALK` (unit ML), `BTL-30` (unit PCS), `KA-0.4MM` (unit LBR), `ATM-10` (Others on), `OLD-01` (in Trash). A recipe save sends the current FG item `version` (BR33); the examples omit it unless the version matters.

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR9, BR24 | Given `GOR-30` with no recipe, when a user with `production:recipe:write` saves the lines `FO-AAA` 0.9 (flag on) and `BTL-30` 1, then the recipe has 2 lines in this order, the row shows 2 lines, and one activity row CREATE exists | `/production/recipe` | route test |
| AC2 | BR9, BR24 | Given that recipe, when the user saves only `FO-AAA` 1.2, then the recipe has 1 line, `BTL-30` is gone, and one activity row UPDATE exists | `/production/recipe` | route test |
| AC3 | BR2 | Given `GOR-30`, when a save has no line, then the API answers 422 `VALIDATION_ERROR` with the message "Resep minimal punya 1 bahan baku", and no recipe changes | `/production/recipe` | contract + route test |
| AC4 | BR3 | Given `GOR-30`, when the quantity is 0.000001, then the save succeeds. With 0.0000001, 0, 1,000,000,000,000, or the string "1", the API answers 422 | `/production/recipe` | contract test |
| AC5 | BR3 | Given a line without the flag, when it is saved, then the flag is stored off | `/production/recipe` | route test |
| AC6 | BR4 | Given a description of 500 characters, when it is saved in the editor, then it succeeds and the detail shows it. With 501 characters the API answers 422 | `/production/recipe` | contract + route test |
| AC7 | BR5 | Given `GOR-30` in Trash, when a user saves a recipe for it, then the API answers 404 and no recipe exists | API | route test |
| AC8 | BR6 | Given `GOR-30`, when a save holds `ATM-10` (Others on), `OLD-01` (Trash), or the unknown SKU `ZZ-1`, then the API answers 400 "Satu atau lebih bahan baku tidak ditemukan atau tidak valid" and no line changes | `/production/recipe` | route test |
| AC9 | BR6 | Given `GS15-B` and the bought FG item `KEM-GIF`, when a user saves `KEM-GIF` 1 as a line of `GS15-B`, then the save succeeds. When the user saves `GS15-B` as a line of `GS15-B`, then the save is refused with the 400 of AC8 | `/production/recipe` | route test |
| AC10 | BR7 | Given the line `FO-AAA` 0.9, when the list expands the row, then the line shows the unit "ML" of `FO-AAA` | `/production/recipe` | UI test |
| AC11 | BR8 | Given `GOR-30` (size 30) and the line `FO-AAA` 0.9 with the flag on, when the recipe is read and exported, then the line shows the flag on and the CSV cell `TRUE`. The need for demand 100 is 100 × 0.9 × 30 = 2,700, as a documented rule | `/production/recipe` | route + export test |
| AC12 | BR10 | Given the recipe of `GOR-30`, when a user with `production:recipe:write` deletes it, then the recipe and its lines are gone, `GOR-30` stays and shows in "Belum Ada Resep". A second delete answers 404 | `/production/recipe` | route test |
| AC13 | BR11 | Given `GOR-30` with `FO-AAA` and `BTL-30`, when `FO-AAA` moves to Trash and a user opens the recipe, then the `FO-AAA` line shows "tidak valid". A save that holds it answers 400. After the user removes the line, the save succeeds | `/production/recipe` | route + UI test |
| AC14 | BR12 | Given a user with `production:recipe:read` only, when they save a recipe, then the API answers 403. The list answers 200. Without a token every recipe route answers 401 | API | route test |
| AC15 | BR12 | Given role "PPIC" with `forecast:recipe:read` and no other recipe key, when the slice is deployed, then the role has `production:recipe:read` and no other new key. A role with `forecast:recipe:write` also gets `production:recipe:write` | - | migration test |
| AC16 | BR13 | Given `GOR-30` with a recipe and `MYS-50` without one, when a user opens the two tabs, then `GOR-30` shows in "Sudah Ada Resep" and `MYS-50` in "Belum Ada Resep" | `/production/recipe` | route + UI test |
| AC17 | BR13 | Given `GOR-30` with the line `FO-AAA`, when the list searches `FO-A`, then `GOR-30` shows. A search of `ZZZ` shows no row | `/production/recipe` | route test |
| AC18 | BR13 | Given 120 recipes, when the tab "Sudah Ada Resep" opens, then it shows 50 rows and "Menampilkan 50 dari 120". When the user presses "Muat lagi", then it shows 100 rows. A second press shows 120 rows and the button is gone. The URL holds no page number. The tab "Belum Ada Resep" loads the same way | `/production/recipe` | route + UI test |
| AC19 | BR13 | Given `GOR-30` saved today and `MYS-50` saved last week, when the list opens with the default sort, then `GOR-30` is first | `/production/recipe` | route test |
| AC20 | BR14 | Given a recipe with `FO-AAA` then `BTL-30`, when the user expands the row, then the lines show in this order | `/production/recipe` | UI test |
| AC21 | BR15 | Given 2 recipes with 2 and 3 lines, when a user exports the CSV with the default columns, then the file has 5 data rows and the headers of BR15, without DESCRIPTION. When the same file is previewed, then it shows 2 valid groups and no error | `/production/recipe` | export + import test |
| AC22 | BR15, BR21 | Given the CSV and print requests that the screen sends with the default report columns (no picker, ui.md), then the CSV file and the print output have the columns of BR15 and no DESCRIPTION. Given an old export file with the header `DESCRIPTION` and the headers `FG SKU` and `RM SKU`, when the preview runs, then the column is ignored and the preview has no header error | `/production/recipe/import` | report + import test |
| AC23 | BR15 | Given a print of 2 selected recipes, when one of them is deleted before the request, then the API answers 409 and the user selects again. An export that would emit 50,001 rows answers 400 | `/production/recipe` | route test |
| AC24 | BR16 | Given a valid file of 3 groups, when the user previews and executes it, then the result shows 3 created groups and the recipes exist | `/production/recipe/import` | import test |
| AC25 | BR16 | Given a file of 10 MiB plus 1 byte, when it is uploaded, then the API answers 413. A file with 50,001 data rows answers 413. A file without the header `QUANTITY` answers 400 "Header wajib 'QUANTITY' tidak ditemukan" | `/production/recipe/import` | import test |
| AC26 | BR19, BR21 | Given `GOR-30` with the description "Lama", when a Replace import holds rows of `GOR-30` with different `DESCRIPTION` cells, then the cells are ignored, the group is valid, and the description stays "Lama" | `/production/recipe/import` | import test |
| AC27 | BR17 | Given a group `GOR-30` with one valid row and one row with the quantity `1.5.5`, when the user executes, then `GOR-30` is skipped as a whole and a valid group `MYS-50` is applied | `/production/recipe/import` | import test |
| AC28 | BR18 | Given rows with an unknown FG SKU, an RM item as the FG SKU, `GOR-30` in Trash, an unknown component, a component with Others on, the quantity `1,5`, and the flag `YA`, when the preview runs, then each row has its own error | `/production/recipe/import` | import test |
| AC29 | BR19 | Given `GOR-30` with the lines `FO-AAA` and `BTL-30` and the description "Lama", when a Replace import holds the line `ATM-20` (an RM item), then `GOR-30` has only `ATM-20`, the description stays "Lama", and the result says "replaced". For an FG item without lines, the result says "created" | `/production/recipe/import` | import test |
| AC30 | BR19 | Given the same recipe, when an Append import holds `ATM-20`, then `GOR-30` has `FO-AAA`, `BTL-30`, `ATM-20` in this order, and the description stays | `/production/recipe/import` | import test |
| AC31 | BR20 | Given an executed session, when the same user executes the same session again, then the API returns the same job and no line is added. With another mode the API answers 409. A second user answers 404 | `/production/recipe/import` | import test |
| AC32 | BR21 | Given a file with the old header `FG CODE` or `RM BARCODE`, when the preview runs, then the whole file is refused with a header error that names `FG SKU` or `RM SKU` | `/production/recipe/import` | import test |
| AC33 | BR22 | Given a current export of 3 recipes, the two key headers renamed to `FG SKU` and `RM SKU`, and an item for each SKU, when the user imports it in Replace mode, then each item recipe has the lines, quantities, and flags of the file | `/production/recipe/import` | import test + QA black box |
| AC34 | BR22 | Given one file row with the component SKU `X-99` and no item `X-99`, when the user executes, then that FG group is skipped with a row error that names `X-99`, the other groups apply, and no item is created | `/production/recipe/import` | import test |
| AC35 | BR29, BR31 | Given the bought FG item `KTB-GOR` and a file with the rows (FG SKU, RM SKU, QUANTITY, USE SIZE CALC) `KTB-GOR,KTB-GOR,1,FALSE` and `KTB-GOR,KA-0.4MM,0.006944,TRUE`, when the preview runs, then the first row shows a warning that names `KTB-GOR` and the group stays valid. After execute, `KTB-GOR` has one line, `KA-0.4MM` 0.006944 with the flag on | `/production/recipe/import` | import test |
| AC36 | BR6, BR22 | Given the good `A10M-GOR` that exists as the FG item `A10M-GOR` (setting off) and as the RM item `A10M-GOR-RM`, and a file row of `GOR-30` with the component `A10M-GOR` (the atomizer in the old file), when the preview runs, then the row is an error: an FG item with the setting off cannot be a component | `/production/recipe/import` | import test |
| AC37 | BR23 | Given `GOR-30` with an item recipe, when a user saves the item recipe, then the current recipe of the same FG (table `fg_recipes`) does not change | API | route test |
| AC38 | BR23 | Given the API and web test suites of every existing module, when they run after S3a, then they pass without a change to those modules' code, except the label of the old menu entry and its sidebar test | - | full `bun run --cwd apps/api test` + web suites |
| AC39 | BR24 | Given one successful save, delete, import preview, import execute, print, and CSV report, when each finishes, then the activity log has exactly one row per action | - | route test |
| AC40 | BR25 | Given a user with `production:recipe:read` and `forecast:recipe:read`, when the sidebar renders, then it shows the group "Produksi" with "Resep (BOM)" (`/production/recipe`), and the group "Forecast FG" shows "Resep (BOM) (Lama)" (`/forecast/recipe`). A user without `production:recipe:read` does not see the group "Produksi" | sidebar | UI test |
| AC41 | BR26 | Given `GOR-30` in Trash with a recipe, when a user with `item:fg:delete` deletes it permanently, then the API answers 409 and the item stays in Trash with its recipe | `/item/fg` (tab Sampah) | route test |
| AC42 | BR26 | Given the RM item `FO-AAA` in Trash that is a component, and `OLD-02` in Trash with no use, when Clean Trash runs, then `OLD-02` is gone, `FO-AAA` stays, and the result reports 1 skipped. The retention job does not archive `FO-AAA` | `/item/rm` (tab Sampah) | route + job test |
| AC43 | BR5 | Given `NEW-01` (NEW_LAUNCHING), when a user opens the list or the detail, then `NEW-01` does not show and the detail answers 404. A save for `NEW-01` answers 404. An import row for `NEW-01` is a row error | `/production/recipe` | route + import test |
| AC44 | BR5 | Given `MYS-50` (DISCONTINUE) without a recipe, when a user saves a recipe, then the save succeeds. The status filter "Discontinue" lists it | `/production/recipe` | route + UI test |
| AC45 | BR27 | Given the item FG Builder in edit mode for `GOR-30`, when the editor fills the step "Resep" and saves, then the recipe equals the result of AC1. A save without the step keeps the recipe | `/item/fg` (FG Builder panel) | UI + route test (S3a-2, implemented ([plan](../../../plans/2026-12-07-item-fg-builder-recipe.md))) |
| AC46 | BR6 | Given the FG item `FG-X` with the setting off, when a user saves `FG-X` as a line of `GS15-B`, then the API answers the 400 of AC8 and no line changes | `/production/recipe` | route test |
| AC47 | BR29 | Given a file whose only row for `KEM-GIF` is the pair line `KEM-GIF,KEM-GIF` (setting on), when the user executes, then no recipe is created for `KEM-GIF` and the result reports 1 recipe not created because it had only the pair line | `/production/recipe/import` | import test |
| AC48 | BR29 | Given the FG item `A10M-GOR` with the setting off and a file row `A10M-GOR,A10M-GOR` (the atomizer line of the old file), when the preview runs, then the row is an error that names `A10M-GOR`, and the whole group is skipped. With the setting on, the same row is skipped with a warning | `/production/recipe/import` | import test |
| AC49 | BR28 | Given the anchor month 2026-11 and `GOR-30` (ACTIVE) with issuance 120 (2026-07), 90 (2026-08), 100 (2026-09), 110 (2026-10) over several channels, when a user opens the list with the BOM period, then the column "Sales" shows 120, 90, 100, 110 for those months | `/production/recipe` | route + UI test |
| AC50 | BR28 | Given `GOR-30` with issuance only in 2026-10 (110), when the list opens with the BOM period, then 2026-07, 2026-08, and 2026-09 show 0 and 2026-10 shows 110 | `/production/recipe` | route test |
| AC51 | BR28 | Given the expanded row of `GOR-30` with the line `FO-AAA` 0.9 (flag on), when the BOM period is set, then "BOM Qty" shows 0.9 with "× ukuran FG", and "Needs Buy" and "Safety Stock × BOM" show "belum tersedia" | `/production/recipe` | UI test |
| AC52 | BR28 | Given old forecast rows for the FG `GOR-30` in the current tables, when the item list opens with the BOM period, then "Forecast" and "Safety Stock" each show one pill "Belum tersedia" in place of the month pills. The item list does not read the old tables | `/production/recipe` | route + UI test |
| AC53 | BR28 | Given `MYS-50` (DISCONTINUE) with a recipe, when the list opens with the BOM period, then its calculated cells show "FG tidak memenuhi syarat", as the current screen does | `/production/recipe` | route test |
| AC54 | BR27 | Given the FG Builder create of the new FG `NEW-FG-1`, and in the step "Resep" a new RM item (SKU `BTL-NEW`, Nama "BOTOL BARU", Kategori "Botol", Satuan PCS) with quantity 1, when the editor saves, then the FG item, the RM item `BTL-NEW`, and the recipe exist together | `/item/fg` (FG Builder panel) | route + UI test (S3a-2, implemented ([plan](../../../plans/2026-12-07-item-fg-builder-recipe.md))) |
| AC55 | BR27 | Given the same save but the new RM SKU is `FO-AAA`, which exists, when the editor saves, then the save is refused with a field error on the RM SKU, and no FG item, no RM item, and no recipe exists | `/item/fg` (FG Builder panel) | route test (S3a-2, implemented ([plan](../../../plans/2026-12-07-item-fg-builder-recipe.md))) |
| AC56 | BR30 | Given the bought FG item `KEM-GIF` that is a line of the live recipes of `GS15-B` and four other gift sets, when an editor edits `KEM-GIF` with the setting off, then the API answers 409, the item keeps the setting on, and the reply names the 5 gift sets | `/item/fg` | route test |
| AC57 | BR31 | Given the bought FG item `KTB-GOR` (setting on), when a user saves a recipe with `KA-0.4MM` 0.006944 and the flag on, then the save succeeds | `/production/recipe` | route test |
| AC58 | BR30 | Given `KEM-GIF` (component), `KTB-GOR`, and `FG-Y` (both setting on, not components), when an editor runs the bulk set "Rencanakan Pembelian" off on the 3, then the API answers 409, all 3 keep the setting on, and the reply lists `KEM-GIF` | `/item/fg` | route test |
| AC59 | BR30 | Given a file of the FG item import with the row `KEM-GIF` and `PLAN PURCHASE` = `FALSE`, when the preview runs, then the row is an error and `KEM-GIF` keeps the setting | `/item/fg/import` | import test |
| AC60 | BR30 | Given the 5 gift sets, when an editor removes the `KEM-GIF` line from each recipe, then the edit of `KEM-GIF` with the setting off succeeds | `/item/fg` | route test |
| AC61 | BR30, BR11 | Given `KEM-GIF` used only by the recipe of `GS15-B`, and `GS15-B` in Trash, when an editor turns the setting off, then the edit succeeds. After the restore of `GS15-B`, the `KEM-GIF` line shows "tidak valid" | `/item/fg` | route test |
| AC62 | BR28 | Given the component detail of `FO-AAA` with a preferred supplier row (PT Kaca Jaya, price 2500.5, IDR), when a user with `production:recipe:read`, `item:rm:read`, and `supplier:read` opens it, then it shows the FG items that use `FO-AAA`, their history from item issuance, and the supplier, price, and currency. The card "Status persediaan" shows one info strip "Stok, kebutuhan, dan stock gap belum tersedia." | `/production/recipe/materials/$item_id` | route + UI test |
| AC63 | BR35 | Given `GOR-30` (size 30) and the lines `FO-ALK` 10.85 (flag off) and `FO-ALK` 0.70 (flag on), when a user saves them, then the save succeeds with both lines. For demand 100 the BOM need is 1,085 + 2,100 = 3,185 (100 × 10.85 = 1,085; 100 × 0.70 × 30 = 2,100) | `/production/recipe` | route test |
| AC64 | BR34 | Given the bought FG items `KEM-GIF` and `KTB-GOR` where the recipe of `KEM-GIF` holds `KTB-GOR`, when a user saves `KEM-GIF` as a line of `KTB-GOR`, then the API answers 400 with the message "Resep berputar: KTB-GOR → KEM-GIF → KTB-GOR", and nothing changes | `/production/recipe` | route test |
| AC65 | BR33 | Given `GOR-30` at version 3 and its recipe open in the quick edit sheet of two users, when the first sheet saves with version 3, then the item has version 4. When the second sheet then saves with version 3, then the API answers 409 `STALE_VERSION` and the recipe stays as the first sheet saved it. Given a save whose answer is lost (a network error after the server committed it), when the user presses "Kirim Ulang", then the API answers 409 `STALE_VERSION`, the sheet keeps the uncertain notice "Status penyimpanan belum pasti. Resep sudah berubah sejak Anda membukanya, mungkin oleh simpanan ini." and never shows a success message, and "Muat Ulang" loads the saved recipe | `/production/recipe` | route + UI test |
| AC66 | BR34 | Given the bought FG items `KEM-GIF`, `KTB-GOR`, and `KTB-HOL` where `KEM-GIF` holds `KTB-GOR` and `KTB-GOR` holds `KTB-HOL`, when a user saves `KEM-GIF` as a line of `KTB-HOL`, then the API answers 400 with the message "Resep berputar: KTB-HOL → KEM-GIF → KTB-GOR → KTB-HOL" | `/production/recipe` | route test |
| AC67 | BR34 | Given a file with the group `KEM-GIF` (line `KTB-GOR`), the group `KTB-GOR` (line `KEM-GIF`), and a valid group `MYS-50`, when the preview runs, then the rows of the first two groups are errors that name the chain, and `MYS-50` stays valid | `/production/recipe/import` | import test |
| AC68 | BR33 | Given `GOR-30` at version 3 open in the quick edit sheet, when an import in Replace mode changes its recipe, then the item has version 4. When the sheet saves with version 3, then the API answers 409 `STALE_VERSION` | `/production/recipe` | route + import test |
| AC69 | BR28, BR12 | Given a user with `production:recipe:read` only, when the user opens the component detail of `FO-AAA`, then the history shows, the stock shows "belum tersedia", and no supplier row shows. With `item:rm:read` and `supplier:read` added, the supplier row shows | `/production/recipe/materials/$item_id` | route test |
| AC70 | BR6 | Given the bought FG item `KEM-GIF` with Others on, when a user saves it as a line of `GS15-B`, then the API answers the 400 of AC8 | `/production/recipe` | route test |
| AC71 | BR35, BR27 | Given the FG Builder with the step "Resep" that holds `FO-ALK` 10.85 (flag off) and `FO-ALK` 0.70 (flag on), when the editor saves, then the save succeeds with both lines | `/item/fg` (FG Builder panel) | route + UI test (S3a-2, implemented ([plan](../../../plans/2026-12-07-item-fg-builder-recipe.md))) |
| AC72 | BR27, BR12 | Given a user with `item:fg:write` and without `production:recipe:write`, when a Builder save holds a recipe step, then the API answers 403 and nothing is saved. A save without the step succeeds | `/item/fg` (FG Builder panel) | route test (S3a-2, implemented ([plan](../../../plans/2026-12-07-item-fg-builder-recipe.md))) |
| AC73 | BR32 | Given `MYS-50` in "Belum Ada Resep", when the user presses "Buat resep" on its row and saves `FO-AAA` 1 in the quick edit sheet, then the recipe exists and `MYS-50` moves to "Sudah Ada Resep" | `/production/recipe` | UI + route test |
| AC74 | BR33, BR30 | Given `GOR-30` with a recipe, when an editor saves the existing steps of the item FG Builder (for example a new name) with the current version, then the recipe and its lines do not change, and the item has the next version | `/item/fg` (FG Builder panel) | route test |
| AC75 | BR33 | Given `GOR-30` at version 3 with its recipe open in the FG Builder step "Resep" and in the quick edit sheet, when the sheet saves with version 3, then the item has version 4. When the Builder then saves with version 3, then the API answers 409 `STALE_VERSION` and the recipe stays as the sheet saved it | `/item/fg`, `/production/recipe` | route test (S3a-2, implemented ([plan](../../../plans/2026-12-07-item-fg-builder-recipe.md))) |
| AC76 | BR36 | Given `GOR-30` with a recipe of 2 lines at version 3, when an editor with `item:fg:delete` and `production:recipe:write` moves it to Trash with the recipe delete and the version 3, then `GOR-30` is in Trash, its recipe and both lines are gone, its version is 4 (one increment), and the activity log has one row that names the item and the deleted recipe | `/item/fg` | route test |
| AC77 | BR36, BR26 | Given the same item, when the editor moves it to Trash without the recipe delete (the answer "tidak"), then `GOR-30` is in Trash, its recipe keeps 2 lines, and its version is 4. A permanent delete of it then answers 409 `ITEM_HAS_RECIPE` (AC41) | `/item/fg` | route test |
| AC78 | BR36 | Given the FG item `FG-X` without a recipe, when an editor opens "Hapus" for it, then the dialog has no question about a recipe. A request that asks for the recipe delete for `FG-X` still moves it to Trash, deletes nothing, and the activity log does not mention a recipe | `/item/fg` | UI + route test |
| AC79 | BR36 | Given a user with `item:fg:delete` and `production:recipe:read` but without `production:recipe:write`, when they open "Hapus" for `GOR-30`, then the dialog shows the note that the recipe stays and no choice. A request with the recipe delete answers 403, `GOR-30` stays live, and its recipe is unchanged | `/item/fg` | UI + route test |
| AC80 | BR36 | Given a user with `item:fg:delete` and without `production:recipe:read`, when the list loads, then `recipe_line_count` is null for `GOR-30`, and the dialog has no note and no choice. With `production:recipe:read` the same list shows 2 | `/item/fg` | route + UI test |
| AC81 | BR36, BR33 | Given `GOR-30` at version 3, when another user saves its recipe (version 4) and then the first editor moves `GOR-30` to Trash with the recipe delete and the version 3, then the API answers 409 `STALE_VERSION`, `GOR-30` stays live, and its recipe stays as the second user saved it | `/item/fg` | route test |
| AC82 | BR36 | Given a request that asks for the recipe delete and sends no `version`, when it runs, then the API answers 422 `VALIDATION_ERROR` and nothing changes. A request without the recipe delete needs no `version`, as before | `/item/fg` | contract + route test |
| AC83 | BR36 | Given `GOR-30` already in Trash, when a request asks to move it to Trash with the recipe delete, then the API answers 409 and its recipe is unchanged | `/item/fg` | route test |
| AC84 | BR36 | Given `GOR-30` with a recipe, when the editor ticks "Hapus juga Resep (BOM)" in the dialog and presses "Hapus", then the request carries the recipe delete and the `version` of the row. When the editor leaves the box unticked, the request carries neither. The box starts unticked | `/item/fg` | UI test |
| AC85 | BR36 | Given an RM item that is a component of `GOR-30`, when an editor moves it to Trash, then the dialog has no recipe question and the RM item goes to Trash as before (BR26); its line shows "tidak valid" (BR11) | `/item/rm` | route + UI test |
| AC86 | BR37, BR39, BR43 | F1 fixtures: conversion "Absorb 0.6MM" (base KG): `5000 KG = 150 PACK`, `1 PACK = 100 LEMBAR`, `1 LEMBAR = 232 PCS KTP`, `1 LEMBAR = 256 PCS KTL`, `1 LEMBAR = 580 PCS KTP-PEL` (unit-conversion AC1). RM item `KA-0.6MM` (unit KG) selects it. FG item `KTP-GOR` (ACTIVE). Given these, when a user saves the line `KA-0.6MM` 1 with the unit PCS KTP, then the detail shows `1 PCS KTP` and `0,001437 KG` (5000 ÷ 150 ÷ 100 ÷ 232) | `/production/recipe` | route + UI test |
| AC87 | BR37, BR39 | Given `KA-0.6MM` and the FG items `KTL-GOR` and `KTPPEL-GOR`, when a user saves `KA-0.6MM` 1 PCS KTL in `KTL-GOR` and `KA-0.6MM` 1 PCS KTP-PEL in `KTPPEL-GOR`, then the details show `0,001302 KG` (5000 ÷ 150 ÷ 100 ÷ 256) and `0,000575 KG` (5000 ÷ 150 ÷ 100 ÷ 580) | `/production/recipe` | service test |
| AC88 | BR37, BR39 | Fixture (test values, not real data): conversion "Absorb 0.4MM" (base KG): `5000 KG = 200 PACK`, `1 PACK = 100 LEMBAR`, `1 LEMBAR = 144 PCS KTB`; RM item `KA-0.4MM` (unit KG) selects it. Given `KTB-GOR`, when a user saves `KA-0.4MM` 1 PCS KTB, then the detail shows `0,001736 KG` (5000 ÷ 200 ÷ 100 ÷ 144) | `/production/recipe` | service test |
| AC89 | BR39 | Given `KTP-GOR`, when a user saves `KA-0.6MM` 1000 PCS KTP, then the detail shows `1,436782 KG` (exact 1,4367816…), not 1000 × 0,001437 = `1,437` | `/production/recipe` | service test |
| AC90 | BR38 | Given `KTP-GOR`, when a save holds `KA-0.6MM` 1 with the unit ML (not in the conversion) or with the unit PCS KTB (a unit of "Absorb 0.4MM" only), then the save is refused, the error names the line, and no line changes | `/production/recipe` | route test |
| AC91 | BR38, BR37 | Given the RM item `BTL-30` (unit PCS, no conversion), when a user saves `BTL-30` 1 with the unit PCS or without a unit, then the save succeeds and the line shows `1 PCS`. With the unit ROLL the save is refused | `/production/recipe` | route test |
| AC92 | BR37, BR39 | Fixture: RM item `SHR-A` (unit ROLL) selects the conversion "Shrink A" (`1 ROLL = 500 PCS`). RM item `SHR-B` (unit PCS, no conversion). Given `GOR-30`, when a user saves `SHR-A` 2 PCS and `SHR-B` 2 (default), then the detail shows `2 PCS` with `0,004 ROLL` for `SHR-A`, and `2 PCS` without a second value for `SHR-B` | `/production/recipe` | route + UI test |
| AC93 | BR39 | Given `GOR-30` (size 30) and the line `SHR-A` 2 PCS with the flag on, then the need for demand 100 is 100 × 0,004 × 30 = `12` ROLL, as a documented rule and a unit test of the computation helper | – | helper test |
| AC94 | BR37 | Given `BTL-30` (unit PCS, no conversion) and the line `BTL-30` 1 with the default unit in `GOR-30`, when an editor changes the unit of `BTL-30` to BOX, then the line shows `1 BOX`, as today | `/production/recipe` | route test |
| AC95 | BR40 | Given the line `KA-0.6MM` 1 PCS KTP in `KTP-GOR`, when an editor changes `5000 KG = 150 PACK` to `5000 KG = 140 PACK`, then the next read shows `1 PCS KTP` and `0,001539 KG` (5000 ÷ 140 ÷ 100 ÷ 232) | `/production/recipe` | service test |
| AC96 | BR41 | Given `KTP-GOR`, when a user saves `KA-0.6MM` 0.000001 PCS KTP, then the save succeeds. With 0.0000001 PCS KTP the API answers 422 | `/production/recipe` | contract test |
| AC97 | BR42 | Given `KTP-GOR`, when a user saves `KA-0.6MM` 1 PCS KTP and `KA-0.6MM` 0.002 (default KG), then the recipe has both lines in this order, with `0,001437 KG` and `0,002 KG` | `/production/recipe` | route test |
| AC98 | BR43 | Given the edit sheet of `KTP-GOR`, when the user picks `KA-0.6MM`, then the unit select shows KG (selected), PACK, LEMBAR, PCS KTP, PCS KTL, PCS KTP-PEL. When the user picks PCS KTP and types 1, then the line shows `= 0,001437 KG`. When the user then changes the component to `BTL-30`, then the line shows the unit PCS as text (no select, ui.md F1 delta) and PCS is the line unit | `/production/recipe` | UI test |
| AC99 | BR44 | Given `KTP-GOR` with the line `KA-0.6MM` 1 PCS KTP, when a user exports the CSV, then the row holds `RM UNIT` = `KG`, `QUANTITY` = `1`, `UNIT` = `PCS KTP`, `QUANTITY RM UNIT` = `0.001437`. When the file is imported in Replace mode, then the recipe holds the same line | `/production/recipe` | export + import test |
| AC100 | BR45 | Given a file without the column `UNIT` (an S3a-1 export), when the user imports it, then every line uses the item unit and the quantities of the file. Given a file with `UNIT` = `pcs ktp` for `KA-0.6MM`, then the line uses PCS KTP. Given an empty `UNIT` cell, then the line uses the item unit | `/production/recipe/import` | import test |
| AC101 | BR45, BR38 | Given a file row `KTP-GOR`, `KA-0.6MM`, `UNIT` = `PCS KTB`, and another row `GOR-30`, `BTL-30`, `UNIT` = `LUSIN` (no such unit), when the preview runs, then each row has a row error that names its cell, and the groups `KTP-GOR` and `GOR-30` are skipped | `/production/recipe/import` | import test |
| AC102 | BR45 | Given a preview with the row `KA-0.6MM` 1 PCS KTP, when an editor clears the conversion of `KA-0.6MM` before the execute (no line uses it yet), then the worker marks the row as an error and skips the group | `/production/recipe/import` | worker test |
| AC103 | BR46 | Given the line `KA-0.6MM` 1 PCS KTP in `KTP-GOR`, when an editor saves "Absorb 0.6MM" without the level PCS KTP, then the API answers 409, the message names `KTP-GOR`, and the conversion is unchanged. When the editor removes only PCS KTL (no line uses it), then the save succeeds | conversion form | route test |
| AC104 | BR46 | Given the same line and `KTP-GOR` in Trash with its recipe kept, when the editor removes PCS KTP, then the API answers 409 | conversion form | route test |
| AC105 | BR47 | Given the line `KA-0.6MM` 1 PCS KTP, when an editor clears the conversion of `KA-0.6MM` on the RM form, then the API answers 409, the message names `KTP-GOR`, and the item is unchanged. When every line of `KA-0.6MM` uses the default unit KG, then the clear succeeds | RM form | route test |
| AC106 | BR47 | Given the same line and a second conversion "Absorb 0.6MM B" (base KG) that also has PCS KTP, when the editor changes the conversion of `KA-0.6MM` to it, then the save succeeds and the line reads its value from the new conversion. A conversion without PCS KTP answers 409 | RM form | route test |
| AC107 | BR48 | Given 3 recipes with 5 lines before the migration, when the migration runs, then 5 lines exist, each with the default unit and the same quantity, and the detail of each recipe equals the detail before | – | migration test |
| AC108 | BR49 | Given a user with `item:fg:write` and `production:recipe:write`, when the user opens the FG Builder, then the stepper shows Identitas, Detail, Resep, Pembelian, Tinjau. Given a user with `item:fg:write` only, then the stepper shows Identitas, Detail, Pembelian, Tinjau | `/item/fg` (FG Builder panel) | UI test (F2) |
| AC109 | BR50 | Given the Builder create of `NEW-FG-2` and the step "Resep" left without a line, when the editor saves, then `NEW-FG-2` exists and has no recipe | `/item/fg` (FG Builder panel) | route + UI test (F2) |
| AC110 | BR50 | Given the Builder edit of `GOR-30` with 2 recipe lines, when the editor removes both lines, then the step shows "Resep minimal punya 1 bahan baku" and blocks Tinjau. When a client sends a recipe with `items: []`, then the API answers 422 and the recipe keeps its 2 lines | `/item/fg` (FG Builder panel) | route + UI test (F2) |
| AC111 | BR51 | Given a user with `item:fg:write` and `production:recipe:write` without `item:rm:write`, when the user adds a line, then the option to create a new RM item is not shown. When a client sends a new RM item, then the API answers 403 and nothing is saved | `/item/fg` (FG Builder panel) | route + UI test (F2) |
| AC112 | BR51 | Given the Builder create of `NEW-FG-3` with two new RM items that both have the SKU `BTL-NEW`, or both the name "BOTOL BARU", when the editor saves, then the save is refused with a field error on the second new item, and no FG item, RM item, or recipe exists | `/item/fg` (FG Builder panel) | route test (F2) |
| AC113 | BR51 | Given the new RM item `BTL-NEW` (Satuan PCS) in the step, when the editor opens its unit select, then only PCS shows. When a client sends a `unit_id` for its line, then the strict line schema refuses it with 422 `VALIDATION_ERROR` and nothing is saved | `/item/fg` (FG Builder panel) | route + UI test (F2) |
| AC114 | BR52, BR37 | Given the Builder create of the KTP item `KTP-NEW` and the component `KA-0.6MM` (unit KG, conversion "Absorb 0.6MM"), when the editor picks the unit PCS KTP and quantity 1, then the line shows "= 0,001437 KG". After the save, the line holds `1 PCS KTP` | `/item/fg` (FG Builder panel) | route + UI test (F2) |
| AC115 | BR52, BR34 | Given `KEM-GIF` whose recipe holds `KTB-GOR` (both bought FG items), when the Builder edit of `KTB-GOR` changes the name and adds the line `KEM-GIF` 1, then the API answers 400 `RECIPE_LOOP` "Resep berputar: KTB-GOR → KEM-GIF → KTB-GOR", and the name and the recipe of `KTB-GOR` do not change | `/item/fg` (FG Builder panel) | route test (F2) |
| AC116 | BR52, BR6 | Given the Builder create of `NEW-FG-4` with the line `ATM-10` (Others on), when the editor saves, then the API answers 400 `INVALID_RECIPE_COMPONENT` and `NEW-FG-4` does not exist | `/item/fg` (FG Builder panel) | route test (F2) |
| AC117 | BR53 | Given `GOR-30` at version 3, when the Builder edit saves a new name and a changed recipe with version 3, then the item has version 4, the new name, and the new recipe | `/item/fg` (FG Builder panel) | route test (F2) |
| AC118 | BR54 | Given the step "Resep" with `KA-0.6MM` 1 PCS KTP and the new RM item `BTL-NEW` 1 PCS, when the editor opens Tinjau, then the recipe section shows `KA-0.6MM` "1 PCS KTP" "= 0,001437 KG", `BTL-NEW` "1 PCS" with the mark "Baru", and "Ubah" opens the step "Resep" | `/item/fg` (FG Builder panel) | UI test (F2) |
| AC119 | BR55 | Given the Builder create of `NEW-FG-5` with the status New Launching in Detail, when the editor opens the step "Resep", then the step shows "Resep bisa diisi setelah status Active atau Discontinue" and no "Tambah Bahan". When a client sends `recipe` with the status NEW_LAUNCHING, then the API answers 422 and `NEW-FG-5` does not exist | `/item/fg` (FG Builder panel) | route + UI test (F2) |
| AC120 | BR56 | (P0b) Given size 120, when the overfill is saved as 2, then the size shows 2 ml. | `/production/recipe` | planned |
| AC121 | BR56 | (P0b) Given size 120, when the overfill is saved as -1 or 0.125, then the save is refused and the old value stays. | `/production/recipe` | planned |
| AC122 | BR57 | (P0b) Given a new installation, when the sizes are read, then 120 has 2, 100 has 3, 10 and 15 have 0.5, and 110 and 2 have 0. | - | planned |
| AC123 | BR58 | (P0b) Given PP120E-NO1 with FO-NO1 0.4 and the flag on, when the demand is 100, then the need is 4,880 ml (100 × 0.4 × 122). | - | planned |
| AC124 | BR58 | (P0b) Given A10M-HOL with FO-HOL 0.35 and the flag on, when the demand is 500, then the need is 1,837.5 ml (500 × 0.35 × 10.5). | - | planned |
| AC125 | BR58 | (P0b) Given HAM120P-MRF with FO-MRF 0.45 (flag on) and FO-MRF 6.98 (flag off), when the demand is 200, then the need is 12,376 ml (10,980 + 1,396). | - | planned |
| AC126 | BR59 | (P0b) Given PP120E-NO1 as in AC123, when RM Recommendation plans a net forecast of 100, then the FO-NO1 need is 4,880 ml. | `/forecast/rm` | planned |
| AC127 | BR60, BR61 | (P0b) Given V2E-GOR with the main option GB-2GOREXT and the alternate GB-2L + TS2E-GOR, when the need for 1,000 is calculated with the main option, then it has 1,000 GB-2GOREXT, 0 GB-2L, and 0 TS2E-GOR. | `/production/recipe` | planned |
| AC128 | BR61 | (P0b) Given the same recipe, when the need for 1,000 is calculated with the alternate, then it has 0 GB-2GOREXT, 1,000 GB-2L, and 1,000 TS2E-GOR. | `/production/recipe` | planned |
| AC129 | BR62 | (P0b) Given the same recipe, when RM Recommendation plans a net forecast of 1,000, then it plans 1,000 GB-2GOREXT and nothing for GB-2L or TS2E-GOR from this FG. | `/forecast/rm` | planned |
| AC130 | BR63 | (P0b) Given a set with the main option A and the alternates B and C in that order, when the recipe is opened again, then the order is the same. | `/production/recipe` | planned |
| AC131 | BR64 | (P0b) Given a set with only a main option, when the recipe is saved, then the save is refused and names the set. | `/production/recipe` | planned |
| AC132 | BR65 | (P0b) Given an alternate line whose component is in Trash, when the recipe is saved, then the save is refused and the line shows "tidak valid". | `/production/recipe` | planned |
| AC133 | BR66 | (P0b) Given 98 ordinary lines and one set with 3 lines, when the recipe is saved, then the save is refused. | `/production/recipe` | planned |
| AC134 | BR67 | (P0b) Given a recipe with one set, when its export is imported in Replace mode, then the set, the options, and the main option are the same. | `/production/recipe/import` | planned |
| AC135 | BR67 | (P0b) Given an export from before P0b, when it is imported, then every line is an ordinary line. | `/production/recipe/import` | planned |
| AC136 | BR68 | (P0b) Given an FG item, when it is set to "Tidak dilacak stok", then the save is refused. | `/item/fg` | planned |
| AC137 | BR69 | (P0b) Given FO-ALK untracked with no stock, when P1 calculates 100 PP120E-NO1, then the request shows 7,320 ml (100 × 0.6 × 122) and no shortage for FO-ALK. | - | planned |
| AC138 | BR70 | (P0b) Given FO-ALK with 500 ml in Gudang Produksi, when a user with both permissions sets it to "Tidak dilacak stok" and confirms, then the item is untracked, its stock is 0, and the ledger has 500 ml out with that reason. | `/item/rm` | planned |
| AC139 | BR71 | (P0b) Given FO-ALK untracked, when a user adjusts its stock in by 1,000 ml, then the posting is refused and the stock stays 0. | - | planned |
| AC140 | BR72 | (P0b) Given FO-ALK untracked and PP120E-NO1 with FO-NO1 and FO-ALK, when RM Recommendation plans a net forecast of 100, then it lists FO-NO1 with 4,880 ml and does not list FO-ALK. | `/forecast/rm` | planned |
| AC141 | BR73 | (P0b) Given a user with only `production:recipe:read`, when the user saves an overfill, then the answer is 403 and the value stays. | `/production/recipe` | planned |
| AC142 | BR74 | (P0b) Given V2E-GOR with one set, when a user changes only its name in the FG Builder and saves, then the set, its options, and its main option stay the same. | `/item/fg` | planned |
| AC143 | BR75 | (P0b) Given FO-ALK in an open transfer, when it is set to "Tidak dilacak stok", then the save is refused and names the transfer, and RM Recommendation still lists FO-ALK. | `/item/rm` | planned |
| AC144 | BR76 | (P0b) Given FO-ALK with 500 ml in stock and a user without the permission to adjust stock, when the user sets the switch, then the answer is 403, and the switch and the stock do not change. | `/item/rm` | planned |
| AC145 | BR77 | (P0b) Given FO-ALK from AC138, when it becomes tracked again, then its stock is 0. | `/item/rm` | planned |

QA scope: report needed. S3a-1: black box AC1–AC44, AC46–AC53, AC56–AC70, AC73, AC74, AC76–AC85; white box BR1–BR26, BR28–BR36. S3a-2 (F2): black box AC45, AC54, AC55, AC71, AC72, AC75, AC108–AC119; white box BR27, BR49–BR55. P0b: black box AC120–AC145; white box BR56–BR77. `feature-plan` copies the line of the slice it plans into `Execution Context`.

Report rate limit (S15, BR15): the limiter skips `NODE_ENV=test` (L190), so no automated test proves it. QA runs the black-box cases C2-BB1, C2-BB2, and C2-BB3 of [the BE security review](../../../reviews/2026-11-30-production-recipe-be-security.md) (section 10) on a server with the limiter on: 30 reports in 60 s then 429 `RATE_LIMIT_EXCEEDED`, a second account on the same client IP also 429, and no token answers 401 without using the quota.

## Abuse cases

The module touches imports, exports, and permissions. It touches no money. It touches no stock before P0b; P0b posts stock out when an item becomes untracked (BR70).

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Tampered line | A client sends a negative quantity, a quantity with 7 decimals, or the flag as a string | 422 `VALIDATION_ERROR`; no line changes | BR3, H02 | contract + route test | implemented |
| AB2 | Formula in CSV | An item name, a SKU, or a cell starts with `=` | The export protects it; the SKU rule refuses it at create, also for the inline RM of the builder | BR15, BR21, BR27, export-csv | export test | implemented |
| AB3 | Import double execute | The same session is executed twice, or twice in parallel | One effect; the second call returns the same job | BR20, S11 | import test | implemented |
| AB4 | Parallel saves | Two saves of the same recipe run at once (the Builder and the sheet, or two sheets) | The FG item lock serializes them; the recipe holds one complete list, never a mix. The stale one answers 409 `STALE_VERSION` | BR9, BR33, D12, D14 | race test | implemented |
| AB5 | Component to Trash during a save | A save of a line that uses `FO-AAA` runs while `FO-AAA` moves to Trash | The save locks the FG item and every component `FOR UPDATE` in one ordered statement (flow.md → Save) and re-reads `deleted_at`. Either the save is refused, or the Trash waits. No line points to a trashed component after the commit | BR6, BR11, L354 | race test | implemented |
| AB6 | Foreign import session | User B sends the `import_id` of user A | 404; no detail of A | BR20 | import test | implemented |
| AB7 | Oversized input | A file over 10 MiB, over 50,000 rows, or an export over 50,000 emitted rows | 413 for the upload; 400 for the export | BR15, BR16, S06, S18 | import + export test | implemented |
| AB8 | No permission | A token without the key calls a read or write route | 403; without a token 401 | BR12, S01 | route test | implemented |
| AB9 | Wrong component | A client sends the FG item as its own component, an FG item with the setting off, or an item in Trash | 400; no line | BR6, BR18 | route + import test | implemented |
| AB10 | History loss | A user deletes an item that has a recipe or is a component, or retention runs on it | 409 for one delete; Clean Trash and retention skip it. No line is lost | BR26, D11 | route + job test | implemented |
| AB11 | Collision line swallowed | An old row with `FG CODE` = `RM BARCODE` of two different goods is read as a pair line | The row is an error while the FG item has the setting off. With the setting on it is skipped with a warning that names the SKU | BR29 | import test | implemented |
| AB12 | Data without access | A user with `production:recipe:read` but without `item:rm:read` or the supplier keys opens the component detail | The history shows. Supplier and price are hidden, as the current screen hides them without `inventory:rm:read` | BR28, S01 | route test | implemented |
| AB13 | Partial builder save | A builder save has a new RM item with an SKU that exists, or a recipe line that fails BR6 | Nothing is saved: no FG item, no RM item, no recipe | BR27 | route test | implemented ([plan](../../../plans/2026-12-07-item-fg-builder-recipe.md)) |
| AB14 | Bulk off on many FG items | An editor runs the bulk set "Rencanakan Pembelian" off on 500 FG items, and one of them is a component of a live recipe | 409 for the whole batch. All 500 keep the setting on. The reply names the blocking items | BR30 | route test | implemented |
| AB15 | Setting off by import or race | A FG item import sets `PLAN PURCHASE` = `FALSE` on a component. Or a recipe save that adds the component runs while a bulk off runs | The import row is an error. In the race, the row locks of D14 let one side win: never a live recipe with a component whose setting is off | BR30, D14 | import + race test | implemented |
| AB16 | Recipe loop | A save or an import row closes a loop between bought FG items. Or two saves, each closing half of a loop, run in parallel | The loop is refused with the chain. In the race, the locks let one save win: no loop is stored | BR34, D14 | route + import + race test | implemented |
| AB17 | Recipe through the Builder without the key | A user with `item:fg:write` only sends a recipe step in the Builder body | 403; nothing is saved: no FG item change, no new RM item, no recipe | BR27, BR12, S01 | route test | implemented ([plan](../../../plans/2026-12-07-item-fg-builder-recipe.md)) |
| AB18 | Recipe delete through the Trash flag without the key | A user with `item:fg:delete` only sends the Trash request with the recipe delete | 403; the item stays live; the recipe is unchanged (the check runs before the transaction) | BR36, S01 | route test | implemented |
| AB19 | Trash with the recipe delete against a recipe save | A Trash with the recipe delete and a recipe save of the same FG item run in parallel | The item row lock serializes them. Either the save commits first, so its version bump makes the Trash answer 409 `STALE_VERSION` and the recipe stays, or the Trash commits first, so the save answers 404 (the item is in Trash). No recipe lines of a trashed FG item are lost without a Trash, and none are saved after it | BR36, BR33, D14 | held-lock race test | implemented |
| AB20 | (F1) Tampered unit | A client sends a unit id of another conversion, an unknown unit id, or a computed value in the item unit in the body | The save is refused (BR38); a computed field answers 422 (strict schema, S10); no line changes | BR38, S10 | route test | implemented (F1, [plan](../../../plans/2026-12-07-item-recipe-line-unit.md)) |
| AB21 | (F1) Save against a conversion edit | A recipe save with `KA-0.6MM` PCS KTP and a conversion edit that removes PCS KTP run in parallel | One wins. No stored line holds a unit outside its component's conversion | BR38, BR46, D14 | held-lock race test | implemented (F1, [plan](../../../plans/2026-12-07-item-recipe-line-unit.md)) |
| AB22 | (F1) Save against an item conversion clear | A recipe save with PCS KTP and the clear of the conversion of `KA-0.6MM` run in parallel | One wins. No stored line holds a unit outside its component's conversion | BR38, BR47, D14 | held-lock race test | implemented (F1, [plan](../../../plans/2026-12-07-item-recipe-line-unit.md)) |
| AB23 | (F1) Formula in the unit cell | A unit name starts with `=` | The export protects the `UNIT` cell as every other cell | BR44, S18 | export test | implemented (F1, [plan](../../../plans/2026-12-07-item-recipe-line-unit.md)) |
| AB24 | (F2) Inline RM item without the RM key | A user with `item:fg:write` and `production:recipe:write` only sends a new RM item in the Builder body | 403; nothing is saved | BR51, S01 | route test | implemented ([plan](../../../plans/2026-12-07-item-fg-builder-recipe.md)) |
| AB25 | (F2) Tampered inline RM item | A client adds supplier rows, a conversion, Others, or a status to a new RM item | 422 (strict schema); nothing is saved | BR51, S10 | route test | implemented ([plan](../../../plans/2026-12-07-item-fg-builder-recipe.md)) |
| AB26 | (F2) Two Builder saves create the same new RM SKU | Two creates, each with the new RM item `BTL-NEW`, run at once | One save succeeds; the other answers 409 `SKU_TAKEN` on the new item and saves nothing | BR51, D13 | route test (race) | implemented ([plan](../../../plans/2026-12-07-item-fg-builder-recipe.md)) |
| AB27 | (F2) Builder against the recipe sheet | A Builder edit and a quick edit sheet save the same recipe with the same version | The item row lock serializes them; the second answers 409 `STALE_VERSION` (AC75) | BR53, AB4 | route test | implemented ([plan](../../../plans/2026-12-07-item-fg-builder-recipe.md)) |
| AB28 | (P0b) A user without the write key changes the overfill or the "Tidak dilacak stok" flag | A request with a new overfill, or with the flag, from an account without the key | 403, and nothing changes | BR73, BR76, S01 | planned | planned |
| AB29 | (P0b) Two users save the same recipe with different main options | Two editors save different main options with the same version | The second save gets 409 `STALE_VERSION` (BR33) | BR33, BR60 | planned | planned |
| AB30 | (P0b) An import file has a set with no main option, or with two | A CSV group with a set that has no main option, or has two | A row error for the group, and the stored recipe stays | BR64, BR67 | planned | planned |
| AB31 | (P0b) A user turns "Tidak dilacak stok" on for an item with reserved stock or an open transfer | The RM form sets the flag while a transfer or a reservation names the item | Refused, and the item stays tracked (BR75) | BR75 | planned | planned |
| AB32 | (P0b) A user without the permission to adjust stock uses the switch to remove stock | The RM form is used to remove stock without the stock key | 403, and nothing changes (BR76) | BR76, S01 | planned | planned |
| AB33 | (P0b) A stock posting and the switch run at the same time | An adjust and the switch run at once for the same item | One finishes first. The stock ends at 0, or the posting is refused (BR71) | BR70, BR71, D14 | planned | planned |

Not an abuse case: a mass delete of recipes through the Trash flag. No bulk Trash exists; each request moves one FG item and deletes at most its own recipe, needs two keys, and writes one activity row (S02).

## SOP decisions

ARC, 2026-11-30, S3a-1. Only the rules where the design makes a choice. Detail: [data.md](data.md), [api.md](api.md), [flow.md](flow.md).

| Rule | Decision | Reason |
|---|---|---|
| D03, D14 | A save and an import chunk run in one transaction. Lock order: the advisory lock `PRODUCTION_RECIPE_GRAPH`, then the FG item and every component `FOR UPDATE ORDER BY id` in one statement | Two saves that close half a loop each can hold disjoint rows, so row locks alone cannot stop a loop (flow.md → Loop check). The same id order and strength as the bulk writers of the item feature avoids a deadlock with them |
| D04 | Tagged templates only; the loop check is one recursive CTE | BSEC003 |
| D05 | Sort keys `sku`, `name`, `updated_at` from a `z.enum` | BR13 |
| D07 | `quantity` `Decimal(18,6)`; the "Sales" and component conversions reuse the pure helpers of `lib/planning/recipe-bom.utils.ts` (the BOM exception of ADR 0016) | BR3, BR28 |
| D09 | The list reads the history with one grouped query per page; the import chunk uses a fixed number of queries | BR13, BR16 |
| D10 | The API stays offset-based inside the ADR 0013 window (`withListWindow`); the screen loads it as an infinite list | BR13 (user, Q13) |
| D11 | The recipe header is deleted by hard delete, the lines by `Cascade`, with no Trash and no archive. An item with a recipe or a use is never archived | BR10, BR26; A3 accepted. A soft-delete table would need a partial index, an archive, and a retention job that the recipe has no use for |
| D12 | The save sends the item `version`; a stale one answers 409 `STALE_VERSION`. The check and the conditional bump run under the item row lock. Delete and import bump without a check | BR33 (user, Q15) |
| D13 | Every invariant of data.md has its database constraint, except five that span two tables or a graph (at least one line, component eligibility, the bought component, the loop, the version). Those hold in the service under the locks | data.md → Invariants |
| H01, H06, H07 | New schemas in `packages/shared/src/production/recipe/`; new paths only; additive changes to the item errors. The contract lock is the migration, the shared schemas, the permission keys, and the `QUEUES` name | api.md |
| S01 | `production:recipe:read` and `production:recipe:write`, granted by migration from `forecast:recipe:*`; no route without `requirePerm` | BR12 |
| S02 | Every mutating handler, the import preview and execute, and the two reports write the activity log | BR24 |
| S05, S09 | Global master data. No organization scope. An item of the wrong type or state answers 404 | BR5 |
| S06, S22 | Save body 512 KiB, report body 16 MiB, import 11 MiB; `items` at most 100 lines (the dev data has at most 12), `description` at most 500, `search` at most 100 | api.md |
| S10 | The actor, the status, the order of the lines, and the version are server values | BR9, BR33 |
| S11 | Not applicable: the save posts no stock, money, or document; every save increments the FG item `version` (BR33), so a replay of a submitted request after a committed save carries a stale `version` and answers 409 `STALE_VERSION`; the client reloads and decides again (the BR33 path). The import is idempotent by `import_id` (BR20) | – |
| S15 | The report routes take the per-account and per-IP limiters (`production-recipe-report`) | api.md |
| S18 | The reports check the 50,000-row cap before they render, escape formula cells, and write the activity log | BR15 |
| A02, A08 | The item feature reads recipes through `src/lib/recipe-usage.ts` and `NOT EXISTS` SQL; the production service reads item tables with Prisma. No service imports another feature's service | flow.md → Jobs and cross-module calls |
| J01–J09 | The import runs in the worker (`PRODUCTION_RECIPE_IMPORT`), `jobId` = `import_id`, a payload of ids, mode, and the actor email, attempts 3 with exponential backoff, concurrency 1 | BR16, BR20 |
| J10 | The import result stays one hour in Redis and BullMQ, not in Postgres. The wizard shows it at the end of the run, and the activity log keeps the preview and the execute. A table would only hold a screen state that the user reads once. Same choice as the item issuance import | BR16 |
| Rollout | The migration only adds two tables and idempotent role grants. It deletes and rewrites no row, so production data is safe (the production database is never reset). The plan rehearses it on a clone | BR12 |
| Trash choice (BR36) | `DELETE /api/app/item/fg/:id` gains the query `delete_recipe` (`zQueryBool`, default false) and `version`, required with `delete_recipe` (H03, D12). The item feature runs the transaction: item row `FOR UPDATE`, then the recipe delete through one write helper in `src/lib/recipe-usage.ts` (the same helper as the recipe delete of BR10), then the conditional Trash with one `version` increment. No advisory lock: removing edges cannot close a loop (flow.md → Trash with the recipe). The key `production:recipe:write` is checked in the controller before the transaction (S01, `hasPerm`) | The recipe rows are production data, so the key of the data deleted authorizes it. The `version` guards against deleting a recipe that the user did not see. One helper keeps one writer of the recipe tables for the delete (A02: no service import) |
| F1: D07, S12 | Exact `bigint` fractions for every unit value. The fraction helper and the tree walk move to `packages/shared/src/lib/unit-ratio.ts`; the API wrapper keeps `BadRequestError`. The wire carries `quantity_in_item_unit` as a decimal string and `unit_options[].ratio` as digit strings `n`, `d`, so the web preview is exact | BR39, AC89, AC98; second use moves to the shared place (Coding guidelines 3) |
| F1: D13 | `unit_id` nullable FK `Restrict`; null = the item unit. "The line unit is in the component's conversion" stays a service check: it spans three tables | BR37, BR38, BR48 |
| F1: D14 | The recipe writers lock the component conversions `FOR SHARE ORDER BY id` after the item rows. The conversion edit checks the lines after its row `UPDATE`; the item edit checks them under the item row lock. No new wait cycle | BR46, BR47, AB21, AB22 |
| F1: D09 | One grouped levels read per list page, detail, lookup page, report batch, and import chunk | BR39 |
| F1: A02, A08 | The line-unit usage query for BR46 and BR47 lives in `src/lib/recipe-usage.ts`; the unit-conversion and item services call it, not a production service | BR46, BR47 |
| F1: S10 | The save body carries `unit_id` only. `quantity_in_item_unit` and `unit_options` are server values; the strict line schema refuses them | AB20 |
| F1: S01 | No new permission key. The conversion edit keeps `master:unit:update`; the item edit keeps `item:rm:write` and `item:fg:write` | C2 |
| F1: H06 | Additive only: optional request field, new response fields, new report keys, two new error codes | api.md → F1 delta |
| F1: Rollout | One nullable column with its FK and index, no backfill, no row rewrite. The plan rehearses the migration on a database clone (production is never reset) | BR48 |
| F2: A02, A08 | A02 names `src/lib/` (or `@erp/shared`) as the one sharing path between features. The recipe write primitives move to `src/lib/recipe-write.ts`; the production and item services call them. A08 holds as its rule text defines it (`rules.md:95`: "business-agnostic: it never imports `src/modules/**`"; arch B1): the file imports no module. Same pattern as the shared domain primitives already in `src/lib/`: `recipe-usage.ts` (S3a-1, F1), `item-stock-ledger.ts`, `stock-ledger.ts`, `planning/recipe-bom.utils.ts`. It reads no request or token and owns no route | BR27, ARC answer 1 |
| F2: S01 | `recipe` needs `production:recipe:write`; a new line needs `item:rm:write`; checked before any write | BR27, BR51, AC72, AC111 |
| F2: D12, D14 | One transaction; advisory lock → supplier rows → items `ORDER BY id` → conversions `FOR SHARE`; one version bump | BR53, AB27 |
| F2: D13 | The unique `items.sku` index is the final guard; P2002 → 409 `SKU_TAKEN` with the path | BR51, AB26 |
| F2: S10 | The strict line schema refuses `unit_id` on a new line and every RM field beyond the four | BR51, AB25 |
| F2: H06 | Additive only: one optional request field on two endpoints | api.md → F2 delta |
| F2: Rollout | No migration | data.md → F2 delta |

No ADR: every decision above is module-level and sits in this table.

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-11-30 (approach, location change, answers); Problem and impact |
| C2 | Actors, permissions, scope | Clear | keys `production:recipe:*` and the grant (user, location change; BR12); builder needs both keys (BR27); detail access (BR28, user "Terima semua"); global master data, no organization scope (S09) |
| C3 | Scope and non-goals | Clear | user 2026-11-30 (new module, Q5, Q10, Q11); Non-goals and Scope |
| C4 | Rules and examples | Clear | BR1–BR35 with AC1–AC73; every BR has an AC (Definition of Ready check) |
| C5 | Data, lifecycle, delete strategy | Clear | BR10 (hard delete), BR26 (Q3), BR30, BR31; 7 collisions and 9 pair-only recipes handled (BR29) |
| C6 | States and transitions | Clear | FG item statuses (BR5); the setting on and off under a recipe (BR30, BR31); "tidak valid" states (BR11); `version` (BR33) |
| C7 | UX flow and list mode | Clear | the flow of the legacy screen (inventory #15–#17, BR28, BR32); list mode infinite scroll for both tabs (BR13, Q13); screen layout in `ui.md` at design |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB17; loop (BR34), stale save (BR33), repeated lines (BR35) |
| C9 | Integrations and background work | Clear | import queue and worker (inventory #20, #25); no sheet sync, no Integration API (Codebase findings) |
| C10 | Non-functional, privacy, compliance | Clear | limits 10 MiB, 50,000 rows, export cap 50,000 (inventory #18, #20); activity log (BR24); no personal data |
| C11 | Impact on modules and the contract | Clear | new module `production` and its contract; item FG write paths (BR30); permission registry, sidebar, item delete paths, builder step; 19 reader files stay unchanged (Codebase findings) |
| C12 | Terminology | Clear | `RM SKU` means "component in the RM role" (user, Q6); "bought FG item" = setting "Rencanakan Pembelian" on; "Produksi" and "Resep (BOM)" (user, location change); `docs/product-context.md` gets the terms in design |
| C13 | Completion signal | Clear | AC33 (data move) and AC38 (no change to existing modules); every AC is a test or a QA black-box case |

### F1 coverage (2026-12-07)

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-12-07 (F1 row, Three unit roles, Special cases); Problem and impact → F1 |
| C2 | Actors, permissions, scope | Clear | no new key: the recipe keys (BR12), the unit keys (unit-conversion), and the item write keys stay; global master data (S09) |
| C3 | Scope and non-goals | Clear | brief scope seed confirmed by Q-F1-1–Q-F1-4; F1 non-goals |
| C4 | Rules and examples | Clear | BR37–BR48 with AC86–AC107; each BR has an AC; BR38, BR41, BR45, BR46, BR47 have negative examples |
| C5 | Data, lifecycle, delete strategy | Clear | a column on the line; no new delete path; BR48 (data-preserving); BR46, BR47 keep a used unit |
| C6 | States and transitions | N/A | a line has no status; BR11 states stay |
| C7 | UX flow and list mode | Clear | BR43; list mode unchanged (BR13); layout in `ui.md` at design |
| C8 | Edge, failure, and abuse cases | Clear | AB20–AB23; AC89 (round only the result), AC94 (unit change), AC102 (worker re-check) |
| C9 | Integrations and background work | Clear | the existing import worker re-checks the unit (BR45); no new queue, sheet, or Integration API |
| C10 | Non-functional, privacy, compliance | Clear | exact decimals (unit-conversion BR5, D07); no personal data; activity log unchanged (BR24) |
| C11 | Impact on modules and the contract | Clear | `production` recipe, `master/unit-conversion` (BR46), `item` edit (BR47); `@erp/shared` recipe line request and response gain fields (both apps) |
| C12 | Terminology | Clear | "satuan item" (item unit, `unit_id`), "satuan baris" (line unit); CSV `UNIT`, `QUANTITY RM UNIT`; the three unit roles (slices-todo) |
| C13 | Completion signal | Clear | AC86 (KTP), AC92 (shrink), AC99 (round trip), AC107 (migration) |

### F2 coverage (2026-12-07)

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | slices-todo F2 row and S3a-2; BR27 (user, 2026-11-30); Problem and impact → F2 |
| C2 | Actors, permissions, scope | Clear | BR27, BR49, BR51 (Q-F2-3, Q-F2-6); no new key; global master data (S09) |
| C3 | Scope and non-goals | Clear | brief scope seed confirmed by Q-F2-2–Q-F2-7; F2 non-goals |
| C4 | Rules and examples | Clear | BR49–BR55 with AC108–AC119, plus AC45, AC54, AC55, AC71, AC72, AC75; negative examples AC110–AC113, AC115, AC116 |
| C5 | Data, lifecycle, delete strategy | Clear | no new table expected; the Builder never deletes a recipe (BR50); inline RM items are normal items (BR51) |
| C6 | States and transitions | N/A | no new state; item status and recipe states stay |
| C7 | UX flow and list mode | Clear | BR49 (step order), BR54 (Tinjau); no list screen; layout in `ui.md` at design |
| C8 | Edge, failure, and abuse cases | Clear | AB13, AB17, AB24–AB27; AC110, AC112, AC115 |
| C9 | Integrations and background work | N/A | no queue, import, sheet, or Integration API change |
| C10 | Non-functional, privacy, compliance | Clear | one transaction (BR27); exact unit values (F1); no personal data; activity log per write (ASSUMPTION A-F2-2) |
| C11 | Impact on modules and the contract | Clear | `item` FG create and edit, `production` recipe helpers, `@erp/shared` item request; ARC question 1 at design |
| C12 | Terminology | Clear | "Resep", "bahan", "satuan item", "satuan baris" (F1); "Buat bahan baru" label set at design |
| C13 | Completion signal | Clear | AC54 (complete create), AC45 (edit), AC75 (stale), AC114 (F1 unit in the step) |

### P0b coverage (2026-12-22)

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Workbook findings |
| C2 | Actors, permissions, scope | Clear | BR12, BR73 |
| C3 | Scope and non-goals | Clear | user, 2026-12-22 |
| C4 | Rules and examples | Clear | BR56–BR77, AC120–AC145 |
| C5 | Data, lifecycle, delete | Clear | A recipe is replaced on save (BR9). BR70 and BR75 guard the untracked flag |
| C6 | States and transitions | N/A | A recipe has no status |
| C7 | UX flow and list mode | Clear | `ui.md` → P0b delta |
| C8 | Edge, failure, and abuse cases | Clear | AB28–AB33 |
| C9 | Integrations and jobs | Clear | Only the recipe import changes (BR67) |
| C10 | Non-functional and compliance | Clear | Existing limits (BR19). Activity log (BR24) |
| C11 | Impact on modules | Clear | Codebase findings |
| C12 | Terminology | Clear | Four terms approved (user, 2026-12-22) |
| C13 | Completion signal | Clear | AC120–AC145 |

### P0b terms

Approved by the SA on 2026-12-22. ARC adds them to `docs/product-context.md`.

| Term | Meaning |
|---|---|
| Lebih isi | The extra ml that production fills above the size on the label. One value per FG size |
| Opsi utama | The option of a set that production uses first and that planning counts |
| Pengganti | Another option of the same set. Production uses it when the main option is short |
| Tidak dilacak stok | An RM item without a stock record. Its need shows on the production request |

## Clarifications

### Session 2026-11-30

Round 1 (the user answered; the orchestrator confirmed each interpretation):

- Q1: Which types may be a component, and what is the own-item pair line? → A: "kita sudah hapus fitur fg-rm pasangan sehingga FG yang bisa dibeli itu tidak perlu recipes tapi langsung masuk Forecast RM/Recommendation" (user). Interpretation (confirmed): the pair feature is gone, so a bought FG item needs no recipe line for itself. Its demand goes directly to RM Recommendation in S3b. That is S3b scope: it is a note for S3b and D8, not an S3a rule. Applied: Problem and impact → Note for S3b; BR29.
- Q1 follow-up: the 5 gift sets that use `KEM-GIF`. → A: "if FG itu bisa dibeli, dia bisa dijadikan items recipes dari FG lain jadi memang sebenernya FG yang bisa di beli ini nantinya akan memiliki peran RM" (user). Interpretation (confirmed): a component is an RM item, or an FG item whose "Rencanakan Pembelian" (`items.plan_purchase`, slice S2) is on. An FG item with the setting off cannot be a component (400 on save, row error on import). A line whose component is the recipe's own FG item is refused. Applied: BR6, BR18, AC8, AC9, AC36, AC46, AB9.
- Q1 follow-up: what to do with the pair lines in an old export? → A: "Dilewati + peringatan" (user). Interpretation (confirmed): the 77 pair lines (FG X, RM X) are skipped with a warning. The other lines of the recipe still import. The 9 recipes that hold only pair lines are not created. The import result reports their count. This replaces "the whole FG group fails on one bad row" for this one case. Other row errors keep it. Applied: BR17, BR18, BR29, AC35, AC47. Narrowed by Q7.
- Q2: Names of the import key headers? → A: "Atau kita jadikan FG SKU dan RM SKU?" (user). Interpretation (confirmed): the headers are `FG SKU` and `RM SKU`; `QUANTITY` and `USE SIZE CALC` stay. Applied: BR21, AC32, AC33, Success signal.
- Q3: Recipes and item Trash, delete, retention? → A: option 1 (user). Interpretation (confirmed): Trash is allowed. The line shows "tidak valid" while the item is in Trash. Hapus Permanen, Clean Trash, and retention skip an item that has a recipe or is a component. Clean Trash reports the skipped count. Applied: BR11, BR26, AC41, AC42, AB10.
- Q4: `NEW_LAUNCHING` FG items? → A: option 1 (user). Interpretation (confirmed): hide `NEW_LAUNCHING` FG items in the list, the detail, and the export. Reject a save (404) and an import row (row error) until Prodev moves to items (S9). Applied: BR5, BR13, AC43.
- BOM calculation: → A: "Sebagian: kolom histori dulu" (user). Replaced by Q9 of round 2.
- Q5: Recipe step in the FG Builder? → A: "Harusnya FG nantinya hanya ada 1 form Create dan Edit yang dimana legacy FG ada Create Lengkap jadi sudah di pastikan Recipes dan RM nantinya akan sekaligus di create" (user). Interpretation (confirmed): the item FG Builder, already the only create and edit form of an FG item, gets a step "Resep". In that step the user picks existing components, and can create a new RM item inline, like the legacy builder mode NEW. FG create, recipe, and new RM items save together. Applied: BR27, AC45, AC54, AC55, AB13.

Round 2 (the user answered; the orchestrator confirmed each interpretation):

- Q6: Header of the component column, and the column DESCRIPTION? → A: option 1 (user). Interpretation (confirmed): the headers are `FG SKU` and `RM SKU`. `RM SKU` means "component in the RM role" and also holds the SKU of a bought FG item (`KEM-GIF`). DESCRIPTION leaves the template, the export, and the print. An old file with that header is accepted and the column is ignored. The description stays in the editor and the detail. This aligns with `feature/item-ui-revisions` BR7. Applied: BR4, BR15, BR17, BR19, BR21, AC21, AC22, AC26, AC29.
- Q7: Guard for the own-item skip? → A: option 1 (user). Interpretation (confirmed): an own-item line (`FG SKU` = `RM SKU`) is skipped with a warning only when that FG item has the setting on. Otherwise it is a row error that names the SKU. The FG items and their setting exist before the recipe import. Applied: BR22, BR29, AC35, AC36, AC48, AB11.
- Q8A: May a bought FG item have a recipe of its own? → A: "Boleh" (user, after examples `KTB-GOR` and `KEM-GIF`). Interpretation (confirmed): a bought FG item may have its own recipe. `KTB-GOR` keeps the line `KA-0.4MM` after its own-item line is skipped. Applied: BR31, AC35, AC57.
- Q8B: What if the setting is turned off on `KEM-GIF`, which is a component of `GS15-*`? → A: "Ditolak 409 selama dipakai" (user). Interpretation (confirmed): turning the setting off on an FG item that is a component of any live recipe is refused with 409 until the lines are removed (pattern of item purchase README BR6 and issuance BR13). Applied: BR30, BR11, AC56, AC58–AC61, AB14, AB15, Codebase findings (the four write paths).
- Q9: What does the BOM part of the screen show? → A: "Sama seperti Legacy Recipes (BOM)" (user). Replaces the round 1 answer "Sebagian: kolom histori dulu". Confirmed by Q11 in round 3.
- Q10: FG Builder step details and the role of the recipe screen? → A: option 2 (user). Interpretation (confirmed): the FG Builder step "Resep" is optional. It creates and edits the recipe, with inline new RM items (SKU, Nama, Kategori, Satuan only; supplier rows go through the RM form). The recipe screen keeps a quick edit sheet like the legacy `recipe-dialog.tsx`. Applied: BR27, BR32, AC45, AC54, AC73.
- Data review by the orchestrator (`flamboyan`, read only, 2026-11-30, `/private/tmp/item-recipe/anomali.sql`). Applied: Codebase findings → Data. Correction: `PB15-HS` is no collision (no recipe line uses that RM); 7 collisions, not 8.

Round 3 (the user answered; the orchestrator confirmed each interpretation):

- Q11: Confirm "Sama seperti Legacy Recipes (BOM)": the empty columns and the detail page? → A: option 1 (user). Interpretation (confirmed): same layout, columns, and component detail page as the legacy "Resep (BOM)". "Sales" comes from item issuance. "Forecast", "Safety Stock", "Needs Buy", "Safety Stock × BOM", and the stock of the detail page show "belum tersedia" until S8 and S7. No read of the old tables and no SKU bridge. The detail page shows supplier, price, currency, and category from item suppliers (S2). Applied: BR28, AC49–AC53, AC62, AC69, Non-goals, Weak points 5 and 9.
- Q12: Repeated component lines (one fixed, one per size)? → A: option 1 (user). Interpretation (confirmed): allowed as today on the screen, the sheet, the import, and the builder. The item builder follows the screen, not the legacy builder rule V4. Applied: BR27, BR35, AC63, AC71.
- Q13: List loading mode? → A: "Infinite scroll" (user; not the recommended paged mode). Recorded for the recipe list screen, both tabs (AGENTS.md → Open decisions, "List loading mode per screen"). `ui.md` repeats it at design. Applied: BR13, AC18, Inventory #15.
- Q14: Loop check? → A: option 1 (user). Interpretation (confirmed): reject every loop of any length on save and on import. The message names the chain. Applied: BR34, BR18, AC64, AC66, AC67, AB16.
- Q15: Stale save when two places edit a recipe? → A: option 1 (user). Interpretation (confirmed): a recipe save from the Builder and from the sheet sends the FG item `version`. A stale save answers 409 `STALE_VERSION`. A recipe save increments the FG item `version`. Applied: BR9, BR33, AC65, AC68, AB4. Applied without a question: a recipe delete and an import also increment the version, without a check.
- Defaults A1, A3, A4, A5, A6, A7, A8 → A: "Terima semua" (user). Each one is now a rule, not an ASSUMPTION:
  - A1 (keys): BR12. Changed by the location change: the keys are `production:recipe:read` and `production:recipe:write`, granted by migration to every role that holds `forecast:recipe:<action>`; write needs read.
  - A3 (hard delete of a recipe): BR10.
  - A4 (menu): BR23, BR25. Changed by the location change: the new group "Produksi" → "Resep (BOM)"; the old entry becomes "Resep (BOM) (Lama)" until S12.
  - A5 (Others off for an FG component): BR6, AC70.
  - A6 (a live recipe is the recipe of an FG item not in Trash): BR30, AC61.
  - A7 (access to history, supplier, and price): BR28, AB12, AC62, AC69.
  - A8 (calculated cells for an FG that is not ACTIVE): BR28, AC53.

Design session (the user answered the board `recipe-ui`; the choices change screens only, no rule):

- Design Q1: How to show data that does not exist on items yet? → A: option 1, "Satu label per kolom" (user, 2026-11-30). Forecast and Safety Stock show one pill "Belum tersedia" in place of the month pills. The stock card of the component detail shows one info strip. The legacy pills return when the data exists. Applied: BR28, AC52, AC62, ui.md decisions "List, BOM cells" and "Component detail page".
- Design Q2: Where does the list show the SKU? → A: option 3, "Persis layar lama" (user, 2026-11-30). The tab "Sudah Ada Resep" keeps the legacy combined cell "Produk" (name on top, SKU in a pill, status, unit). Reason: parity with the legacy BOM screen. It breaks DS-G02. The tab "Belum Ada Resep" copies the legacy tab, which has its own columns with the SKU first (it differs from the first tab). Applied: ui.md decisions "List, tab Sudah Ada Resep" and "List, tab Belum Ada Resep"; Answers of ARC 12.
- Design Q3: Where does the sidebar group "Produksi" sit? → A: option 1, right after "PPIC" (user, 2026-11-30). Applied: BR25, ui.md "Sidebar".
- Applied without a question (design defaults, shown in the report): the component detail is a page (the user chose "same as legacy"); the quick edit sheet is the legacy sheet (user, Q10) and keeps line items against DS-F04; the import is a stand-alone wizard page as the legacy and the item import; the filter dialog applies on "Terapkan" (legacy; aligned with `feature/item-ui-revisions`); the report buttons are "CSV" and "Print PDF"; with a selection they read "CSV (n)" and "Print PDF (n)" (corrected 2026-11-30 by the DS-B02 ERP note, user decision; first design said "CSV Terpilih" and "Print PDF Terpilih"); the row actions are one menu "Pilih aksi"; the tabs show counts; the mode of the import is a select without a default; UI text says "bahan" for a component; the single "Belum tersedia" column also replaces the forecast month columns of the component detail table; the "Print PDF" of one row stays as a row action.

Design session — Trash (this reopens discovery item BR5 and BR26; the orchestrator confirms it again in the start bundle):

- Q: An FG item with a recipe cannot be deleted permanently (BR26), and its recipe cannot be deleted while the FG item is in Trash (BR5). What now? → A: "gini saja if FG di soft_delete ada konfirmasi atau hapus sekalian recipes (BOM) dulu atau tidak" (user, 2026-11-30). Interpretation (shown to the user): when an FG item that has a recipe moves to Trash, the confirmation asks "Hapus juga Resep (BOM)?". Yes: the recipe (header and lines) is hard deleted in the same transaction as the Trash, the FG item version increments once, and the activity log names both. No: the FG item goes to Trash and keeps its recipe (BR26 and BR5 as before). Applied: BR36, BR5 and BR26 (one exception each), AC76–AC85, AB18, AB19, `api.md`, `data.md`, `flow.md`, `ui.md`.
- Decided without a question (ARC and SA): the default answer is "tidak" (the delete is hard and cannot be undone, so the safe answer is the default); the choice needs `production:recipe:write` (S01: the key of the data deleted); the request sends the `version` that the user saw (D12); no bulk Trash exists, so the choice is single only (Codebase findings); the item list response gains `recipe_line_count` so the dialog knows the recipe exists, and it is null for a user without `production:recipe:read`.
- Item docs that change (plan tasks, the item docs stay untouched in this launch): `docs/modules/item/api.md` (the DELETE query, the list and detail response field), `docs/modules/item/ui.md` (the "Hapus" confirmation), `docs/modules/item/flow.md` (the Trash transaction), and the item README BR9 (a note that Trash can delete the recipe).

Ready stop (the user answered; the orchestrator showed the two derived rules first):

- Ready question: "Ready untuk masuk design?" → A: "Ya" (user, 2026-11-30). The Definition of Ready holds.
- Split question: one slice or two? → A: "Pisah S3a-1 dan S3a-2" (user, 2026-11-30). Applied: Slices, Scope, the status "S3a-2" on BR27, AC45, AC54, AC55, AC71, AC72, AC75, AB13, AB17; `slices-todo.md` S3a-1 and S3a-2; ARC question 1 moves to S3a-2. S3a-1 is this branch and PR. S3a-2 gets a later branch and PR after S3a-1 merges to `staging`. AC65 now covers two quick edit sheets (S3a-1). AC74 (the existing Builder steps keep the recipe) and AC75 (Builder against sheet, S3a-2) are new.
- Derived rule 1: a recipe delete and an import also increment the FG item `version` without a check. → A: accepted ("Ya", user). Applied: BR33, AC68.
- Derived rule 2: a Builder save with the step "Resep" needs `production:recipe:write`. → A: accepted ("Ya", user); it moves to S3a-2. Applied: BR27, AC72, AB17.

Location change (user, 2026-11-30). The user asked twice why the recipe is not built by changing `/forecast/recipe` in place. The orchestrator showed the in-place cost (Non-goals, reasons 1–5). The user then said the BOM belongs under a Production menu ("harusnya BOM ini di menu /production (Produksi) yang memang sekarang belum ada") and approved: "Recipe item (BOM) dibangun sebagai module baru 'production' dengan menu grup baru 'Produksi' → 'Resep (BOM)' di /production/recipe. Recipe lama /forecast/recipe tidak disentuh, menunya jadi 'Resep (BOM) (Lama)' sampai S12. Key baru production:recipe:read/write, otomatis untuk role yang punya forecast:recipe:*." → "Setuju, bangun di /production". Applied: this document moved from `docs/modules/item/recipe/` to `docs/modules/production/recipe/`; the title; Owner modules; Non-goals; BR12, BR23, BR25; Codebase findings → The production domain (new); the Practice line on the BOM place; all routes and keys; `slices-todo.md` S3a, S3b, S8.

### Session 2026-12-07 (F1 discovery, SA)

Inputs decided by the user before discovery (brief and slices-todo §6; not asked again):
- The unit conversion of the item is the one path for unit calculations. A line unit is picked from it; it is not a new setting. → BR37, BR38.
- Three unit roles: stock = item unit, recipe = line unit (default the item unit), purchase = PO line unit (S4). → BR37; purchase out of scope.
- Cases that must work: KA in KT recipes, plastic shrink in PCS, a component without a conversion. → AC86–AC88, AC91, AC92.

Round 1 (AskUserQuestion, 2026-12-07):
- Q-F1-1: Store the value in the item unit as a column, or compute it on read? → A: compute on read. (user) → BR39.
- Q-F1-2: A conversion factor edit changes the value in the item unit at the next read. Accept? → A: accept. (user) → BR40, AC95.
- Q-F1-3: An item without a conversion changes its unit. What happens to a default line? → A: it follows the new unit, as today. (user) → BR37, AC94.
- Q-F1-4: Export columns? → A: `UNIT` and `QUANTITY RM UNIT`; the import ignores `QUANTITY RM UNIT`. (user) → BR44, BR45, AC99.

ASSUMPTION rows (defaults that apply unless the user changes them at the Ready stop):
- A-F1-1: two lines of one component may use different units (BR35 allows repeated lines). → BR42, AC97.
- A-F1-2: the guards BR46 and BR47 count the recipes of FG items in Trash too, because the item can come back from Trash with its recipe (BR26). → AC104.
- A-F1-3: a very small value can show as `0` in the item unit after rounding to 6 decimals (for example 0.000001 PCS KTP). The server keeps the exact value for the readers (BR39).
- A-F1-4: an import `UNIT` cell matches the unit name, trimmed and case-insensitive. → BR45, AC100.

### Session 2026-12-07 (F2 discovery, SA)

Inputs decided by the user before discovery (brief, slices-todo §6, BR27, BR33, BR35, F1; not asked again):
- BR27 as written, BR33 (Builder sends the version), BR35 (repeated component), F1 line units. → BR49–BR54.
- A bought FG item may have a recipe (BR31, user 2026-11-30), so the step also shows when "Rencanakan Pembelian" is on. Not asked.

Round 1 (AskUserQuestion, 2026-12-07):
- Q-F2-1: Run shape? → A: Pipeline with the F1 roster; the final roster is confirmed at the start bundle. (user)
- Q-F2-2: Where does the step "Resep" sit? → A: after Detail: Identitas, Detail, Resep, Pembelian, Tinjau. (user) → BR49.
- Q-F2-3: Which key does an inline new RM item need? → A: `item:rm:write` too. (user) → BR51, AC111, AB24.
- Q-F2-4: What does an emptied step mean in edit? → A: refused; a delete stays on the recipe screen or in Trash. (user) → BR50, AC110.

Round 2 (AskUserQuestion, 2026-12-07):
- Q-F2-5: The unit of an inline new RM line? → A: its item unit only; four fields stay. (user) → BR51, AC113.
- Q-F2-6: The step for a user without `production:recipe:write`? → A: hidden. (user) → BR49, AC108.
- Q-F2-7: The recipe section in Tinjau? → A: full lines with the value in the item unit. (user; asked again after a wrong click) → BR54, AC118.

ASSUMPTION rows (defaults that apply unless the user changes them at the Ready stop):
- A-F2-1: one Builder save increments the FG item version once, also with a recipe change. → BR53, AC117.
- A-F2-2: every written row stays traceable in the activity log (the item, the recipe, each new RM item). ARC sets the row shape at design (BR24).
- A-F2-3: the step has the recipe description field "Keterangan", as the quick edit sheet. → BR50, BR54.

Design session (AskUserQuestion, 2026-12-07):
- Q-F2-8: How does the editor create a new RM item in the step? → A: one row "Bahan baru" with the four fields in the row, from the button "Tambah Bahan Baru"; one new RM item is one row. (user) → ui.md → F2 delta.
- Q-F2-9 (found at the ARC self-review; reopens a rule): a NEW_LAUNCHING FG item cannot take a recipe (BR5). What does the step do? → A: the step is locked with a message; a body with `recipe` and NEW_LAUNCHING answers 422. (user) → BR55, AC119.
- Decided by ARC without a question: the atomic save mechanism (Answers of ARC, 1; flow.md → F2 delta); the activity log rows (A-F2-2: item row, one row per new RM item, one recipe row).

### Session 2026-12-22 (P0b discovery, SA)

- Q: Are "TIDAK BERSIFAT PERMANENT" lines additions or alternates? → A: Alternates (user)
- Q: Which option does planning count? → A: The main option only (user)
- Q: Where does the overfill apply? → A: Production and planning, one value per size (user)
- Q: How does the ERP treat alcohol? → A: Show the need, do not track it (user)
- Q: How is alcohol bought? → A: Outside the ERP (user). Applied: the draft rule that planning reads its stock as 0 is removed. BR70–BR72 and BR75–BR77 replace it
- Q: Does purchase planning show alcohol? → A: No, leave it out (user)
- Q: Which recipe list does the ERP load after the comparison? → A: The merged list (user)
- Q: Can an item become untracked while it still has stock? → A: Yes, allow it (user, PPIC request). This replaces the first answer "No, block it": a blocked item stays in RM Recommendation
- Q: Who can change the overfill? → A: Recipe editors (user)
- Q: Which recipe data starts production? → A: Compare the ERP and the sheet first, then decide (user)

Answers of the production team, passed on by the SA on 2026-12-22. They change recipe data only, not a rule:

- Q: SHR-HB per unit? → A: 1 for every product
- Q: Spray of ONL 120 ml, not doff? → A: Gold. December used black, so this is asked again
- Q: Bottle of a vial without a branded bottle? → A: GB-2L, the plain local bottle
- Q: Which 10 ml atomizer? → A: UNS A10M-R1955C, ROM A10M-R, ONL the engraved one or A10M-BL with a sticker when it runs out, CHA A10M-BL now and the engraved one next, HOL-EX A10M-LP now and the engraved one next. MOR is discontinued
- Q: Bottle of a display? → A: The display bottle. December used normal bottles for displays that are not testers, so this is asked again
- Q: Can one request use both the branded bottle and a plain bottle? → A: No. The local and the import plain bottles need different stickers. Note for P1: one request uses one option of a set
- Q: Oil ratios? → A: V2P-MRF 0.45, DW110E-SWE 0.35, DW110E-FEE 0.35
- Q: Hampers? → A: 15.5 ml for THE, 6.98 ml of oil for MRF PARFUM, 3 transporters for MRF. Applied: AC125
- Q: Are these products still made? → A: V2E-NO2 and V2P-NO2 never existed. A10M-MOR, A10M-ICO, and PP120P-CHA are discontinued. DW110E-FEE stops after one last run before February

## Ready

Ready: 2026-11-30, Mikael (SA) — the Definition of Ready holds (`feature-discovery` step 7). Scope of the first slice: S3a-1 (see Slices).

P0b Ready: 2026-12-22, Epheyy (SA) — the Definition of Ready holds (`feature-discovery` step 7). Next: ARC.

P0b: change after the Ready (2026-12-29, approved by the user with the Ready of the go-live plan): a note on 31 materials that ERP lacks ("Four more points"). P0b is live before the rehearsal (Go-live G7). No rule or example changed.

P0b SA hand-off (2026-12-22, holder Epheyy, SA executor Claude Code in this session):
- **Self-review SA:** 22 rules, each with one example or more. 26 examples and 6 abuse cases. Every coverage category is Clear or N/A. Every element on the screens names its data.
- **What changes for existing code:** BR58 changes the factor of BR8 for every reader of the recipe. P0b reverses the non-goal "alternate BOM" for components. The FG Builder must keep the alternate sets (BR74).
- **Not blocking the design:** The production team answered most recipe lines. 50 of 284 recipes still wait for one answer. 22 more are in doubt since 2026-12-23, because of the head sprayer. The answers decide the data load only.
- **First value in doubt:** the overfill of 10 ml and 2 ml in BR57. The oil issued for 10 ml orders has no overfill, and two 2 ml orders took more than planned. The production team confirms both before the migration. The rule does not change.
- **Check now:** the exported recipes still hold PB15-HS and HS-GMFK for 110 ml products. December recorded no use of them, but the sheet moved 25,500 of these parts to Gudang Produksi. If purchase planning reads these recipes today, it plans parts that production may not need. The production team must answer first.
- **Open for `ARC`:** where the overfill and the sets are stored, the import columns, how Forecast Discontinue treats a component that is only in an alternate, and the switch of BR70 while a Warehouse is frozen by a stock opname. The tier of the job is also open.

F1 Ready: 2026-12-07, user — the Definition of Ready holds (`feature-discovery` step 7). Tier: Full (user confirmed weak point 14). The ASSUMPTION rows A-F1-1 to A-F1-4 apply. Next: SA (`ui.md` delta of F1), then ARC.

F2 Ready: 2026-12-07, user — the Definition of Ready holds (`feature-discovery` step 7). Tier: Full (two tracks, an `@erp/shared` contract change, a write across the `item` and `production` features). The ASSUMPTION rows A-F2-1 to A-F2-3 apply. Next: SA (`ui.md` delta of F2), then ARC (Answers of ARC, question 1).

F2 SA hand-off (2026-12-07, holder Mikael, SA executor `claude:opus-5-5` in this session):
- Self-review part A (`feature-design` step 6): pass. Q-F2-1 to Q-F2-9 and A-F2-1 to A-F2-3 are in BR49–BR55 and `ui.md` → F2 delta. Every F2 BR has an AC; AC110–AC113, AC115, AC116, AC119 are negative cases. `ui.md` → F2 delta has the decisions table before its Elements table; every Elements row names its data; the permission matrix has two new rows without an empty cell.
- Open for `ARC`: the atomic save (question 1), the lock order with the supplier rows, the `SKU_TAKEN` path of a new line, the activity log rows. Answered in api.md, flow.md, data.md → F2 delta (ARC, same session).

F1 SA hand-off (2026-12-07, holder Mikael, SA executor `claude:opus-5-5` in this session):
- Self-review part A (`feature-design` step 6): pass. Q-F1-1 to Q-F1-4 and A-F1-1 to A-F1-4 are in BR37–BR48. Every F1 BR has an AC; AC90, AC91, AC96, AC101, AC103–AC106 are negative cases. `ui.md` → F1 delta has the decisions table before its Elements table; every Elements row names its data; the permission matrix does not change.
- No design question for the user: every open choice was technical (ARC).
- Open for `ARC`: the exact client preview of the item-unit value (where the fraction helper lives); the wire shape of `unit_options` and `quantity_in_item_unit`; the lock order of BR46 and BR47 against a recipe save (AB21, AB22); the import fingerprint with `UNIT`.

SA hand-off (2026-11-30, S3a-1, holder Mikael): `ui.md` written (screens of S3a-1 only; the Builder step of S3a-2 is designed when S3a-2 starts). Self-review part A (`feature-design` step 6): pass. Every user answer of the discovery rounds, the Ready stop, and the design session is in `Clarifications`. No business rule or term is invented: the design defaults are listed under "Applied without a question" in `Clarifications`, and `ui.md` names the three user decisions that break a rule (the combined cell "Produk" against DS-G02, the edit sheet with line items against DS-F04, the infinite list with its footer). Every AC is a route, contract, import, report, UI, or migration test, or a QA black-box case. Every S3a-1 screen has its flow entry and its `Elements` table, every `Elements` row names its data or action and its permission, the permission matrix has no empty cell, and the Screen design decisions table comes before the `Elements` tables. Open questions for ARC: the SA hand-off listed 16; ARC answered them in "Answers of ARC" below (item 1 belongs to S3a-2). `docs/DESIGN.md` is not an SA file: its two rows are in item 12. SA executor: claude:sonnet (Orca worker). Next: ARC.

## Open questions

None for the user. All questions of rounds 1–3 are answered, and no ASSUMPTION row is left.

### Answers of ARC to the open questions (S3a-1, 2026-11-30)

The questions came from the SA hand-off. ARC answers each one in the design docs. A row marked "plan" is a task for `feature-plan`, not a design choice. No question needed the user: each answer follows a rule, a precedent, or a decision the user already made.

| # | Question | Answer | Where |
|---|---|---|---|
| 1 | Atomic save of the FG Builder step across features | (F2, 2026-12-07) The recipe write steps move to `src/lib/recipe-write.ts`; the item create and edit call them in their own transaction with the new RM items. Advisory lock first, then supplier rows, then items. One version bump | flow.md → F2 delta |
| 2 | Item paths that must see the recipe | One helper `src/lib/recipe-usage.ts` for the three write paths of BR30; `EXISTS` and `NOT EXISTS` SQL plus the Restrict FKs for BR26; the permanent delete classifies the reason under the row lock | flow.md → Item write paths, Item delete paths |
| 3 | Production reads item data | Prisma and tagged SQL reads of `items`, `item_issuances`, `item_suppliers`, `suppliers`, `item_categories`; no service import | flow.md → Jobs and cross-module calls |
| 4 | Recipe write bumps the item `version` | A conditional `UPDATE items … WHERE id AND version` under the item row lock. The production service writes only `version` and `updated_by` on `items` | flow.md → Save |
| 5 | Tables, keys, constraints | `production_recipes`, `production_recipe_lines`, three CHECKs, three FKs | data.md |
| 6 | Cycle check | A recursive CTE under the advisory lock `PRODUCTION_RECIPE_GRAPH`; a preview check with the Replace reading; the execute re-checks | flow.md → Loop check, Import |
| 7 | Permission registry | A new group `production`, levels `view` and `manage`, the dependency, the web scope `production-recipe`, and the idempotent role grant in the table migration | api.md → Permission keys; data.md → Permission data migration |
| 8 | Import queue | A new queue `PRODUCTION_RECIPE_IMPORT`; the legacy queue stays | flow.md → Jobs |
| 9 | Sidebar, routes, guards, tests | FE work. The route guards use `requirePermission(production:recipe:read)` or `:write`. The tests that name the old entry are listed in ui.md → Sidebar. Plan | ui.md; plan |
| 10 | Error codes | `COMPONENT_USED_IN_RECIPE`, `ITEM_HAS_RECIPE`, `ITEM_IN_RECIPE`, `RECIPE_LOOP`, `INVALID_RECIPE_COMPONENT`, `STALE_VERSION` | api.md → Error cases |
| 12 | `docs/DESIGN.md` rows | Plan task: the Known Deviations row for DS-G02 on `/production/recipe`, the DS-F04 note for the edit sheet, and the DS-G01 note for the filter dialog when `feature/item-ui-revisions` has not merged | plan |
| 13 | Names of the wire contract | `:item_id` for the recipe and the component detail (the web route is `$item_id`; a SKU can hold a slash or a space, so the path uses the id); `category_id`, `size`, `status` as the item lists; the report columns of api.md. ui.md is aligned | api.md; ui.md |
| 14 | Import contract fields | `warning_rows`, per-row `status` and `warnings[]`, and `result.not_created_pair_only` | api.md → Import status |
| 15 | Reuse of legacy parts | The production feature has its own services and queries (FA03). It may import shared components (`DataTable`, `LoadMoreStatus`, `GenericReportActions`, `ConfirmDialog`, `mutation-outcome-notice`). The legacy recipe components are copied into `features/production/` and adapted, not imported, so the legacy folder can go away at S12. The component picker is new (it lists RM items and bought FG items). Plan | plan |
| 16 | Tier | S3a-1 is Full: a new module, a new contract, a migration, a worker, and edits in the item write paths. `start-feature` of the plan confirms it | plan |

### Open for the plan or for S3a-2

- S3a-2: ARC question 1 (the atomic save of the FG Builder step into the `production` tables).
- Plan: the DESIGN.md rows (answer 12), the test list of the sidebar change (answer 9), and the held-lock race tests for AB4, AB5, AB15, AB16, and AB19 (T07).
- Plan: the item doc deltas of the Trash choice (BR36): `docs/modules/item/api.md`, `ui.md`, `flow.md`, and the BR9 note of the item README. The item docs stay untouched until the plan.
- The Trash trap of the DESIGN review is answered by BR36 (user, 2026-11-30): the user chooses at the Trash time. An FG item that already sits in Trash with a kept recipe still needs the way out of ui.md: restore it, delete its recipe, move it to Trash again (BR5, BR26).
