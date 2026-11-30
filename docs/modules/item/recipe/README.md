# Item recipe (BOM)

Status: discovery, round 3 open (2026-11-30); slice S3a of the item master, branch `feature/item-recipe`
Owner modules: backend `apps/api/src/modules/application/item/` (extends the item module); contract `packages/shared/src/item/`; frontend `apps/web/src/features/item/`
Parent: [item module README](../README.md) (BR1–BR27, Target T1–T7). Slice list: [slices-todo.md](../slices-todo.md) → S3a
Pattern: [issuance/README.md](../issuance/README.md) (slice S1b: new data beside the old data, history by CSV)
Purchase data: [purchase/README.md](../purchase/README.md) (slice S2: the setting "Rencanakan Pembelian")
Plans: none yet

## Purpose

A recipe (BOM) lists the components that one FG needs, with a quantity per line. Today it exists only for `finish_goods` and `raw_materials` (`fg_recipes`, `fg_recipe_items`). Five readers depend on it.

Slice S3a adds the item recipe to the `item` module: an FG item has lines of component items with a quantity. A component is an RM item, or an FG item that is bought ("Rencanakan Pembelian" on). The slice reuses the rules, the screens, the import, and the export of the current recipe. The current recipe stays unchanged. Its data moves by CSV with the SKU as the key.

## Problem and impact

- **Problem.** Items have no recipe. RM Recommendation (S3b), Forecast FG (S8), Forecast Discontinue, and Prodev must read a recipe by item later. The current recipe has foreign keys to `finish_goods` and `raw_materials`, and items have no link to them (parent BR18). The only mapping key is the SKU (parent BR3, T6).
- **Who has it.** PPIC, who keep the recipes. Planners and Purchase staff, who read them through the forecasts later.
- **Outcome.** PPIC can create, edit, delete, import, export, and print the recipe of an FG item, on a screen that looks like the legacy "Resep (BOM)". The FG Builder creates the FG item, its recipe, and its new RM items in one save.
- **Success signal.** In staging, a user exports the recipes from the current screen, renames the two key headers (`FG CODE` to `FG SKU`, `RM BARCODE` to `RM SKU`), and imports the file into item recipes. The item recipes then show the same lines, quantities, and flags per SKU. SKUs without a matching item show as row errors, not as wrong links.
- **Non-goals.**
  - Changing the route of `forecast/recipe` to items. The user rejected it (2026-11-30). `FGRecipe.fg_id` points to `finish_goods` and `FGRecipeItem.rm_id` points to `raw_materials`. 19 non-test files read these tables: forecast (recipe, discontinue, RM planning, anchor group), prodev, inventory FG, and the seed. An in-place change breaks all of them at once.
  - Any change to the current recipe tables, screens, import, export, or readers (forecast, RM planning, discontinue, prodev, inventory FG).
  - Item stock, RM Recommendation on items (S3b), PO and QC on items (S4), Prodev on items (S9).
  - Real values for forecast, safety stock, opening FG stock, and RM stock on the item recipe screen. They come when Forecast FG (S8) and stock (S7) move to items. Until then the screen shows "belum tersedia", and it reads no old table (BR28; to confirm: Q11).
  - Versioning, effective dates, scrap or yield, a unit per line, alternate BOM, and phantom BOM. The current recipe has none of them, and the user chose reuse. The Practice lines below show that other ERP products have them.
  - A copy job or script from the current recipe. The user moves the data by CSV.
  - The two endpoints `GET /export/csv` and `GET /export/print` of the current recipe. No screen calls them (dead code, reported in the recipe-discontinue README).
  - The Prodev OPEN guard of the current recipe. It reads `finish_goods`, and items are not Prodev members (Codebase findings).
  - The column DESCRIPTION in the import, export, and print (BR21). The description stays in the editor and the detail.
- **Note for S3b (not an S3a rule).** A bought FG item needs no recipe line for itself. Its demand goes directly to RM Recommendation. This replaces the 1:1 pair line of the current recipe. D8 of `slices-todo.md` (usage of an FG item with the flag) decides the mechanism in S3b (user, 2026-11-30).
- **Affected modules and data.** New: item recipe inside `item`. Changed: the permission registry and roles (new keys), the sidebar, the item FG Builder (a recipe step), item permanent delete, Clean Trash, and retention, and the write paths that turn "Rencanakan Pembelian" off (BR30). Read only: `items`, item suppliers (component detail), and item issuance (history). No change to `fg_recipes`, `fg_recipe_items`, or their readers.

## Codebase findings

Discovery on `feature/item-recipe` (from `origin/main` a3a895b09), 2026-11-30. The development database `flamboyan` is read only. It is not production. It has no `items` table, so item counts are unknown there.

### Exists

- Exists: `FGRecipe` (`fg_recipes`, key `fg_id`, `description`, `updated_by`) and `FGRecipeItem` (`fg_recipe_items`: `rm_id`, `quantity Decimal(18,6)`, `use_size_calc`). There is no unique key on `(fg_id, rm_id)`. The FK from the recipe to the FG is `onDelete: Cascade`. The FK from a line to the RM is `onDelete: Restrict` (`apps/api/prisma/schema.prisma:694-723`).
- Exists: `Item` has `sku`, `type`, `status` (ACTIVE, NEW_LAUNCHING, DISCONTINUE), `size_id` (required for FG), `is_others`, `plan_purchase`, `version`, and a Trash column. It has no link to FG or RM (`docs/modules/item/data.md`; `schema.prisma:3789-3790`).
- Exists: `plan_purchase` ("Rencanakan Pembelian") is FG only and off by default. Turning it off is refused with 409 `ITEM_HAS_SUPPLIERS` while the FG item keeps supplier rows (purchase README BR1, BR6, implemented).
- Exists: four paths can turn `plan_purchase` off on an existing FG item. Each one needs the new component check (BR30):
  1. `PUT /api/app/item/fg/:id` → `updateItem` (`apps/api/src/modules/application/item/fg/fg.route.ts:97-107`; `shared/item.shared.ts:301-357`). It locks the item row, then checks the final state at step 4 (`item.shared.ts:323-329`, `assertPlanPurchaseAllowsRows` in `shared/item-supplier.shared.ts:81-88`).
  2. `PATCH /api/app/item/fg/plan-purchase`, the bulk set of S2 for 1 to 500 items (`fg.route.ts:49-59`; `bulkChangeItemPlanPurchase` in `shared/item-plan-purchase.shared.ts:37-60`). It locks the rows in id order and refuses the whole batch with 409 and the SKU list (`:20-32`).
  3. The FG item import, column `PLAN PURCHASE` = `FALSE` (`import/import-purchase.shared.ts:54-59`; write in `import/bulk/bulk.upsert.ts:174,211`). Today it gives a row error when supplier rows exist.
  4. The FG Builder saves through path 1 (edit) and `POST /api/app/item/fg` (create, setting off by default; no existing recipe to protect).
- Exists: item issuance for an FG item exists for a live FG item in any status. Item issuance for an RM item exists only while Others is on (issuance README BR3). A component RM item has Others off, so it has no issuance of its own.
- Exists: the recipe has no link to Google Sheets, no queue besides the import queue, and no Integration API route. A search of `apps/api/src/queues` and `apps/api/src/config` finds only `QUEUES.RECIPE_IMPORT` (`apps/api/src/config/queue.ts`).
- Exists: readers of `fg_recipe_items` outside the recipe module. They stay unchanged in S3a: `forecast/discontinue/discontinue.read.shared.ts`, `forecast/discontinue/material/material.service.ts`, `forecast/rm/anchor-group/anchor-group.read.shared.ts`, `forecast/rm/internal/rm-planning.{scope,source}.shared.ts`, `rm-forecast.{db,bom}.shared.ts`, `prodev/{recommendation,work-order,projection}`, `inventory/fg/fg.service.ts`, `inventory/fg/builder/builder.service.ts`, `inventory/shared/pair-rm.shared.ts`, and `prisma/seed.ts:364-388`.
- Exists: the list shows the BOM calculation per row only when the URL carries `start_month`, `start_year`, and `horizon`. The columns are "Sales", "Forecast", and "Safety Stock". The expanded row shows per line "BOM Qty", "Needs Buy", and "Safety Stock × BOM" (`apps/web/src/features/forecast/recipe/components/recipe-bom-columns.tsx:30-64`; `recipe-material-details.tsx:15-24`). Each cell has a "missing" label, for example "Belum ada Forecast" and "FG tidak memenuhi syarat".
- Exists: the history of one FG is its issuance summed over all channels, with zero for a month without rows (`recipe-bom.shared.ts:102-109,126-130`). The material detail page converts that history per line: `floor(history × quantity × size factor)` (`materials/materials.service.ts:89-107`; `lib/planning/recipe-bom.utils.ts:57-64`).
- Exists: the BOM sums every line of a recipe. It floors each line, then adds the results. Two lines of one component add up (`recipe-bom.utils.ts:57-64`).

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
| 7 | Duplicate RM lines stay separate rows. The BOM adds each line. The legacy builder refuses a repeated existing RM in one save | `recipe.service.ts:182`; `recipe-bom.utils.ts:57-64`; builder schema V4 | BR35 (Q12) |
| 8 | The quantity unit is the unit of the RM. A line has no unit of its own | `recipe-read.shared.ts:21-28` | BR7 |
| 9 | `use_size_calc` multiplies the need by the FG size. A missing size gives factor 0 | `apps/api/src/lib/planning/recipe-bom.utils.ts:11-20` | BR8 |
| 10 | The save locks the FG row `FOR UPDATE` and the RM rows `FOR SHARE`. The last save wins; there is no version check | `recipe.service.ts:166-185` | AB4, AB5, BR33 |
| 11 | Delete removes the recipe and its lines. It answers 404 when no recipe exists. It is a hard delete | `recipe.service.ts:219-236` | BR10 |
| 12 | A saved line whose RM is in Trash shows as `valid: false`. The next save refuses it until the user removes the line | `recipe.service.ts:40,57,182-184` | BR11 |
| 13 | An FG in an OPEN Prodev projection refuses recipe save, delete, and import (409 `PRODEV_OPEN_MEMBER`) | `internal/prodev-member.shared.ts:5-27`; `docs/modules/prodev/flow.md:104` | Non-goal |
| 14 | Keys: `forecast:recipe:read` (list, detail, export, report, material detail) and `forecast:recipe:write` (save, delete, lookup, import) | `recipe.route.ts:22-69`; `import.route.ts:10-13`; `permissions.ts:120-121` | BR12 |
| 15 | List: tabs "Sudah Ada Resep" and "Belum Ada Resep"; search over FG code, FG name, RM name, RM barcode; filters category, size, FG status; sort by FG code, FG name, update time; paged with the list window | `recipe-read.shared.ts:35-69`; `recipe.schema.ts:114-125`; `components/index.tsx:42-46` | BR13 |
| 16 | The row expands to its lines. The columns show the line count and the last update | `components/table/columns.tsx:9-58`; `recipe-read.shared.ts:30-31` | BR14 |
| 17 | Quick edit in a right side sheet: description, line list, add and remove line, flag per line. It also creates the first recipe of an FG in the tab "Belum Ada Resep" | `components/recipe-dialog.tsx:59-160`; `recipe-table.tsx` (row action "Buat resep") | BR32 |
| 18 | Table report (`POST /report/csv`, `/report/print`): column picker, scope all or selected, cap 50,000 emitted rows, read-only transaction, a changed selection answers 409 | `recipe.service.ts:261-293`; `recipe.route.ts:22-23` | BR15 |
| 19 | CSV text that starts with `=`, `+`, `-`, `@` gets the marker `'ERP-TEXT:`. The import removes it | `packages/shared/src/forecast/recipe/import/import.schema.ts:4-12` | BR15, BR18 |
| 20 | Import: preview, then execute in a BullMQ worker. Limits: 10 MiB, 50,000 rows. Required headers `FG CODE`, `DESCRIPTION`, `RM BARCODE`, `QUANTITY`, `USE SIZE CALC`. The parser checks only duplicate and required headers | `import-parse.shared.ts:6-7,44-52`; `import.schema.ts:26-32` | BR16, BR21 |
| 21 | The import groups rows by FG code. Any invalid row skips the whole FG group. The description must be equal in all rows of a group | `import.service.ts:99-130,150-191`; `bulk.upsert.ts:80-104` | BR17 (description rule removed; one exception: BR29) |
| 22 | Row checks: FG found and live, RM found, live, Others off, quantity digits with at most 6 decimals, flag exactly `TRUE` or `FALSE`, FG code at most 255 characters | `import.service.ts:62-75,87-95,134-148`; `import.schema.ts:41-53` | BR18 |
| 23 | Modes `replace` and `append`. Replace removes the old lines of valid groups and takes the CSV description. Append keeps old lines and the description of a populated recipe | `bulk.upsert.ts:119-142` | BR19 (description part removed) |
| 24 | One execute per preview session. A second execute returns the retained job. A different mode answers 409. A foreign session answers 404 | `import.service.ts:229-327` | BR20 |
| 25 | The worker saves groups in chunks of about 500 rows under an advisory lock and re-checks the FG and the RM under row locks | `bulk.upsert.ts:22-44,49-76,209-219` | BR16 |
| 26 | The activity log has one row for each save, delete, import preview, import execute, print, and CSV report | `recipe.controller.ts:43-70`; `import.controller.ts:10-30` | BR24 |
| 27 | The list calculates a BOM per row: history of 4 months, forecast, and safety stock. It reads forecast, FG safety stock, opening FG stock, and FG issuance | `recipe.service.ts:19-71`; `recipe-bom.shared.ts:61-183` | BR28 (same layout; data per the table above) |
| 28 | The material detail page (`/materials/:rm_slug`) adds RM stock, supplier, and price. Supplier and price need `inventory:rm:read` | `materials/materials.service.ts:23-139`; `apps/api/docs/application/forecast/recipe/README.md:26` | BR28; A7 |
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
- SKU collisions: 7 FG whose code equals the barcode of an unpaired RM, and whose own recipe uses that RM: the atomizers `A10M-CHA`, `A10M-GOR`, `A10M-HOL`, `A10M-HOL-EX`, `A10M-NO1`, `A10M-ONL`, `A10M-UNS`. Their file row has `FG CODE` = `RM BARCODE`, like a pair line. `A10M-HOL-EX` is NEW_LAUNCHING, so 6 of the 7 leave through the export. Correction to the round 2 report: `PB15-HS` (FG and RM share one name and one code, no pair) does not appear here, because no recipe line uses that RM.
- Duplicate `(FG, RM)` lines: 4 FG and 8 pairs (`HAM120E-MRF`, `HAM120P-MRF`, `HAME-THE`, `HAMP-THE`). Each pair is one fixed quantity plus one `use_size_calc` quantity, for example `HAME-THE` with `FO-ALK` 10.85 and 0.70 per size. The BOM adds both lines (inventory #7).
- Value shapes (L322): no FG code or RM barcode starts with `=`, `+`, `-`, `@`, or `'`, and none has edge spaces. The longest FG code has 15 characters. The SKU rule (parent BR4) accepts all of them.
- What cannot be checked: `flamboyan` has no `items` table. The clone `flamboyan_item_qa` has 6 QA items (3 FG, 2 with `plan_purchase` on). It holds no real item data. So the future `plan_purchase` value of the 7 colliding FG is unknown. It depends on what the user enters.

### Not found

- No path creates a recipe for an FG item. The item module has no recipe (L260 check: after S3a, PPIC creates it in the FG Builder step, in the quick edit sheet, or by import).
- No recipe of an item is read by any module (parent BR18).
- No document for versioning, scrap, or effective dates in the current recipe.

### Practice

Each source below is a search result summary read on 2026-11-30. Pages were not read in full. Facts can change with the product version.

- Practice: a BOM lists the components and the quantity of each. The unit of a line is limited to the unit category of the product. Odoo 18, "Bill of materials", <https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/basic_setup/bill_configuration.html>; unit rule in the source, <https://sources.debian.org/src/odoo/18.0.0%2Bdfsg-2/addons/mrp/models/mrp_bom.py>.
- Practice: scrap and yield are separate from the component quantity. Odoo records scrap as a by-product. ERPNext has a process loss percentage per secondary item since version 16. Sources: Odoo 18 page above; ERPNext "Production Scrap Management", <https://docs.frappe.io/erpnext/scrap-management.md>; ERPNext "Secondary items", <https://docs.frappe.io/erpnext/secondary-items.md>.
- Practice: versions and dates. SAP gives a BOM or a BOM item a valid-from date through a change number. The old state ends at 00:00 of that date. ERPNext marks one BOM as default, and a submitted BOM cannot be edited. Sources: SAP Library, "Validity Period", <https://help.sap.com/saphelp_470/helpdata/EN/ea/e9b7094c7211d189520000e829fbbd/content.htm>; ERPNext "Bill of Materials", <https://docs.frappe.io/erpnext/bill-of-materials>. The current ERP recipe has one editable recipe per FG with no date. This is the reuse baseline.
- Practice: circular reference. OpenERP and early Odoo reject a BOM line whose product equals the BOM product (message "BoM line product should not be same as BoM product"). An older bug report describes a recursion limit error when a BOM loops. A forum answer says Odoo 15 allows the own product again. ERPNext handles multi-level BOMs as a tree of sub-assemblies. Sources: Launchpad bug 1015679, <https://bugs.launchpad.net/bugs/1015679>; Launchpad bug 713221, <https://bugs.launchpad.net/bugs/713221>; Odoo forum "using same product in the bom of the the product", <https://www.odoo.com/forum/help-1/using-same-product-in-the-bom-of-the-the-product-201181>; ERPNext "Bill of Materials" above.
- Practice: inactive component. Odoo 18 warns when a product is archived while an active BOM uses it, and the BOM keeps it. Oracle E-Business Suite expects that an inactive item cannot be added to a BOM, but one already in the BOM stays. Sources: Odoo 18 `mrp/models/product.py`, <https://sources.debian.org/data/main/o/odoo/18.0.0%2Bdfsg-2/addons/mrp/models/product.py>; Oracle Support note 2045775.1, <https://support.oracle.com/knowledge/Oracle%20E-Business%20Suite/2045775_1.html> (title and summary only). BR11 follows it: keep the line, flag it, block new use. BR30 is stricter than Odoo: it blocks the change at the source (user, 2026-11-30).
- Practice: one product record that can be bought, made, or both. Source: Odoo 18 "Product type", <https://www.odoo.com/documentation/18.0/fr/applications/inventory_and_mrp/inventory/product_management/configure/type.html> (read 2026-11-26, as the parent README).
- Practice: keep the BOM of a discontinued item so planning can use up its components. Sources: see `docs/modules/forecast/recipe-discontinue/README.md` (SAP, Oracle PeopleSoft, Infor LN).
- Practice: replace a legacy part beside the new one, then move callers. Source: Martin Fowler, "Strangler Fig Application", <https://martinfowler.com/bliki/StranglerFigApplication.html> (as the parent README).

### Recommendation

Build the item recipe inside `item`, beside the current recipe. Copy the rules and the screens of the inventory above, and follow the SKU mapping of BR22 and BR29. Move no reader. Reason: the pattern of slices 1 and S1b, and zero blast radius on five modules.

The route-only change is correctly rejected. No cheaper way reaches the outcome.

## Weak points of the request

Each point has its evidence. The user decided the approach; these points do not reopen it.

1. **"An FG item has lines of RM items" did not fit 82 lines.** 77 pair lines and 5 `KEM-GIF` lines. Status: answered in round 1. A component is an RM item or a bought FG item (BR6); the pair line is skipped (BR29).
2. **The SKU match can link a line to the wrong good.** 7 FG codes equal the barcode of an unpaired RM that their own recipe uses. Status: answered in round 2 (Q7). An own-item line of an FG with the setting off is a row error. Residual risk: if the user turns the setting on for one of these 7 FG, its atomizer line is skipped with a warning. The warning names the SKU.
3. **A group with one bad row loses the whole recipe.** The import skips the whole FG group on any row error. Status: answered for the pair line only (BR29). Other row errors keep the rule (BR17).
4. **Two recipes drift apart.** Until S3b and S8 move the readers, PPIC can edit the current recipe (the forecast source) and the item recipe. Nothing reads the item recipe. Evidence: the readers list above; parent BR18. → BR23 (final re-import before the readers move).
5. **"Reuse the calculation" meets missing data.** Status: the user chose "Sama seperti Legacy Recipes (BOM)" in round 2. This replaces "history only" of round 1. Forecast, safety stock, and stock have no source on items. → point 12 and Q11.
6. **The Prodev guard does not carry over.** Status: accepted as a non-goal (BR5). Prodev still writes `fg_recipes` for `NEW_LAUNCHING` FG (9 in the dev data).
7. **The old behavior has two inconsistencies.** Status: answered (round 1, Q4: hide and reject). The two export endpoints with no caller stay a non-goal.
8. **The pair-line skip can swallow collision lines.** Status: answered by Q7 (see point 2).
9. **"A bought FG needs no recipe" meets 68 pair FG that hold other lines.** Status: answered (Q8A: a bought FG may have its own recipe).
10. **Two places edit a recipe.** The FG Builder step and the quick edit sheet can save the same recipe. Status: answered for the screens (Q10 option 2). The lost update between them is open. → Q15.
11. **The header DESCRIPTION conflicts with the parallel branch.** Status: answered (Q6). The recipe import follows `feature/item-ui-revisions` BR7.
12. **"Same as legacy" meets missing data.** The legacy columns "Forecast", "Safety Stock", "Needs Buy", and the stock on the detail page have no source on items. A bridge by SKU to the old tables is possible but the user did not ask for it. Empty cells can look like a fault. Evidence: the table "BOM data on items". → Q11.
13. **The block on turning the setting off spans four write paths.** The edit, the bulk set, the item import, and the FG Builder all write the setting. Each one needs the check. A race between a recipe save and a bulk set needs the row locks of D14. Evidence: Codebase findings (the four paths). → BR30, AB14, AB15.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| PPIC | See item recipes: list, detail, export, print, history, component detail | `item:recipe:read` | global master data | proposed — ASSUMPTION A1 |
| PPIC | Save and delete a recipe, look up components, import CSV | `item:recipe:write` | global master data | proposed — ASSUMPTION A1 |
| Master data editor | Create or edit an FG item with its recipe in the FG Builder | `item:fg:write` and `item:recipe:write` | global master data | proposed |
| Master data editor | Trash and delete items (unchanged keys) | `item:fg:delete`, `item:rm:delete` | global | exists |

`item:recipe:write` needs `item:recipe:read` (as `forecast:recipe:write` does in `permission-dependencies.ts:102`). A system position passes every check. Do not use it to show a 403 or a hidden control. Supplier and price on the component detail follow ASSUMPTION A7.

## Scope

In scope (S3a):
- The recipe of an FG item: description and ordered lines (component, quantity, flag).
- A recipe screen with the layout and columns of the legacy "Resep (BOM)": list, tabs, search, filters, quick edit sheet, delete, export, print, import CSV, and the material (component) detail page (BR28; to confirm: Q11).
- A recipe step in the item FG Builder, with inline creation of a new RM item (BR27).
- Data move by CSV from the current recipe export, with the SKU as the key.
- The permission keys `item:recipe:*` and their grant from the current keys.
- A menu entry beside the current "Resep (BOM)".
- Recipe checks in item permanent delete, Clean Trash, and retention (BR26), and in the write paths that turn the setting off (BR30).

Out of scope (S3a): see Problem and impact → Non-goals.

## Business rules

One rule per row. "Pending" rules wait for the user's answer in round 3.

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | An FG item has at most one item recipe: a description and an ordered list of lines. An RM item has none. | inventory #1; `schema.prisma:694`; parent BR1 | DB + service | planned |
| BR2 | A saved recipe has at least one line. An FG item without lines is "Belum Ada Resep". | inventory #2; `recipe-read.shared.ts:57-59` | contract + service | planned |
| BR3 | A line has a component, a quantity, and the flag "use size calc". Quantity: 0.000001 or more, below 1,000,000,000,000, at most 6 decimals. The flag defaults to off. | inventory #3 | contract | planned |
| BR4 | The description is optional, trimmed, and at most 500 characters. The editor and the detail show it. The import, the export, and the print do not carry it (BR21). | inventory #4; user, 2026-11-30 (Q6) | contract | planned |
| BR5 | A recipe belongs to a live FG item with the status ACTIVE or DISCONTINUE. An FG item in Trash takes no recipe change. An FG item with the status NEW_LAUNCHING is hidden in the list, the detail, and the export. A save for it answers 404. An import row for it is a row error, until Prodev moves to items (S9). | user, 2026-11-30 (Q4); `recipe-read.shared.ts:38-39`; D11 | service + import | planned |
| BR6 | A component is a live item with Others off. It is an RM item, or an FG item whose "Rencanakan Pembelian" is on. An FG item with the setting off cannot be a component. A component equal to the recipe's own FG item is refused. | user, 2026-11-30 (Q1 and follow-up); inventory #6, #30; Practice (circular reference); purchase README BR1 | service + import | planned (Others rule for an FG component: A5) |
| BR7 | The quantity of a line is in the unit of its component item. A line has no unit of its own. | inventory #8 | contract + UI | planned |
| BR8 | With the flag on, the need of a line is demand × quantity × the size of the FG item. The size of an FG item is required, so the factor is never missing. Example: demand 100, quantity 0.9, size 30 gives 2,700. | inventory #9; `data.md` CHECK `size_id IS NOT NULL` for FG | contract + DB | planned |
| BR9 | A save replaces the description and all lines in one atomic write. The FG item row is locked during the write. The activity log gets CREATE when the recipe had no lines, otherwise UPDATE. | inventory #1, #10, #26 | service | planned |
| BR10 | Delete removes the recipe and its lines. The FG item stays. A delete of a missing recipe answers 404. | inventory #11; ASSUMPTION A3 (hard delete, as today) | service | planned |
| BR11 | A saved line whose component is no longer eligible stays visible and is flagged "tidak valid" while the item is in that state. The states are: the component is in Trash, Others is on, or an FG component has the setting off. A save that still holds the line is refused until the user removes it. | user, 2026-11-30 (Q3); inventory #12; Practice (inactive component) | service + UI | planned |
| BR12 | `item:recipe:read` guards list, detail, export, print, and component detail. `item:recipe:write` guards save, delete, component lookup, and import. Every role that holds `forecast:recipe:<action>` also gets `item:recipe:<action>`. | inventory #14; parent BR15 and issuance BR15 (user, 2026-11-27); ASSUMPTION A1 | route + data migration | planned |
| BR13 | The list has two tabs ("Sudah Ada Resep", "Belum Ada Resep"). Search matches the FG SKU, the FG name, the component SKU, and the component name. Filters: category, size, status (ACTIVE, DISCONTINUE). Sort: FG SKU, FG name, last update (default: newest first; an FG item without recipe uses its own update time). The list is paged with the ADR 0013 window. An invalid URL value falls back to its default. | inventory #15; parent BR16, BR27 | API + UI | planned (list mode: Q13) |
| BR14 | A list row expands to its lines in saved order. The row shows the line count and the last update with its author. | inventory #16 | UI | planned |
| BR15 | Export CSV and print follow the table report: a column picker, scope all filtered rows or selected rows, at most 50,000 emitted rows, a read-only snapshot, and a 409 when the selection changed. The default CSV columns are `FG SKU`, `FG NAME`, `FG UNIT`, `RM SKU`, `RM NAME`, `RM UNIT`, `QUANTITY`, `USE SIZE CALC`, so an export file imports again. The column DESCRIPTION is in no export or print. Cells that start with a formula character are protected. | inventory #18, #19; parent BR11, BR25; user, 2026-11-30 (Q6) | report | planned |
| BR16 | Import runs as preview, then execute in the worker. The file limit is 10 MiB and 50,000 data rows. The worker writes in chunks and re-checks the FG item and the components under row locks. | inventory #20, #25 | import job | planned |
| BR17 | The import groups rows by FG SKU. One invalid row skips the whole group, except the pair line of BR29. A missing FG SKU, or one longer than 255 characters, is a row error outside any group. | inventory #21 | import preview + job | planned |
| BR18 | An import row is an error when: the FG SKU is unknown, belongs to an item that BR5 excludes, or is not an FG item; the component SKU is unknown or not eligible (BR6); the quantity is not digits with at most 6 decimals; or the flag is not exactly `TRUE` or `FALSE`. An own-item line is an error, except the pair line of BR29. | inventory #22; issuance BR9; user (Q1, Q4, Q7) | import | planned |
| BR19 | Import has two modes. Replace removes the old lines of every valid group. Append keeps the old lines and adds the file lines. An import never changes a description. | inventory #23; user, 2026-11-30 (Q6) | import job | planned |
| BR20 | One preview session has one effect. A second execute of the same session returns the same job. A different mode answers 409. Another user's session answers 404. | inventory #24, #32 | import service | planned |
| BR21 | The key columns of the import file are `FG SKU` and `RM SKU`. The column `RM SKU` means "component in the RM role". It also holds the SKU of a bought FG item. The required headers are `FG SKU`, `RM SKU`, `QUANTITY`, and `USE SIZE CALC`. The old headers `FG CODE` and `RM BARCODE` are not accepted. The columns `DESCRIPTION`, `FG NAME`, `FG UNIT`, `RM NAME`, and `RM UNIT` are accepted and ignored, so an old export and a new export both import. A file without a required header is refused as a whole. | user, 2026-11-30 (Q2, Q6); issuance BR8 (SKU only); `feature/item-ui-revisions` BR7; `import-parse.shared.ts:44-52` | contract + import | planned |
| BR22 | The current recipes move by CSV: the user exports from the current screen and imports into item recipes. A line maps by SKU: FG code to the FG item, RM barcode to the component item. A group whose SKU has no eligible item is skipped with a row error that names the SKU. The import creates no item. The FG items and their setting "Rencanakan Pembelian" exist before the recipe import. | user, 2026-11-30 (Q7); issuance BR19 (same pattern) | SOP + import | planned |
| BR23 | No existing module reads or writes the item recipe in S3a. The current recipe, its screens, and its readers keep their behavior. The current recipe stays the source for the forecasts until S3b and S8. Before the readers move, the user imports the current export again in Replace mode. The current menu is relabeled "Resep (BOM) (Lama)" during the transition. | user, 2026-11-30; parent BR18; issuance BR16 and BR19; ASSUMPTION A4 | tests of those modules + SOP | planned |
| BR24 | Every save, delete, import preview, import execute, print, and CSV report writes the activity log. | inventory #26; AGENTS.md → Backend rules | controller | planned |
| BR25 | The sidebar shows a new recipe menu for a user with `item:recipe:read`, beside the relabeled current menu. | parent BR13; issuance BR16; ASSUMPTION A4 | UI | planned |
| BR26 | Trash is allowed for an item that has a recipe or is a component. Hapus Permanen, Clean Trash, and retention skip such an item. Clean Trash reports how many items it skipped. A recipe stays with its FG item until the user deletes the recipe. | user, 2026-11-30 (Q3, option 1); issuance BR13; D11 "unreferenced rows" (`rules.md:119`) | service + job + DB FK | planned |
| BR27 | The item FG Builder has an optional step "Resep" in create and edit. The step picks components by BR6 and can create a new RM item inline. The inline RM item has the fields SKU, Nama, Kategori, and Satuan only. Supplier rows and the other RM fields go through the RM form. The FG item, the recipe, and the new RM items save together in one atomic write. Any error saves nothing. A repeated new RM name in one save is refused, as in the legacy builder. A repeated component follows BR35. | user, 2026-11-30 (Q5, Q10); parent Clarifications round 4; `builder.service.ts:150-225`; builder schema V4, V5 | UI + service | planned |
| BR28 | The recipe screen has the same layout and columns as the legacy "Resep (BOM)", including the material (component) detail page. "Sales" comes from item issuance: the FG item issuance over all channels for the 4 months before the anchor month, with 0 for a month without rows. Columns whose data does not exist on items ("Forecast", "Safety Stock", "Needs Buy", "Safety Stock × BOM", and the stock of the detail page) show "belum tersedia". They read no old table. The detail page shows supplier, price, currency, and category from item suppliers (S2) and item categories. | user, 2026-11-30 ("Sama seperti Legacy Recipes (BOM)", replaces "Sebagian: kolom histori dulu"); table "BOM data on items" | API + UI | pending Q11 (interpretation) |
| BR29 | In an import file, an own-item line (`FG SKU` = `RM SKU`) is skipped with a warning only when that FG item has "Rencanakan Pembelian" on. Otherwise it is a row error that names the SKU. The warning names the SKU too. The other lines of that recipe still import. A recipe that has no other line is not created. The import result reports how many recipes it did not create for that reason. This is the only row problem that does not skip the group. | user, 2026-11-30 ("Dilewati + peringatan"; Q7 option 1); Data (77 pair lines, 9 pair-only recipes, 7 collisions) | import preview + job | planned |
| BR30 | Turning "Rencanakan Pembelian" off on an FG item that is a component of any live recipe is refused with 409 until the lines are removed. The reply names the FG items whose recipes use it. A live recipe is the recipe of an FG item that is not in Trash (ASSUMPTION A6). The rule holds on all write paths: the item edit, the bulk set (all or nothing, with the SKUs of the blocking items), the item import (row error), and the FG Builder. The check runs under the item row lock. | user, 2026-11-30 (Q8B: "Ditolak 409 selama dipakai"); purchase README BR6, BR10; issuance BR13 | service | planned |
| BR31 | A bought FG item (setting on) may have a recipe of its own. | user, 2026-11-30 (Q8A: "Boleh"); Data (68 pair FG hold another line) | service | planned |
| BR32 | The recipe screen has a quick edit sheet, as the legacy `recipe-dialog.tsx`: the description and the lines. It also creates the first recipe of an FG item from the tab "Belum Ada Resep". It saves as BR9. | user, 2026-11-30 (Q10, option 2); inventory #17 | UI | planned |
| BR33 | The FG Builder step and the quick edit sheet can save the same recipe. A stale save is refused. The way to detect it is open. | user, 2026-11-30 (Q10); parent AB6, D12 | service | pending Q15 |
| BR34 | A recipe has no loop. A bought FG item that has a recipe can be a component, so a chain of recipes can return to its start. The depth of the check is open. | Practice (circular reference); user (Q8A) | service + import | pending Q14 |
| BR35 | Two lines of the same component in one recipe: allowed or not. The BOM adds each line, floored per line. | inventory #7; Data (8 pairs in 4 FG) | contract + service | pending Q12 |

## Acceptance criteria

Examples use these items. FG items: `GOR-30` (size 30, ACTIVE), `MYS-50` (DISCONTINUE), `NEW-01` (NEW_LAUNCHING), `KEM-GIF` (gift card, ACTIVE, "Rencanakan Pembelian" on), `KTB-GOR` (ACTIVE, setting on), `FG-X` (ACTIVE, setting off), `A10M-GOR` (ACTIVE, setting off), `GS15-B` (ACTIVE). RM items: `FO-AAA` (unit ML), `BTL-30` (unit PCS), `KA-0.4MM` (unit LBR), `ATM-10` (Others on), `OLD-01` (in Trash).

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR9, BR24 | Given `GOR-30` with no recipe, when a user with `item:recipe:write` saves the lines `FO-AAA` 0.9 (flag on) and `BTL-30` 1, then the recipe has 2 lines in this order, the row shows 2 lines, and one activity row CREATE exists | `/item/recipe` | route test |
| AC2 | BR9, BR24 | Given that recipe, when the user saves only `FO-AAA` 1.2, then the recipe has 1 line, `BTL-30` is gone, and one activity row UPDATE exists | `/item/recipe` | route test |
| AC3 | BR2 | Given `GOR-30`, when a save has no line, then the API answers 422 `VALIDATION_ERROR` with the message "Resep minimal punya 1 bahan baku", and no recipe changes | `/item/recipe` | contract + route test |
| AC4 | BR3 | Given `GOR-30`, when the quantity is 0.000001, then the save succeeds. With 0.0000001, 0, 1,000,000,000,000, or the string "1", the API answers 422 | `/item/recipe` | contract test |
| AC5 | BR3 | Given a line without the flag, when it is saved, then the flag is stored off | `/item/recipe` | route test |
| AC6 | BR4 | Given a description of 500 characters, when it is saved in the editor, then it succeeds and the detail shows it. With 501 characters the API answers 422 | `/item/recipe` | contract + route test |
| AC7 | BR5 | Given `GOR-30` in Trash, when a user saves a recipe for it, then the API answers 404 and no recipe exists | API | route test |
| AC8 | BR6 | Given `GOR-30`, when a save holds `ATM-10` (Others on), `OLD-01` (Trash), or the unknown SKU `ZZ-1`, then the API answers 400 "Satu atau lebih bahan baku tidak ditemukan atau tidak valid" and no line changes | `/item/recipe` | route test |
| AC9 | BR6 | Given `GS15-B` and the bought FG item `KEM-GIF`, when a user saves `KEM-GIF` 1 as a line of `GS15-B`, then the save succeeds. When the user saves `GS15-B` as a line of `GS15-B`, then the save is refused with the 400 of AC8 | `/item/recipe` | route test |
| AC10 | BR7 | Given the line `FO-AAA` 0.9, when the list expands the row, then the line shows the unit "ML" of `FO-AAA` | `/item/recipe` | UI test |
| AC11 | BR8 | Given `GOR-30` (size 30) and the line `FO-AAA` 0.9 with the flag on, when the recipe is read and exported, then the line shows the flag on and the CSV cell `TRUE`. The need for demand 100 is 100 × 0.9 × 30 = 2,700, as a documented rule | `/item/recipe` | route + export test |
| AC12 | BR10 | Given the recipe of `GOR-30`, when a user with `item:recipe:write` deletes it, then the recipe and its lines are gone, `GOR-30` stays and shows in "Belum Ada Resep". A second delete answers 404 | `/item/recipe` | route test |
| AC13 | BR11 | Given `GOR-30` with `FO-AAA` and `BTL-30`, when `FO-AAA` moves to Trash and a user opens the recipe, then the `FO-AAA` line shows "tidak valid". A save that holds it answers 400. After the user removes the line, the save succeeds | `/item/recipe` | route + UI test |
| AC14 | BR12 | Given a user with `item:recipe:read` only, when they save a recipe, then the API answers 403. The list answers 200. Without a token every item recipe route answers 401 | API | route test |
| AC15 | BR12 | Given role "PPIC" with `forecast:recipe:read` and no other recipe key, when the slice is deployed, then the role has `item:recipe:read` and no other new key | - | migration test |
| AC16 | BR13 | Given `GOR-30` with a recipe and `MYS-50` without one, when a user opens the two tabs, then `GOR-30` shows in "Sudah Ada Resep" and `MYS-50` in "Belum Ada Resep" | `/item/recipe` | route + UI test |
| AC17 | BR13 | Given `GOR-30` with the line `FO-AAA`, when the list searches `FO-A`, then `GOR-30` shows. A search of `ZZZ` shows no row | `/item/recipe` | route test |
| AC18 | BR13 | Given 30 recipes, when the list opens with 25 rows per page, then page 2 shows 5 rows. The URL `?page=abc` opens page 1 | `/item/recipe` | route + UI test (list mode: Q13) |
| AC19 | BR13 | Given `GOR-30` saved today and `MYS-50` saved last week, when the list opens with the default sort, then `GOR-30` is first | `/item/recipe` | route test |
| AC20 | BR14 | Given a recipe with `FO-AAA` then `BTL-30`, when the user expands the row, then the lines show in this order | `/item/recipe` | UI test |
| AC21 | BR15 | Given 2 recipes with 2 and 3 lines, when a user exports the CSV with the default columns, then the file has 5 data rows and the headers of BR15, without DESCRIPTION. When the same file is previewed, then it shows 2 valid groups and no error | `/item/recipe` | export + import test |
| AC22 | BR15, BR21 | Given the print and CSV column picker, then it has no DESCRIPTION. Given an old export file with the header `DESCRIPTION` and the headers `FG SKU` and `RM SKU`, when the preview runs, then the column is ignored and the preview has no header error | `/item/recipe/import` | report + import test |
| AC23 | BR15 | Given a print of 2 selected recipes, when one of them is deleted before the request, then the API answers 409 and the user selects again. An export that would emit 50,001 rows answers 400 | `/item/recipe` | route test |
| AC24 | BR16 | Given a valid file of 3 groups, when the user previews and executes it, then the result shows 3 created groups and the recipes exist | `/item/recipe/import` | import test |
| AC25 | BR16 | Given a file of 10 MiB plus 1 byte, when it is uploaded, then the API answers 413. A file with 50,001 data rows answers 413. A file without the header `QUANTITY` answers 400 "Header wajib 'QUANTITY' tidak ditemukan" | `/item/recipe/import` | import test |
| AC26 | BR19, BR21 | Given `GOR-30` with the description "Lama", when a Replace import holds rows of `GOR-30` with different `DESCRIPTION` cells, then the cells are ignored, the group is valid, and the description stays "Lama" | `/item/recipe/import` | import test |
| AC27 | BR17 | Given a group `GOR-30` with one valid row and one row with the quantity `1.5.5`, when the user executes, then `GOR-30` is skipped as a whole and a valid group `MYS-50` is applied | `/item/recipe/import` | import test |
| AC28 | BR18 | Given rows with an unknown FG SKU, an RM item as the FG SKU, `GOR-30` in Trash, an unknown component, a component with Others on, the quantity `1,5`, and the flag `YA`, when the preview runs, then each row has its own error | `/item/recipe/import` | import test |
| AC29 | BR19 | Given `GOR-30` with the lines `FO-AAA` and `BTL-30` and the description "Lama", when a Replace import holds the line `ATM-20` (an RM item), then `GOR-30` has only `ATM-20`, the description stays "Lama", and the result says "replaced". For an FG item without lines, the result says "created" | `/item/recipe/import` | import test |
| AC30 | BR19 | Given the same recipe, when an Append import holds `ATM-20`, then `GOR-30` has `FO-AAA`, `BTL-30`, `ATM-20` in this order, and the description stays | `/item/recipe/import` | import test |
| AC31 | BR20 | Given an executed session, when the same user executes the same session again, then the API returns the same job and no line is added. With another mode the API answers 409. A second user answers 404 | `/item/recipe/import` | import test |
| AC32 | BR21 | Given a file with the old header `FG CODE` or `RM BARCODE`, when the preview runs, then the whole file is refused with a header error that names `FG SKU` or `RM SKU` | `/item/recipe/import` | import test |
| AC33 | BR22 | Given a current export of 3 recipes, the two key headers renamed to `FG SKU` and `RM SKU`, and an item for each SKU, when the user imports it in Replace mode, then each item recipe has the lines, quantities, and flags of the file | `/item/recipe/import` | import test + QA black box |
| AC34 | BR22 | Given one file row with the component SKU `X-99` and no item `X-99`, when the user executes, then that FG group is skipped with a row error that names `X-99`, the other groups apply, and no item is created | `/item/recipe/import` | import test |
| AC35 | BR29, BR31 | Given the bought FG item `KTB-GOR` and a file with the rows (FG SKU, RM SKU, QUANTITY, USE SIZE CALC) `KTB-GOR,KTB-GOR,1,FALSE` and `KTB-GOR,KA-0.4MM,0.006944,TRUE`, when the preview runs, then the first row shows a warning that names `KTB-GOR` and the group stays valid. After execute, `KTB-GOR` has one line, `KA-0.4MM` 0.006944 with the flag on | `/item/recipe/import` | import test |
| AC36 | BR6, BR22 | Given the good `A10M-GOR` that exists as the FG item `A10M-GOR` (setting off) and as the RM item `A10M-GOR-RM`, and a file row of `GOR-30` with the component `A10M-GOR` (the atomizer in the old file), when the preview runs, then the row is an error: an FG item with the setting off cannot be a component | `/item/recipe/import` | import test |
| AC37 | BR23 | Given `GOR-30` with an item recipe, when a user saves the item recipe, then the current recipe of the same FG (table `fg_recipes`) does not change | API | route test |
| AC38 | BR23 | Given the API and web test suites of every existing module, when they run after S3a, then they pass without a change to those modules' code | - | full `bun run --cwd apps/api test` |
| AC39 | BR24 | Given one successful save, delete, import preview, import execute, print, and CSV report, when each finishes, then the activity log has exactly one row per action | - | route test |
| AC40 | BR25 | Given a user with `item:recipe:read`, when the sidebar renders, then it shows the new recipe menu and the current menu as "Resep (BOM) (Lama)" | sidebar | UI test |
| AC41 | BR26 | Given `GOR-30` in Trash with a recipe, when a user with `item:fg:delete` deletes it permanently, then the API answers 409 and the item stays in Trash with its recipe | `/item/fg` (tab Sampah) | route test |
| AC42 | BR26 | Given the RM item `FO-AAA` in Trash that is a component, and `OLD-02` in Trash with no use, when Clean Trash runs, then `OLD-02` is gone, `FO-AAA` stays, and the result reports 1 skipped. The retention job does not archive `FO-AAA` | `/item/rm` (tab Sampah) | route + job test |
| AC43 | BR5 | Given `NEW-01` (NEW_LAUNCHING), when a user opens the list or the detail, then `NEW-01` does not show and the detail answers 404. A save for `NEW-01` answers 404. An import row for `NEW-01` is a row error | `/item/recipe` | route + import test |
| AC44 | BR5 | Given `MYS-50` (DISCONTINUE) without a recipe, when a user saves a recipe, then the save succeeds. The status filter "Discontinue" lists it | `/item/recipe` | route + UI test |
| AC45 | BR27 | Given the item FG Builder in edit mode for `GOR-30`, when the editor fills the step "Resep" and saves, then the recipe equals the result of AC1. A save without the step keeps the recipe | `/item/fg` (FG Builder panel) | UI + route test |
| AC46 | BR6 | Given the FG item `FG-X` with the setting off, when a user saves `FG-X` as a line of `GS15-B`, then the API answers the 400 of AC8 and no line changes | `/item/recipe` | route test |
| AC47 | BR29 | Given a file whose only row for `KEM-GIF` is the pair line `KEM-GIF,KEM-GIF` (setting on), when the user executes, then no recipe is created for `KEM-GIF` and the result reports 1 recipe not created because it had only the pair line | `/item/recipe/import` | import test |
| AC48 | BR29 | Given the FG item `A10M-GOR` with the setting off and a file row `A10M-GOR,A10M-GOR` (the atomizer line of the old file), when the preview runs, then the row is an error that names `A10M-GOR`, and the whole group is skipped. With the setting on, the same row is skipped with a warning | `/item/recipe/import` | import test |
| AC49 | BR28 | Given the anchor month 2026-11 and `GOR-30` with issuance 120 (2026-07), 90 (2026-08), 100 (2026-09), 110 (2026-10) over several channels, when a user opens the list with the BOM period, then the column "Sales" shows 120, 90, 100, 110 for those months | `/item/recipe` | route + UI test |
| AC50 | BR28 | Given `GOR-30` with issuance only in 2026-10 (110), when the list opens with the BOM period, then 2026-07, 2026-08, and 2026-09 show 0 and 2026-10 shows 110 | `/item/recipe` | route test |
| AC51 | BR28 | Given the expanded row of `GOR-30` with the line `FO-AAA` 0.9 (flag on), when the BOM period is set, then "BOM Qty" shows 0.9 with "× ukuran FG", and "Needs Buy" and "Safety Stock × BOM" show "belum tersedia" | `/item/recipe` | UI test (pending Q11) |
| AC52 | BR28 | Given old forecast rows for the FG `GOR-30` in the current tables, when the item list opens with the BOM period, then "Forecast" and "Safety Stock" show "belum tersedia". The item list does not read the old tables | `/item/recipe` | route + UI test (pending Q11) |
| AC53 | BR28 | Given `MYS-50` (DISCONTINUE) with a recipe, when the list opens with the BOM period, then its calculated cells show "FG tidak memenuhi syarat", as the current screen does | `/item/recipe` | route test (pending A8) |
| AC54 | BR27 | Given the FG Builder create of the new FG `NEW-FG-1`, and in the step "Resep" a new RM item (SKU `BTL-NEW`, Nama "BOTOL BARU", Kategori "Botol", Satuan PCS) with quantity 1, when the editor saves, then the FG item, the RM item `BTL-NEW`, and the recipe exist together | `/item/fg` (FG Builder panel) | route + UI test |
| AC55 | BR27 | Given the same save but the new RM SKU is `FO-AAA`, which exists, when the editor saves, then the save is refused with a field error on the RM SKU, and no FG item, no RM item, and no recipe exists | `/item/fg` (FG Builder panel) | route test |
| AC56 | BR30 | Given the bought FG item `KEM-GIF` that is a line of the live recipes of `GS15-B` and four other gift sets, when an editor edits `KEM-GIF` with the setting off, then the API answers 409, the item keeps the setting on, and the reply names the 5 gift sets | `/item/fg` | route test |
| AC57 | BR31 | Given the bought FG item `KTB-GOR` (setting on), when a user saves a recipe with `KA-0.4MM` 0.006944 and the flag on, then the save succeeds | `/item/recipe` | route test |
| AC58 | BR30 | Given `KEM-GIF` (component), `KTB-GOR`, and `FG-Y` (both setting on, not components), when an editor runs the bulk set "Rencanakan Pembelian" off on the 3, then the API answers 409, all 3 keep the setting on, and the reply lists `KEM-GIF` | `/item/fg` | route test |
| AC59 | BR30 | Given a file of the FG item import with the row `KEM-GIF` and `PLAN PURCHASE` = `FALSE`, when the preview runs, then the row is an error and `KEM-GIF` keeps the setting | `/item/fg/import` | import test |
| AC60 | BR30 | Given the 5 gift sets, when an editor removes the `KEM-GIF` line from each recipe, then the edit of `KEM-GIF` with the setting off succeeds | `/item/fg` | route test |
| AC61 | BR30 | Given `KEM-GIF` used only by the recipe of `GS15-B`, and `GS15-B` in Trash, when an editor turns the setting off, then the edit succeeds. After the restore of `GS15-B`, the `KEM-GIF` line shows "tidak valid" | `/item/fg` | route test (ASSUMPTION A6) |
| AC62 | BR28 | Given the component detail of `FO-AAA` with a preferred supplier row (PT Kaca Jaya, price 2500.5, IDR), when a user opens it, then it shows the FG items that use `FO-AAA`, their history from item issuance, and the supplier, price, and currency. The stock shows "belum tersedia" | `/item/recipe/materials/$sku` | route + UI test (pending Q11) |
| AC63 | BR35 | Given `GOR-30` (size 30) and the lines `FO-ALK` 10.85 (flag off) and `FO-ALK` 0.70 (flag on), when a user saves them, then the save follows the answer to Q12. For demand 100 the BOM need is 1,085 + 2,100 = 3,185 | `/item/recipe` | route test (pending Q12) |
| AC64 | BR34 | Given the bought FG items `KEM-GIF` and `KTB-GOR` where the recipe of `KEM-GIF` holds `KTB-GOR`, when a user saves `KEM-GIF` as a line of `KTB-GOR`, then the save follows the answer to Q14 | `/item/recipe` | route test (pending Q14) |
| AC65 | BR33 | Given the recipe of `GOR-30` open in the FG Builder and in the quick edit sheet, when the sheet saves first and the Builder saves second with the old state, then the second save follows the answer to Q15 | `/item/fg`, `/item/recipe` | route test (pending Q15) |

QA scope: report needed: black box AC1–AC65, white box BR1–BR35.

## Abuse cases

The module touches imports, exports, and permissions. It touches no money and no stock.

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Tampered line | A client sends a negative quantity, a quantity with 7 decimals, or the flag as a string | 422 `VALIDATION_ERROR`; no line changes | BR3, H02 | contract + route test | planned |
| AB2 | Formula in CSV | An item name, a SKU, or a cell starts with `=` | The export protects it; the SKU rule refuses it at create, also for the inline RM of the builder | BR15, BR21, BR27, export-csv | export test | planned |
| AB3 | Import double execute | The same session is executed twice, or twice in parallel | One effect; the second call returns the same job | BR20, S11 | import test | planned |
| AB4 | Parallel saves | Two saves of the same recipe run at once (the Builder and the sheet, or two sheets) | The FG item lock serializes them; the recipe holds one complete list, never a mix. The stale one follows BR33 | BR9, BR33, D12, D14 | race test | planned |
| AB5 | Component to Trash during a save | A save of a line that uses `FO-AAA` runs while `FO-AAA` moves to Trash | The save locks the component `FOR SHARE` and re-reads `deleted_at`. Either the save is refused, or the Trash waits. No line points to a trashed component after the commit | BR6, BR11, L354 | race test | planned |
| AB6 | Foreign import session | User B sends the `import_id` of user A | 404; no detail of A | BR20 | import test | planned |
| AB7 | Oversized input | A file over 10 MiB, over 50,000 rows, or an export over 50,000 emitted rows | 413 for the upload; 400 for the export | BR15, BR16, S06, S18 | import + export test | planned |
| AB8 | No permission | A token without the key calls a read or write route | 403; without a token 401 | BR12, S01 | route test | planned |
| AB9 | Wrong component | A client sends the FG item as its own component, an FG item with the setting off, or an item in Trash | 400; no line | BR6, BR18 | route + import test | planned |
| AB10 | History loss | A user deletes an item that has a recipe or is a component, or retention runs on it | 409 for one delete; Clean Trash and retention skip it. No line is lost | BR26, D11 | route + job test | planned |
| AB11 | Collision line swallowed | An old row with `FG CODE` = `RM BARCODE` of two different goods is read as a pair line | The row is an error while the FG item has the setting off. With the setting on it is skipped with a warning that names the SKU | BR29 | import test | planned |
| AB12 | Data without access | A user with `item:recipe:read` but without `item:rm:read` or the supplier keys opens the component detail | The history shows. Supplier and price are hidden, as the current screen hides them without `inventory:rm:read` | BR28, A7, S01 | route test | planned (A7) |
| AB13 | Partial builder save | A builder save has a new RM item with an SKU that exists, or a recipe line that fails BR6 | Nothing is saved: no FG item, no RM item, no recipe | BR27 | route test | planned |
| AB14 | Bulk off on many FG items | An editor runs the bulk set "Rencanakan Pembelian" off on 500 FG items, and one of them is a component of a live recipe | 409 for the whole batch. All 500 keep the setting on. The reply names the blocking items | BR30 | route test | planned |
| AB15 | Setting off by import or race | A FG item import sets `PLAN PURCHASE` = `FALSE` on a component. Or a recipe save that adds the component runs while a bulk off runs | The import row is an error. In the race, the row locks of D14 let one side win: never a live recipe with a component whose setting is off | BR30, D14 | import + race test | planned |
| AB16 | Recipe loop | A save or an import row closes a loop between bought FG items | Follows Q14. No loop is stored | BR34 | route + import test | pending Q14 |

## SOP decisions

None yet. `feature-design` fills this section (D11 for the recipe delete, D12 for the lost update, D14 for the locks).

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-11-30 (approach and answers); Problem and impact |
| C2 | Actors, permissions, scope | Partial | keys `item:recipe:*` by the pattern of issuance BR15 (ASSUMPTION A1); access to supplier and price A7 |
| C3 | Scope and non-goals | Partial | builder step, quick sheet, and "same as legacy" decided (Q5, Q10, Q9); the interpretation of the empty columns waits for Q11 |
| C4 | Rules and examples | Partial | BR1–BR35 with AC1–AC65; BR28, BR33, BR34, BR35 wait for Q11, Q15, Q14, Q12 |
| C5 | Data, lifecycle, delete strategy | Clear | item delete handling (Q3, BR26); recipe delete hard (A3); the setting off under a recipe (BR30); 7 collisions and 9 pair-only recipes handled (BR29) |
| C6 | States and transitions | Clear | FG item statuses (Q4, BR5); the setting on and off under a recipe (BR30, BR31); "tidak valid" states (BR11) |
| C7 | UX flow and list mode | Partial | layout of the legacy screen (inventory #15–#17, BR28, BR32); list mode Q13 |
| C8 | Edge, failure, and abuse cases | Partial | AB1–AB16; the loop depth (Q14), the stale save across two editors (Q15), duplicate lines (Q12) |
| C9 | Integrations and background work | Clear | import queue and worker (inventory #20, #25); no sheet sync, no Integration API (Codebase findings) |
| C10 | Non-functional, privacy, compliance | Clear | limits 10 MiB, 50,000 rows, export cap 50,000 (inventory #18, #20); activity log (BR24); no personal data |
| C11 | Impact on modules and the contract | Clear | new item paths; the three item FG write paths of BR30; permission registry, sidebar, item delete paths, builder step; 19 reader files stay unchanged (Codebase findings) |
| C12 | Terminology | Clear | `RM SKU` means "component in the RM role" (user, Q6); "bought FG item" = setting "Rencanakan Pembelian" on; `docs/product-context.md` gets the terms in design |
| C13 | Completion signal | Partial | AC33 and AC38; the AC marked "pending" wait for Q11–Q15 and A8 |

## Clarifications

### Session 2026-11-30

Round 1 (the user answered; the orchestrator confirmed each interpretation):

- Q1: Which types may be a component, and what is the own-item pair line? → A: "kita sudah hapus fitur fg-rm pasangan sehingga FG yang bisa dibeli itu tidak perlu recipes tapi langsung masuk Forecast RM/Recommendation" (user). Interpretation (confirmed): the pair feature is gone, so a bought FG item needs no recipe line for itself. Its demand goes directly to RM Recommendation in S3b. That is S3b scope: it is a note for S3b and D8, not an S3a rule. Applied: Problem and impact → Note for S3b; BR29.
- Q1 follow-up: the 5 gift sets that use `KEM-GIF`. → A: "if FG itu bisa dibeli, dia bisa dijadikan items recipes dari FG lain jadi memang sebenernya FG yang bisa di beli ini nantinya akan memiliki peran RM" (user). Interpretation (confirmed): a component is an RM item, or an FG item whose "Rencanakan Pembelian" (`items.plan_purchase`, slice S2) is on. An FG item with the setting off cannot be a component (400 on save, row error on import). A line whose component is the recipe's own FG item is refused. Applied: BR6, BR18, AC8, AC9, AC36, AC46, AB9; Actors table.
- Q1 follow-up: what to do with the pair lines in an old export? → A: "Dilewati + peringatan" (user). Interpretation (confirmed): the 77 pair lines (FG X, RM X) are skipped with a warning. The other lines of the recipe still import. The 9 recipes that hold only pair lines are not created. The import result reports their count. This replaces "the whole FG group fails on one bad row" for this one case. Other row errors keep it. Applied: BR17, BR18, BR29, AC35, AC47. Narrowed by Q7 (round 2).
- Q2: Names of the import key headers? → A: "Atau kita jadikan FG SKU dan RM SKU?" (user). Interpretation (confirmed): the headers are `FG SKU` and `RM SKU`; `QUANTITY` and `USE SIZE CALC` stay. Applied: BR21, AC32, AC33, Success signal.
- Q3: Recipes and item Trash, delete, retention? → A: option 1 (user). Interpretation (confirmed): Trash is allowed. The line shows "tidak valid" while the item is in Trash. Hapus Permanen, Clean Trash, and retention skip an item that has a recipe or is a component. Clean Trash reports the skipped count. Applied: BR11, BR26, AC41, AC42, AB10.
- Q4: `NEW_LAUNCHING` FG items? → A: option 1 (user). Interpretation (confirmed): hide `NEW_LAUNCHING` FG items in the list, the detail, and the export. Reject a save (404) and an import row (row error) until Prodev moves to items (S9). Applied: BR5, BR13, AC43, Problem and impact (non-goals).
- BOM calculation (was ASSUMPTION A2): → A: "Sebagian: kolom histori dulu" (user). Replaced by the round 2 answer of Q9 below.
- Q5: Recipe step in the FG Builder? → A: "Harusnya FG nantinya hanya ada 1 form Create dan Edit yang dimana legacy FG ada Create Lengkap jadi sudah di pastikan Recipes dan RM nantinya akan sekaligus di create" (user). Interpretation (confirmed): the item FG Builder, already the only create and edit form of an FG item, gets a step "Resep". In that step the user picks existing components, and can create a new RM item inline, like the legacy builder mode NEW. FG create, recipe, and new RM items save together. Applied: BR27, AC45, AC54, AC55, AB13, Scope.

Round 2 (the user answered; the orchestrator confirmed each interpretation):

- Q6: Header of the component column, and the column DESCRIPTION? → A: option 1 (user). Interpretation (confirmed): the headers are `FG SKU` and `RM SKU`. `RM SKU` means "component in the RM role" and also holds the SKU of a bought FG item (`KEM-GIF`). DESCRIPTION leaves the template, the export, and the print. An old file with that header is accepted and the column is ignored. The description stays in the editor and the detail. This aligns with `feature/item-ui-revisions` BR7. Applied: BR4, BR15, BR17 (description rule removed), BR19, BR21, AC21, AC22, AC26, AC29, Non-goals.
- Q7: Guard for the own-item skip? → A: option 1 (user). Interpretation (confirmed): an own-item line (`FG SKU` = `RM SKU`) is skipped with a warning only when that FG item has the setting on. Otherwise it is a row error that names the SKU. The FG items and their setting exist before the recipe import. Applied: BR22, BR29, AC35, AC36, AC48, AB11, Weak points 2 and 8.
- Q8A: May a bought FG item have a recipe of its own? → A: "Boleh" (user, after examples `KTB-GOR` and `KEM-GIF`). Interpretation (confirmed): a bought FG item may have its own recipe. `KTB-GOR` keeps the line `KA-0.4MM` after its own-item line is skipped. Applied: BR31, AC35, AC57. The data correction: `KA-0.4MM` is 0.006944 with the flag on, not 0.01 (Data).
- Q8B: What if the setting is turned off on `KEM-GIF`, which is a component of `GS15-*`? → A: "Ditolak 409 selama dipakai" (user). Interpretation (confirmed): turning the setting off on an FG item that is a component of any live recipe is refused with 409 until the lines are removed (pattern of purchase README BR6 and issuance BR13). Applied: BR30, BR11, AC56, AC58–AC61, AB14, AB15, Codebase findings (the four write paths), Weak point 13.
- Q9: What does the BOM part of the screen show? → A: "Sama seperti Legacy Recipes (BOM)" (user). This replaces the round 1 answer "Sebagian: kolom histori dulu". Working interpretation (to confirm as Q11): the same layout and columns as the legacy screen, including the material detail page. Columns without data on items show "belum tersedia" and read no old table. "Sales" comes from item issuance. The detail page shows supplier and price from item suppliers. Applied: BR28 (pending), Non-goals, Scope, AC49–AC53, AC62, Weak points 5 and 12.
- Q10: FG Builder step details and the role of the recipe screen? → A: option 2 (user). Interpretation (confirmed): the FG Builder step "Resep" is optional. It creates and edits the recipe, with inline new RM items (SKU, Nama, Kategori, Satuan only; supplier rows go through the RM form). The recipe screen keeps a quick edit sheet like the legacy `recipe-dialog.tsx`. Two places edit a recipe. Applied: BR27, BR32, BR33 (pending), AC45, AC54, AC65, Weak point 10.
- Data review by the orchestrator (`flamboyan`, read only, 2026-11-30). Applied: Codebase findings → Data. Correction: `PB15-HS` is no collision (no recipe line uses that RM); 7 collisions, not 8.

## Ready

Not written. Round 3 is open.

## Open questions

Round 3 (to the user, at most 5, ordered by impact):

- Q11 — Confirm "Sama seperti Legacy Recipes (BOM)": the empty columns and the detail page — owner: user, blocks: BR28, AC51, AC52, AC62
- Q12 — Two lines of the same component in one recipe (fixed + per size) — owner: user, blocks: BR35, BR27, AC63
- Q13 — List loading mode of the recipe list — owner: user, blocks: BR13, AC18
- Q14 — Loop check between bought FG items that have recipes — owner: user, blocks: BR34, AC64, AB16
- Q15 — Stale save when two places edit a recipe — owner: user, blocks: BR33, AC65

ASSUMPTION rows (each needs a quick confirmation, or the user says "cukup" at the Ready stop):

- ASSUMPTION A1 — Keys `item:recipe:read` and `item:recipe:write`, granted by migration from `forecast:recipe:*`. Source: issuance BR14, BR15.
- ASSUMPTION A3 — Delete of a recipe is a hard delete, as today (`recipe.service.ts:229`). The recipe is child data of the FG item, with no Trash of its own.
- ASSUMPTION A4 — The old menu is relabeled "Resep (BOM) (Lama)", and the new menu sits beside it. The new screen is "Resep (BOM)". Source: issuance BR16.
- ASSUMPTION A5 — The rule "Others off" applies to an FG component too. Source: the current rule for an RM component (`recipe.service.ts:179`). [Guessing] for FG.
- ASSUMPTION A6 — A live recipe (BR30) is the recipe of an FG item that is not in Trash. A recipe of an FG item in Trash does not block the setting off. After the restore, the line shows "tidak valid" (BR11). [Guessing]
- ASSUMPTION A7 — The history and "Sales" need only `item:recipe:read`. Supplier and price on the component detail also need the read key of the component type (`item:rm:read` or `item:fg:read`), and obey the supplier keys of purchase BR8. Source: the current screen (`apps/api/docs/application/forecast/recipe/README.md:26`; `materials.service.ts:38-43`). [Guessing] for the FG component.
- ASSUMPTION A8 — The calculated cells show "FG tidak memenuhi syarat" for an FG item that is not ACTIVE, as the current BOM does (`BOM_ELIGIBLE_FG_STATUSES`; recipe-discontinue BR4).
