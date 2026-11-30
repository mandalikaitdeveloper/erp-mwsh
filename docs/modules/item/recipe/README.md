# Item recipe (BOM)

Status: discovery, round 2 open (2026-11-30); slice S3a of the item master, branch `feature/item-recipe`
Owner modules: backend `apps/api/src/modules/application/item/` (extends the item module); contract `packages/shared/src/item/`; frontend `apps/web/src/features/item/`
Parent: [item module README](../README.md) (BR1–BR27, Target T1–T7). Slice list: [slices-todo.md](../slices-todo.md) → S3a
Pattern: [issuance/README.md](../issuance/README.md) (slice S1b: new data beside the old data, history by CSV)
Purchase data: [purchase/README.md](../purchase/README.md) (slice S2: the setting "Rencanakan Pembelian")
Plans: none yet

## Purpose

A recipe (BOM) lists the components that one FG needs, with a quantity per line. Today it exists only for `finish_goods` and `raw_materials` (`fg_recipes`, `fg_recipe_items`). Five readers depend on it.

Slice S3a adds the item recipe to the `item` module: an FG item has lines of component items with a quantity. A component is an RM item, or an FG item that is bought ("Rencanakan Pembelian" on). The slice reuses the rules, the editor, the import, and the export of the current recipe. The current recipe stays unchanged. Its data moves by CSV with the SKU as the key.

## Problem and impact

- **Problem.** Items have no recipe. RM Recommendation (S3b), Forecast FG (S8), Forecast Discontinue, and Prodev must read a recipe by item later. The current recipe has foreign keys to `finish_goods` and `raw_materials`, and items have no link to them (parent BR18). The only mapping key is the SKU (parent BR3, T6).
- **Who has it.** PPIC, who keep the recipes. Planners and Purchase staff, who read them through the forecasts later.
- **Outcome.** PPIC can create, edit, delete, import, export, and print the recipe of an FG item. They see the sales history of the FG item beside it. The FG Builder creates the FG item, its recipe, and its new RM items in one save.
- **Success signal.** In staging, a user exports the recipes from the current screen, renames the two key headers (`FG CODE` to `FG SKU`, `RM BARCODE` to `RM SKU`), and imports the file into item recipes. The item recipes then show the same lines, quantities, and flags per SKU. SKUs without a matching item show as row errors, not as wrong links.
- **Non-goals.**
  - Changing the route of `forecast/recipe` to items. The user rejected it (2026-11-30). `FGRecipe.fg_id` points to `finish_goods` and `FGRecipeItem.rm_id` points to `raw_materials`. 19 non-test files read these tables: forecast (recipe, discontinue, RM planning, anchor group), prodev, inventory FG, and the seed. An in-place change breaks all of them at once.
  - Any change to the current recipe tables, screens, import, export, or readers (forecast, RM planning, discontinue, prodev, inventory FG).
  - Item stock, RM Recommendation on items (S3b), PO and QC on items (S4), Prodev on items (S9).
  - The forecast, safety stock, and stock columns of the BOM calculation. They come when Forecast FG (S8) and stock (S7) move to items. S3a shows the sales history only (BR28).
  - Versioning, effective dates, scrap or yield, a unit per line, alternate BOM, and phantom BOM. The current recipe has none of them, and the user chose reuse. The Practice lines below show that other ERP products have them.
  - A copy job or script from the current recipe. The user moves the data by CSV.
  - The two endpoints `GET /export/csv` and `GET /export/print` of the current recipe. No screen calls them (dead code, reported in the recipe-discontinue README).
  - The Prodev OPEN guard of the current recipe. It reads `finish_goods`, and items are not Prodev members (Codebase findings).
- **Note for S3b (not an S3a rule).** A bought FG item needs no recipe line for itself. Its demand goes directly to RM Recommendation. This replaces the 1:1 pair line of the current recipe. D8 of `slices-todo.md` (usage of an FG item with the flag) decides the mechanism in S3b (user, 2026-11-30).
- **Affected modules and data.** New: item recipe inside `item`. Changed: the permission registry and roles (new keys), the sidebar, the item FG Builder (a recipe step), and item permanent delete, Clean Trash, and retention. Read only: `items`, item suppliers (setting only), and item issuance (history columns). No change to `fg_recipes`, `fg_recipe_items`, or their readers.

## Codebase findings

Discovery on `feature/item-recipe` (from `origin/main` a3a895b09), 2026-11-30. The development database `flamboyan` is read only. It is not production. It has no `items` table, so item counts are unknown there.

### Exists

- Exists: `FGRecipe` (`fg_recipes`, key `fg_id`, `description`, `updated_by`) and `FGRecipeItem` (`fg_recipe_items`: `rm_id`, `quantity Decimal(18,6)`, `use_size_calc`). There is no unique key on `(fg_id, rm_id)`. The FK from the recipe to the FG is `onDelete: Cascade`. The FK from a line to the RM is `onDelete: Restrict` (`apps/api/prisma/schema.prisma:694-723`).
- Exists: `Item` has `sku`, `type`, `status` (ACTIVE, NEW_LAUNCHING, DISCONTINUE), `size_id` (required for FG), `is_others`, `plan_purchase`, `version`, and a Trash column. It has no link to FG or RM (`docs/modules/item/data.md`; `schema.prisma:3789-3790`).
- Exists: `plan_purchase` ("Rencanakan Pembelian") is FG only and off by default. An edit that turns it off is refused while the FG item keeps supplier rows (purchase README BR1, BR6, implemented).
- Exists: item issuance for an FG item exists for a live FG item in any status. Item issuance for an RM item exists only while Others is on (issuance README BR3). A recipe component RM item has Others off, so it has no issuance of its own.
- Exists: the recipe has no link to Google Sheets, no queue besides the import queue, and no Integration API route. A search of `apps/api/src/queues` and `apps/api/src/config` finds only `QUEUES.RECIPE_IMPORT` (`apps/api/src/config/queue.ts`).
- Exists: readers of `fg_recipe_items` outside the recipe module. They stay unchanged in S3a: `forecast/discontinue/discontinue.read.shared.ts`, `forecast/discontinue/material/material.service.ts`, `forecast/rm/anchor-group/anchor-group.read.shared.ts`, `forecast/rm/internal/rm-planning.{scope,source}.shared.ts`, `rm-forecast.{db,bom}.shared.ts`, `prodev/{recommendation,work-order,projection}`, `inventory/fg/fg.service.ts`, `inventory/fg/builder/builder.service.ts`, `inventory/shared/pair-rm.shared.ts`, and `prisma/seed.ts:364-388`.
- Exists: the list shows the BOM calculation per row only when the URL carries `start_month`, `start_year`, and `horizon`. The columns are "Sales" (FG sales of the 4 months before the anchor month), "Forecast", and "Safety Stock". The expanded row shows per line "BOM Qty", "Needs Buy" (forecast × line), and "Safety Stock × BOM". It has no per-line history (`apps/web/src/features/forecast/recipe/components/recipe-bom-columns.tsx:30-64`; `recipe-material-details.tsx:15-24`).
- Exists: the history of one FG is its issuance summed over all channels, with zero for a month without rows (`recipe-bom.shared.ts:102-109,126-130`). The material detail page converts that history per line: `floor(history × quantity × size factor)` (`materials/materials.service.ts:89-107`; `lib/planning/recipe-bom.utils.ts:57-64`).

### Inventory of the current recipe (L327)

Each behavior of the current recipe from code, and where it goes in S3a.

| # | Current behavior | Evidence | Goes to |
|---|---|---|---|
| 1 | One recipe per FG: `description` plus ordered lines. A save replaces all lines in one transaction | `recipe.service.ts:159-214` | BR1, BR9 |
| 2 | A save needs at least one line (`Resep minimal punya 1 bahan baku`) | `packages/shared/src/forecast/recipe/recipe.schema.ts:20-21` | BR2 |
| 3 | Line: `rm_slug`, `quantity` (0.000001 up to below 1 trillion, at most 6 decimals), `use_size_calc` (default off) | `recipe.schema.ts:9-16` | BR3 |
| 4 | Description: trimmed, at most 500 characters, optional | `recipe.schema.ts:19` | BR4 |
| 5 | The FG must be live. Detail and list hide `NEW_LAUNCHING`. Save, delete, and import do not check the status | `recipe.service.ts:152,167-172`; `recipe-read.shared.ts:38-39`; `import.service.ts:136` | BR5 (Q4: hide and reject) |
| 6 | A component is a live RM with Others off. A trashed or Others RM gives 400 `Satu atau lebih bahan baku tidak ditemukan atau tidak valid` | `recipe.service.ts:177-184`; lookup `recipe.service.ts:243-250` | BR6 (Q1) |
| 7 | Duplicate RM lines stay separate rows. The forecast floors each line, then sums. The legacy builder refuses a repeated existing RM in one save | `recipe.service.ts:182`; `apps/api/docs/application/forecast/recipe/README.md:7,569`; builder schema V4 | Open question O3 |
| 8 | The quantity unit is the unit of the RM. A line has no unit of its own | `recipe-read.shared.ts:21-28` | BR7 |
| 9 | `use_size_calc` multiplies the need by the FG size. A missing size gives factor 0 | `apps/api/src/lib/planning/recipe-bom.utils.ts:11-20` | BR8 |
| 10 | The save locks the FG row `FOR UPDATE` and the RM rows `FOR SHARE`. The last save wins; there is no version check | `recipe.service.ts:166-185` | AB4, AB5, O5 |
| 11 | Delete removes the recipe and its lines. It answers 404 when no recipe exists. It is a hard delete | `recipe.service.ts:219-236` | BR10 |
| 12 | A saved line whose RM is in Trash shows as `valid: false`. The next save refuses it until the user removes the line | `recipe.service.ts:40,57,182-184` | BR11 |
| 13 | An FG in an OPEN Prodev projection refuses recipe save, delete, and import (409 `PRODEV_OPEN_MEMBER`) | `internal/prodev-member.shared.ts:5-27`; `docs/modules/prodev/flow.md:104` | Non-goal |
| 14 | Keys: `forecast:recipe:read` (list, detail, export, report, material detail) and `forecast:recipe:write` (save, delete, lookup, import) | `recipe.route.ts:22-69`; `import.route.ts:10-13`; `permissions.ts:120-121` | BR12 |
| 15 | List: tabs "Sudah Ada Resep" and "Belum Ada Resep"; search over FG code, FG name, RM name, RM barcode; filters category, size, FG status; sort by FG code, FG name, update time; paged with the list window | `recipe-read.shared.ts:35-69`; `recipe.schema.ts:114-125`; `components/index.tsx:42-46` | BR13 |
| 16 | The row expands to its lines. The columns show the line count and the last update | `components/table/columns.tsx:9-58`; `recipe-read.shared.ts:30-31` | BR14 |
| 17 | Edit in a right side sheet: description, line list, add and remove line, flag per line | `components/recipe-dialog.tsx:59-160` | BR9 (screen in `ui.md`); Q10 |
| 18 | Table report (`POST /report/csv`, `/report/print`): column picker, scope all or selected, cap 50,000 emitted rows, read-only transaction, a changed selection answers 409 | `recipe.service.ts:261-293`; `recipe.route.ts:22-23` | BR15 |
| 19 | CSV text that starts with `=`, `+`, `-`, `@` gets the marker `'ERP-TEXT:`. The import removes it | `packages/shared/src/forecast/recipe/import/import.schema.ts:4-12` | BR15, BR18 |
| 20 | Import: preview, then execute in a BullMQ worker. Limits: 10 MiB, 50,000 rows. Required headers `FG CODE`, `DESCRIPTION`, `RM BARCODE`, `QUANTITY`, `USE SIZE CALC` | `import-parse.shared.ts:6-7,44-46`; `import.schema.ts:26-32` | BR16, BR21 |
| 21 | The import groups rows by FG code. Any invalid row skips the whole FG group. The description must be equal in all rows of a group | `import.service.ts:99-130,150-191`; `bulk.upsert.ts:80-104` | BR17 (one exception: BR29) |
| 22 | Row checks: FG found and live, RM found, live, Others off, quantity digits with at most 6 decimals, flag exactly `TRUE` or `FALSE`, FG code at most 255 characters | `import.service.ts:62-75,87-95,134-148`; `import.schema.ts:41-53` | BR18 |
| 23 | Modes `replace` and `append`. Replace removes the old lines of valid groups and takes the CSV description. Append keeps old lines and the description of a populated recipe | `bulk.upsert.ts:119-142` | BR19 |
| 24 | One execute per preview session. A second execute returns the retained job. A different mode answers 409. A foreign session answers 404 | `import.service.ts:229-327` | BR20 |
| 25 | The worker saves groups in chunks of about 500 rows under an advisory lock and re-checks the FG and the RM under row locks | `bulk.upsert.ts:22-44,49-76,209-219` | BR16 |
| 26 | The activity log has one row for each save, delete, import preview, import execute, print, and CSV report | `recipe.controller.ts:43-70`; `import.controller.ts:10-30` | BR24 |
| 27 | The list calculates a BOM per row: history of 4 months, forecast, and safety stock. It reads forecast, FG safety stock, opening FG stock, and FG issuance | `recipe.service.ts:19-71`; `recipe-bom.shared.ts:61-183` | BR28 (history only); the rest is a non-goal |
| 28 | The material detail page (`/materials/:rm_slug`) adds RM stock, supplier, and price | `materials/materials.service.ts:23-139` | Open question O9 |
| 29 | The legacy FG Builder creates a recipe, and it can create a new RM inline (name, unit, barcode, category, min stock, z value, suppliers). It refuses a repeated existing RM and a repeated new RM name. The recipe is optional, but a present recipe needs one line | `inventory/fg/builder/builder.service.ts:150-225`; `packages/shared/src/inventory/fg/builder/builder.schema.ts:83-105` | BR27 (Q10) |
| 30 | A paired RM has a recipe line in its own FG (1:1). The FG delete refuses while another recipe uses a paired RM | `inventory/shared/pair-rm.shared.ts:81-91`; `inventory/fg/fg.service.ts:602-606` | BR29 |
| 31 | Seeds fill `fg_recipes` from a fixture | `prisma/seed.ts:364-388` | Non-goal |
| 32 | No unique key stops a duplicate recipe import; the preview marker and the job id stop it | `import.service.ts:229-247` | BR20 |

### Data (development database `flamboyan`, read only, 2026-11-30)

- 255 recipes, 1,282 lines, 386 lines with `use_size_calc` on, 8 `(FG, RM)` pairs that repeat. No empty recipe, no trashed FG or RM in a recipe, no Others RM in a recipe. No recipe has a description (0 of 255).
- Recipes by FG status: 183 ACTIVE, 63 DISCONTINUE, 9 NEW_LAUNCHING. The current export hides NEW_LAUNCHING, so 246 recipes (1,228 lines) can leave through the export.
- 77 lines join a paired RM to its own FG (the pair line). The RM barcode equals the FG code, so after the move both SKUs are the same item. 9 recipes hold only the pair line. The other 68 pair FG also hold other lines.
- 5 lines join the paired RM `KEM-GIF` (Gift Card) to the gift sets `GS15-B`, `GS15-B5`, `GS15-P`, `GS15-W`, `GS15-W5`. `KEM-GIF` is also an FG. In the target it is one bought FG item and a component (Q1 answer).
- Collisions: a query for an FG code that equals the barcode of an unpaired RM returns 8 rows. 7 are atomizer goods (`A10M-CHA`, `A10M-GOR`, `A10M-HOL`, `A10M-HOL-EX`, `A10M-NO1`, `A10M-ONL`, `A10M-UNS`). Each FG uses that atomizer RM in its own recipe, so its file row has `FG CODE` = `RM BARCODE`, like a pair line. The 8th row is `PB15-HS`, where the FG and the RM share one name. The parent README counts 7. None of the 8 FG has a paired RM.
- Value shapes (L322): no FG code or RM barcode starts with `=`, `+`, `-`, `@`, or `'`, and none has edge spaces. The longest FG code has 15 characters. The SKU rule (parent BR4) accepts all of them.
- What cannot be checked: `flamboyan` has no `items` table. The clone `flamboyan_item_qa` has 6 QA items (3 FG, 2 with `plan_purchase` on). It holds no real item data. So the future `plan_purchase` value of the 8 colliding FG is unknown. It depends on what the user enters.

### Not found

- No path creates a recipe for an FG item. The item module has no recipe (L260 check: after S3a, PPIC creates it in the FG Builder step or by import; the recipe screen role is Q10).
- No recipe of an item is read by any module (parent BR18).
- No document for versioning, scrap, or effective dates in the current recipe.

### Practice

Each source below is a search result summary read on 2026-11-30. Pages were not read in full. Facts can change with the product version.

- Practice: a BOM lists the components and the quantity of each. The unit of a line is limited to the unit category of the product. Odoo 18, "Bill of materials", <https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/basic_setup/bill_configuration.html>; unit rule in the source, <https://sources.debian.org/src/odoo/18.0.0%2Bdfsg-2/addons/mrp/models/mrp_bom.py>.
- Practice: scrap and yield are separate from the component quantity. Odoo records scrap as a by-product. ERPNext has a process loss percentage per secondary item since version 16. Sources: Odoo 18 page above; ERPNext "Production Scrap Management", <https://docs.frappe.io/erpnext/scrap-management.md>; ERPNext "Secondary items", <https://docs.frappe.io/erpnext/secondary-items.md>.
- Practice: versions and dates. SAP gives a BOM or a BOM item a valid-from date through a change number. The old state ends at 00:00 of that date. ERPNext marks one BOM as default, and a submitted BOM cannot be edited. Sources: SAP Library, "Validity Period", <https://help.sap.com/saphelp_470/helpdata/EN/ea/e9b7094c7211d189520000e829fbbd/content.htm>; ERPNext "Bill of Materials", <https://docs.frappe.io/erpnext/bill-of-materials>. The current ERP recipe has one editable recipe per FG with no date. This is the reuse baseline.
- Practice: circular reference. OpenERP and early Odoo reject a BOM line whose product equals the BOM product (message "BoM line product should not be same as BoM product"). A forum answer says Odoo 15 allows it again. ERPNext handles multi-level BOMs as a tree of sub-assemblies. Sources: Launchpad bug 1015679, <https://bugs.launchpad.net/bugs/1015679>; Odoo forum "using same product in the bom of the the product", <https://www.odoo.com/forum/help-1/using-same-product-in-the-bom-of-the-the-product-201181>; ERPNext "Bill of Materials" above. The own-item rule of BR6 follows this practice.
- Practice: inactive component. Odoo 18 warns when a product is archived while an active BOM uses it, and the BOM keeps it. Oracle E-Business Suite expects that an inactive item cannot be added to a BOM, but one already in the BOM stays. Sources: Odoo 18 `mrp/models/product.py`, <https://sources.debian.org/data/main/o/odoo/18.0.0%2Bdfsg-2/addons/mrp/models/product.py>; Oracle Support note 2045775.1, <https://support.oracle.com/knowledge/Oracle%20E-Business%20Suite/2045775_1.html> (title and summary only). This matches BR11: keep the line, flag it, block new use.
- Practice: one product record that can be bought, made, or both. Source: Odoo 18 "Product type", <https://www.odoo.com/documentation/18.0/fr/applications/inventory_and_mrp/inventory/product_management/configure/type.html> (read 2026-11-26, as the parent README).
- Practice: keep the BOM of a discontinued item so planning can use up its components. Sources: see `docs/modules/forecast/recipe-discontinue/README.md` (SAP, Oracle PeopleSoft, Infor LN).
- Practice: replace a legacy part beside the new one, then move callers. Source: Martin Fowler, "Strangler Fig Application", <https://martinfowler.com/bliki/StranglerFigApplication.html> (as the parent README).

### Recommendation

Build the item recipe inside `item`, beside the current recipe. Copy the rules of the inventory above, and follow the SKU mapping of BR22 and BR29. Move no reader. Reason: the pattern of slices 1 and S1b, and zero blast radius on five modules.

The route-only change is correctly rejected. No cheaper way reaches the outcome.

## Weak points of the request

Each point has its evidence. The user decided the approach; these points do not reopen it.

1. **"An FG item has lines of RM items" did not fit 82 lines.** 77 pair lines and 5 `KEM-GIF` lines. Status: answered in round 1. A component is an RM item or a bought FG item (BR6); the pair line is skipped (BR29). Evidence: Data above.
2. **The SKU match can link a line to the wrong good.** 8 FG codes equal the barcode of an unpaired RM. One side gets a new SKU. Status: partly answered. The "bought FG" rule stops a wrong FG component only while the colliding FG has the setting off. Evidence: Data above. → Q7.
3. **A group with one bad row loses the whole recipe.** The import skips the whole FG group on any row error. Status: answered for the pair line only (BR29). Other row errors keep the rule (BR17).
4. **Two recipes drift apart.** Until S3b and S8 move the readers, PPIC can edit the current recipe (the forecast source) and the item recipe. Nothing reads the item recipe. Evidence: the readers list above; parent BR18. → BR23 (final re-import before the readers move).
5. **"Reuse the calculation" meets missing data.** Status: answered. S3a shows the sales history only (BR28). The per-line history is new: the current list shows per-line forecast and safety stock, not history. → Q9.
6. **The Prodev guard does not carry over.** Status: accepted as a non-goal (BR5, Q4 answer). Prodev still writes `fg_recipes` for `NEW_LAUNCHING` FG (9 in the dev data).
7. **The old behavior has two inconsistencies.** Status: answered (Q4: hide and reject). The two export endpoints with no caller stay a non-goal.
8. **The pair-line skip can swallow collision lines.** The 7 atomizer rows look like pair lines: `FG CODE` equals `RM BARCODE`. A skip with a warning drops the atomizer line without an error. Evidence: Data above (8 rows, none paired). → Q7.
9. **"A bought FG needs no recipe" meets 68 pair FG that hold other lines.** If a bought FG cannot have a recipe, those 68 recipes cannot move. Evidence: Data above. → Q8.
10. **One form as the only recipe editor slows small edits.** A quantity change would open a multi-step builder. Evidence: the quick edit sheet of the current screen (`recipe-dialog.tsx`). → Q10.
11. **The import header DESCRIPTION conflicts with the parallel branch.** `feature/item-ui-revisions` removes DESCRIPTION from the item import, export, and print, and ignores it in old files. Evidence: `ui-revisions/README.md` BR7. The recipe description is a recipe field, and no dev recipe has one (0 of 255). → Q6.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| PPIC | See item recipes: list, detail, export, print, history columns | `item:recipe:read` | global master data | proposed — ASSUMPTION A1 |
| PPIC | Save and delete a recipe, look up components, import CSV | `item:recipe:write` | global master data | proposed — ASSUMPTION A1 |
| Master data editor | Create or edit an FG item with its recipe in the FG Builder | `item:fg:write` and `item:recipe:write` | global master data | proposed — Q10 |
| Master data editor | Trash and delete items (unchanged keys) | `item:fg:delete`, `item:rm:delete` | global | exists |

`item:recipe:write` needs `item:recipe:read` (as `forecast:recipe:write` does in `permission-dependencies.ts:102`). A system position passes every check. Do not use it to show a 403 or a hidden control. Whether the history columns also need `item:fg-issuance:read` is open question O8.

## Scope

In scope (S3a):
- The recipe of an FG item: description and ordered lines (component, quantity, flag).
- A recipe screen with list, tabs, search, filters, delete, export, print, and import CSV. Whether it also creates and edits is Q10.
- The sales history columns (BR28).
- A recipe step in the item FG Builder, with inline creation of a new RM item (BR27).
- Data move by CSV from the current recipe export, with the SKU as the key.
- The permission keys `item:recipe:*` and their grant from the current keys.
- A menu entry beside the current "Resep (BOM)".
- Recipe checks in item permanent delete, Clean Trash, and retention (BR26).

Out of scope (S3a): see Problem and impact → Non-goals.

## Business rules

One rule per row. "Pending" rules wait for the user's answer in round 2.

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | An FG item has at most one item recipe: a description and an ordered list of lines. An RM item has none. | inventory #1; `schema.prisma:694`; parent BR1 | DB + service | planned |
| BR2 | A saved recipe has at least one line. An FG item without lines is "Belum Ada Resep". | inventory #2; `recipe-read.shared.ts:57-59` | contract + service | planned |
| BR3 | A line has a component, a quantity, and the flag "use size calc". Quantity: 0.000001 or more, below 1,000,000,000,000, at most 6 decimals. The flag defaults to off. | inventory #3 | contract | planned |
| BR4 | The description is optional, trimmed, and at most 500 characters. | inventory #4 | contract | planned (import column: Q6) |
| BR5 | A recipe belongs to a live FG item with the status ACTIVE or DISCONTINUE. An FG item in Trash takes no recipe change. An FG item with the status NEW_LAUNCHING is hidden in the list, the detail, and the export. A save for it answers 404. An import row for it is a row error, until Prodev moves to items (S9). | user, 2026-11-30 (Q4); `recipe-read.shared.ts:38-39`; D11 | service + import | planned |
| BR6 | A component is a live item with Others off. It is an RM item, or an FG item whose "Rencanakan Pembelian" is on. An FG item with the setting off cannot be a component. A component equal to the recipe's own FG item is refused. | user, 2026-11-30 (Q1 and follow-up); inventory #6, #30; Practice (circular reference); purchase README BR1 | service + import | planned (Others rule for an FG component: A5) |
| BR7 | The quantity of a line is in the unit of its component item. A line has no unit of its own. | inventory #8 | contract + UI | planned |
| BR8 | With the flag on, the need of a line is demand × quantity × the size of the FG item. The size of an FG item is required, so the factor is never missing. Example: demand 100, quantity 0.9, size 30 gives 2,700. | inventory #9; `data.md` CHECK `size_id IS NOT NULL` for FG | contract + DB | planned |
| BR9 | A save replaces the description and all lines in one atomic write. The FG item row is locked during the write. The activity log gets CREATE when the recipe had no lines, otherwise UPDATE. | inventory #1, #10, #26 | service | planned |
| BR10 | Delete removes the recipe and its lines. The FG item stays. A delete of a missing recipe answers 404. | inventory #11; ASSUMPTION A3 (hard delete, as today) | service | planned |
| BR11 | A saved line whose component is no longer eligible (in Trash, or Others on) stays visible and is flagged "tidak valid" while the item is in that state. A save that still holds it is refused until the user removes it. The case "setting turned off" is BR30. | user, 2026-11-30 (Q3); inventory #12; Practice (inactive component) | service + UI | planned |
| BR12 | `item:recipe:read` guards list, detail, export, and print. `item:recipe:write` guards save, delete, component lookup, and import. Every role that holds `forecast:recipe:<action>` also gets `item:recipe:<action>`. | inventory #14; parent BR15 and issuance BR15 (user, 2026-11-27); ASSUMPTION A1 | route + data migration | planned |
| BR13 | The list has two tabs ("Sudah Ada Resep", "Belum Ada Resep"). Search matches the FG SKU, the FG name, the component SKU, and the component name. Filters: category, size, status (ACTIVE, DISCONTINUE). Sort: FG SKU, FG name, last update (default: newest first; an FG item without recipe uses its own update time). The list is paged with the ADR 0013 window. An invalid URL value falls back to its default. | inventory #15; parent BR16, BR27 | API + UI | planned (list mode: O1) |
| BR14 | A list row expands to its lines in saved order. The row shows the line count and the last update with its author. | inventory #16 | UI | planned |
| BR15 | Export CSV and print follow the table report: a column picker, scope all filtered rows or selected rows, at most 50,000 emitted rows, a read-only snapshot, and a 409 when the selection changed. The default CSV columns are the import columns, so an export file imports again. Cells that start with a formula character are protected. | inventory #18, #19; parent BR11, BR25 | report | planned (DESCRIPTION column: Q6) |
| BR16 | Import runs as preview, then execute in the worker. The file limit is 10 MiB and 50,000 data rows. The worker writes in chunks and re-checks the FG item and the components under row locks. | inventory #20, #25 | import job | planned |
| BR17 | The import groups rows by FG SKU. One invalid row skips the whole group, except the pair line of BR29. The description must be equal in all rows of a group. A missing FG SKU, or one longer than 255 characters, is a row error outside any group. | inventory #21 | import preview + job | planned (description: Q6) |
| BR18 | An import row is an error when: the FG SKU is unknown, belongs to an item that BR5 excludes, or is not an FG item; the component SKU is unknown or not eligible (BR6); the quantity is not digits with at most 6 decimals; or the flag is not exactly `TRUE` or `FALSE`. A pair line is not an error (BR29). | inventory #22; issuance BR9; user (Q1, Q4) | import | planned |
| BR19 | Import has two modes. Replace removes the old lines of every valid group and takes the CSV description. Append keeps the old lines and adds the CSV lines; a populated recipe keeps its description. | inventory #23 | import job | planned (description: Q6) |
| BR20 | One preview session has one effect. A second execute of the same session returns the same job. A different mode answers 409. Another user's session answers 404. | inventory #24, #32 | import service | planned |
| BR21 | The key columns of the import file are `FG SKU` and `RM SKU`. The columns `QUANTITY` and `USE SIZE CALC` stay. The old headers `FG CODE` and `RM BARCODE` are not accepted. A file without a required header is refused as a whole. The `RM SKU` column also holds the SKU of a bought FG component. | user, 2026-11-30 (Q2); issuance BR8 (SKU only) | contract + import | planned (column naming and DESCRIPTION: Q6) |
| BR22 | The current recipes move by CSV: the user exports from the current screen and imports into item recipes. A line maps by SKU: FG code to the FG item, RM barcode to the component item. A group whose SKU has no eligible item is skipped with a row error that names the SKU. The import creates no item. The items and their setting "Rencanakan Pembelian" exist before the recipe import. | user, 2026-11-30; issuance BR19 (same pattern) | SOP + import | planned |
| BR23 | No existing module reads or writes the item recipe in S3a. The current recipe, its screens, and its readers keep their behavior. The current recipe stays the source for the forecasts until S3b and S8. Before the readers move, the user imports the current export again in Replace mode. The current menu is relabeled "Resep (BOM) (Lama)" during the transition. | user, 2026-11-30; parent BR18; issuance BR16 and BR19; ASSUMPTION A4 | tests of those modules + SOP | planned |
| BR24 | Every save, delete, import preview, import execute, print, and CSV report writes the activity log. | inventory #26; AGENTS.md → Backend rules | controller | planned |
| BR25 | The sidebar shows a new recipe menu for a user with `item:recipe:read`, beside the relabeled current menu. | parent BR13; issuance BR16; ASSUMPTION A4 | UI | planned |
| BR26 | Trash is allowed for an item that has a recipe or is a component. Hapus Permanen, Clean Trash, and retention skip such an item. Clean Trash reports how many items it skipped. A recipe stays with its FG item until the user deletes the recipe. | user, 2026-11-30 (Q3, option 1); issuance BR13; D11 "unreferenced rows" (`rules.md:119`) | service + job + DB FK | planned |
| BR27 | The item FG Builder has a step "Resep" in create and edit. The step picks components by BR6 and can create a new RM item inline. The FG item, the recipe, and the new RM items save together in one atomic write. Any error saves nothing. A repeated component and a repeated new RM name in one save are refused, as in the legacy builder. | user, 2026-11-30 (Q5); parent Clarifications round 4; `builder.service.ts:150-225`; builder schema V4, V5 | UI + service | planned (inline RM fields, step optional, recipe screen role: Q10) |
| BR28 | The list shows the sales history of each FG item: its item issuance, summed over all channels, for the 4 months before the anchor month. A month without rows shows 0. The expanded row shows the usage history of each line: the FG history × the line quantity × the size when the flag is on, floored per line. The screen has no forecast, safety stock, or stock column. | user, 2026-11-30 ("Sebagian: kolom histori dulu"); `recipe-bom.shared.ts:102-130`; `materials.service.ts:89-107` | API + UI | pending Q9 |
| BR29 | In an import file, a line whose component SKU equals its FG SKU (the old pair line) is skipped with a warning. The other lines of that recipe still import. A recipe that has no other line is not created. The import result reports how many recipes it did not create for that reason. This is the only row problem that does not skip the group. | user, 2026-11-30 (follow-up to Q1: "Dilewati + peringatan"); Data (77 pair lines, 9 pair-only recipes) | import preview + job | pending Q7 (collision guard) |
| BR30 | When the setting "Rencanakan Pembelian" turns off on an FG item that is a component, the existing lines stay. What the screen and the save do is open. | user, 2026-11-30 (open from Q1); purchase README BR6 (pattern) | service + UI | pending Q8 |
| BR31 | Whether a bought FG item may have a recipe of its own is open. | user, 2026-11-30 ("FG yang bisa dibeli itu tidak perlu recipes"); Data (68 pair FG hold other lines) | service | pending Q8 |

## Acceptance criteria

Examples use these items. FG items: `GOR-30` (size 30, ACTIVE), `MYS-50` (DISCONTINUE), `NEW-01` (NEW_LAUNCHING), `KEM-GIF` (gift card, ACTIVE, "Rencanakan Pembelian" on), `FG-X` (ACTIVE, setting off), `GS15-B` (ACTIVE). RM items: `FO-AAA` (unit ML), `BTL-30` (unit PCS), `ATM-10` (Others on), `OLD-01` (in Trash).

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1, BR9, BR24 | Given `GOR-30` with no recipe, when a user with `item:recipe:write` saves the lines `FO-AAA` 0.9 (flag on) and `BTL-30` 1, then the recipe has 2 lines in this order, the row shows 2 lines, and one activity row CREATE exists | `/item/recipe` | route test |
| AC2 | BR9, BR24 | Given that recipe, when the user saves only `FO-AAA` 1.2, then the recipe has 1 line, `BTL-30` is gone, and one activity row UPDATE exists | `/item/recipe` | route test |
| AC3 | BR2 | Given `GOR-30`, when a save has no line, then the API answers 422 `VALIDATION_ERROR` with the message "Resep minimal punya 1 bahan baku", and no recipe changes | `/item/recipe` | contract + route test |
| AC4 | BR3 | Given `GOR-30`, when the quantity is 0.000001, then the save succeeds. With 0.0000001, 0, 1,000,000,000,000, or the string "1", the API answers 422 | `/item/recipe` | contract test |
| AC5 | BR3 | Given a line without the flag, when it is saved, then the flag is stored off | `/item/recipe` | route test |
| AC6 | BR4 | Given a description of 500 characters, when it is saved, then it succeeds. With 501 characters the API answers 422 | `/item/recipe` | contract test |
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
| AC18 | BR13 | Given 30 recipes, when the list opens with 25 rows per page, then page 2 shows 5 rows. The URL `?page=abc` opens page 1 | `/item/recipe` | route + UI test |
| AC19 | BR13 | Given `GOR-30` saved today and `MYS-50` saved last week, when the list opens with the default sort, then `GOR-30` is first | `/item/recipe` | route test |
| AC20 | BR14 | Given a recipe with `FO-AAA` then `BTL-30`, when the user expands the row, then the lines show in this order | `/item/recipe` | UI test |
| AC21 | BR15 | Given 2 recipes with 2 and 3 lines, when a user exports the CSV with the default columns, then the file has 5 data rows. When the same file is previewed, then it shows 2 valid groups and no error | `/item/recipe` | export + import test |
| AC22 | BR15 | Given a description that starts with `=`, when the CSV exports, then the cell is protected. After the import of that file, the stored description is the original text | `/item/recipe` | export + import test (pending Q6) |
| AC23 | BR15 | Given a print of 2 selected recipes, when one of them is deleted before the request, then the API answers 409 and the user selects again. An export that would emit 50,001 rows answers 400 | `/item/recipe` | route test |
| AC24 | BR16 | Given a valid file of 3 groups, when the user previews and executes it, then the result shows 3 created groups and the recipes exist | `/item/recipe/import` | import test |
| AC25 | BR16 | Given a file of 10 MiB plus 1 byte, when it is uploaded, then the API answers 413. A file with 50,001 data rows answers 413. A file without the header `QUANTITY` answers 400 "Header wajib 'QUANTITY' tidak ditemukan" | `/item/recipe/import` | import test |
| AC26 | BR17 | Given two rows of `GOR-30` with different descriptions, when the preview runs, then both rows show an error, the group is skipped, and the groups of other FG items stay valid | `/item/recipe/import` | import test (pending Q6) |
| AC27 | BR17 | Given a group `GOR-30` with one valid row and one row with the quantity `1.5.5`, when the user executes, then `GOR-30` is skipped as a whole and a valid group `MYS-50` is applied | `/item/recipe/import` | import test |
| AC28 | BR18 | Given rows with an unknown FG SKU, an RM item as the FG SKU, `GOR-30` in Trash, an unknown component, a component with Others on, the quantity `1,5`, and the flag `YA`, when the preview runs, then each row has its own error | `/item/recipe/import` | import test |
| AC29 | BR19 | Given `GOR-30` with the lines `FO-AAA` and `BTL-30`, when a Replace import holds the line `ATM-20` (an RM item) and the description "Baru", then `GOR-30` has only `ATM-20` and the description "Baru", and the result says "replaced". For an FG item without lines, the result says "created" | `/item/recipe/import` | import test (description: Q6) |
| AC30 | BR19 | Given the same recipe, when an Append import holds `ATM-20`, then `GOR-30` has `FO-AAA`, `BTL-30`, `ATM-20` in this order, and the old description stays | `/item/recipe/import` | import test |
| AC31 | BR20 | Given an executed session, when the same user executes the same session again, then the API returns the same job and no line is added. With another mode the API answers 409. A second user answers 404 | `/item/recipe/import` | import test |
| AC32 | BR21 | Given a file with the old header `FG CODE` or `RM BARCODE`, when the preview runs, then the whole file is refused with a header error that names `FG SKU` or `RM SKU` | `/item/recipe/import` | import test |
| AC33 | BR22 | Given a current export of 3 recipes, the two key headers renamed to `FG SKU` and `RM SKU`, and an item for each SKU, when the user imports it in Replace mode, then each item recipe has the lines, quantities, and flags of the file | `/item/recipe/import` | import test + QA black box |
| AC34 | BR22 | Given one file row with the component SKU `X-99` and no item `X-99`, when the user executes, then that FG group is skipped with a row error that names `X-99`, the other groups apply, and no item is created | `/item/recipe/import` | import test |
| AC35 | BR29 | Given a file with the rows (FG SKU, RM SKU) `KEM-GIF,KEM-GIF` (the pair line) and `KEM-GIF,FO-AAA`, when the preview runs, then the first row shows a warning and the group stays valid. After execute, `KEM-GIF` has one line, `FO-AAA` | `/item/recipe/import` | import test (pending Q8 for a bought FG with a recipe) |
| AC36 | BR6, BR22 | Given the good `A10M-GOR` that exists as the FG item `A10M-GOR` (setting off) and as the RM item `A10M-GOR-RM`, and a file row of `GOR-30` with the component `A10M-GOR` (the atomizer in the old file), when the preview runs, then the row is an error: an FG item with the setting off cannot be a component | `/item/recipe/import` | import test |
| AC37 | BR23 | Given `GOR-30` with an item recipe, when a user saves the item recipe, then the current recipe of the same FG (table `fg_recipes`) does not change | API | route test |
| AC38 | BR23 | Given the API and web test suites of every existing module, when they run after S3a, then they pass without a change to those modules' code | - | full `bun run --cwd apps/api test` |
| AC39 | BR24 | Given one successful save, delete, import preview, import execute, print, and CSV report, when each finishes, then the activity log has exactly one row per action | - | route test |
| AC40 | BR25 | Given a user with `item:recipe:read`, when the sidebar renders, then it shows the new recipe menu and the current menu as "Resep (BOM) (Lama)" | sidebar | UI test |
| AC41 | BR26 | Given `GOR-30` in Trash with a recipe, when a user with `item:fg:delete` deletes it permanently, then the API answers 409 and the item stays in Trash with its recipe | `/item/fg` (tab Sampah) | route test |
| AC42 | BR26 | Given the RM item `FO-AAA` in Trash that is a component, and `OLD-02` in Trash with no use, when Clean Trash runs, then `OLD-02` is gone, `FO-AAA` stays, and the result reports 1 skipped. The retention job does not archive `FO-AAA` | `/item/rm` (tab Sampah) | route + job test |
| AC43 | BR5 | Given `NEW-01` (NEW_LAUNCHING), when a user opens the list or the detail, then `NEW-01` does not show and the detail answers 404. A save for `NEW-01` answers 404. An import row for `NEW-01` is a row error | `/item/recipe` | route + import test |
| AC44 | BR5 | Given `MYS-50` (DISCONTINUE) without a recipe, when a user saves a recipe, then the save succeeds. The status filter "Discontinue" lists it | `/item/recipe` | route + UI test |
| AC45 | BR27 | Given the item FG Builder in edit mode for `GOR-30`, when the editor fills the step "Resep" and saves, then the recipe equals the result of AC1 | `/item/fg` (FG Builder panel) | UI + route test |
| AC46 | BR6 | Given the FG item `FG-X` with the setting off, when a user saves `FG-X` as a line of `GS15-B`, then the API answers the 400 of AC8 and no line changes | `/item/recipe` | route test |
| AC47 | BR29 | Given a file whose only row for `KEM-GIF` is the pair line `KEM-GIF,KEM-GIF`, when the user executes, then no recipe is created for `KEM-GIF` and the result reports 1 recipe not created because it had only the pair line | `/item/recipe/import` | import test |
| AC48 | BR29 | Given the FG item `A10M-GOR` and a file row `A10M-GOR,A10M-GOR` (the atomizer line of the old file), when the preview runs, then the outcome follows the answer to Q7: a row error under option 1, a warning and a skip under option 2 | `/item/recipe/import` | import test (pending Q7) |
| AC49 | BR28 | Given the anchor month 2026-11 and `GOR-30` with issuance 120 (2026-07), 90 (2026-08), 100 (2026-09), 110 (2026-10) over several channels, when a user opens the list, then the column "Sales" shows 120, 90, 100, 110 for those months | `/item/recipe` | route + UI test |
| AC50 | BR28 | Given `GOR-30` with issuance only in 2026-10 (110), when the list opens, then 2026-07, 2026-08, and 2026-09 show 0 and 2026-10 shows 110 | `/item/recipe` | route test |
| AC51 | BR28 | Given a sales history of 10 for 2026-10, `GOR-30` (size 30), the line `FO-AAA` 0.9 with the flag on, and the line `BTL-30` 1 with the flag off, when the user expands the row, then the usage history of 2026-10 shows 270 for `FO-AAA` (10 × 0.9 × 30) and 10 for `BTL-30` | `/item/recipe` | route + UI test (pending Q9) |
| AC52 | BR28 | Given the list, then it has no column for forecast, safety stock, or stock, and the expanded row has no "Needs Buy" | `/item/recipe` | UI test |
| AC53 | BR28 | Given `MYS-50` (DISCONTINUE) with a recipe, when the list opens, then its history shows the label "FG tidak memenuhi syarat", as the current screen does | `/item/recipe` | route test (pending O8) |
| AC54 | BR27 | Given the FG Builder create of the new FG `NEW-FG-1`, and in the step "Resep" a new RM item (SKU `BTL-NEW`, name "BOTOL BARU", category "Botol", unit PCS) with quantity 1, when the editor saves, then the FG item, the RM item `BTL-NEW`, and the recipe exist together | `/item/fg` (FG Builder panel) | route + UI test |
| AC55 | BR27 | Given the same save but the new RM SKU is `FO-AAA`, which exists, when the editor saves, then the save is refused with a field error on the RM SKU, and no FG item, no RM item, and no recipe exists | `/item/fg` (FG Builder panel) | route test |
| AC56 | BR30 | Given the bought FG item `KEM-GIF` that is a component of `GS15-B`, when an editor turns its setting off, then the result follows the answer to Q8 | `/item/fg` | route test (pending Q8) |
| AC57 | BR31 | Given the bought FG item `KEM-GIF` with the line `FO-AAA`, when a user saves or imports its recipe, then the result follows the answer to Q8 | `/item/recipe` | route + import test (pending Q8) |

QA scope: report needed: black box AC1–AC57, white box BR1–BR31.

## Abuse cases

The module touches imports, exports, and permissions. It touches no money and no stock.

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Tampered line | A client sends a negative quantity, a quantity with 7 decimals, or the flag as a string | 422 `VALIDATION_ERROR`; no line changes | BR3, H02 | contract + route test | planned |
| AB2 | Formula in CSV | A description, an item name, or a SKU starts with `=` | The export protects it; the SKU rule refuses it at create, also for the inline RM of the builder | BR15, BR21, BR27, export-csv | export test | planned |
| AB3 | Import double execute | The same session is executed twice, or twice in parallel | One effect; the second call returns the same job | BR20, S11 | import test | planned |
| AB4 | Parallel saves | Two saves of the same recipe run at once | The FG item lock serializes them; the recipe holds one complete list, never a mix | BR9, D12, D14 | race test | planned |
| AB5 | Component to Trash during a save | A save of a line that uses `FO-AAA` runs while `FO-AAA` moves to Trash | The save locks the component `FOR SHARE` and re-reads `deleted_at`. Either the save is refused, or the Trash waits. No line points to a trashed component after the commit | BR6, BR11, L354 | race test | planned |
| AB6 | Foreign import session | User B sends the `import_id` of user A | 404; no detail of A | BR20 | import test | planned |
| AB7 | Oversized input | A file over 10 MiB, over 50,000 rows, or an export over 50,000 emitted rows | 413 for the upload; 400 for the export | BR15, BR16, S06, S18 | import + export test | planned |
| AB8 | No permission | A token without the key calls a read or write route | 403; without a token 401 | BR12, S01 | route test | planned |
| AB9 | Own-item or wrong component | A client sends the FG item as its own component, an FG item with the setting off, or an item in Trash | 400; no line | BR6, BR18 | route + import test | planned |
| AB10 | History loss | A user deletes an item that has a recipe or is a component, or retention runs on it | 409 for one delete; Clean Trash and retention skip it. No line is lost | BR26, D11 | route + job test | planned |
| AB11 | Collision line swallowed | An old row with `FG CODE` = `RM BARCODE` of two different goods is read as a pair line | Follows Q7. The result lists each skipped line so the user can check | BR29 | import test | pending Q7 |
| AB12 | History without issuance access | A user with `item:recipe:read` but without `item:fg-issuance:read` opens the list | Follows O8. Default: the history shows, as the current screen shows it with `forecast:recipe:read` only | BR28, S01 | route test | pending O8 |
| AB13 | Partial builder save | A builder save has a new RM item with an SKU that exists, or a recipe line that fails BR6 | Nothing is saved: no FG item, no RM item, no recipe | BR27 | route test | planned |
| AB14 | Setting off under a recipe | An editor turns the setting off on a component, or a bulk edit does it, while a recipe uses the item | Follows Q8; no silent loss of the line | BR30 | route test | pending Q8 |

## SOP decisions

None yet. `feature-design` fills this section (D11 for the recipe delete, D12 for the lost update, D14 for the locks).

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-11-30 (approach and answers); Problem and impact |
| C2 | Actors, permissions, scope | Partial | keys `item:recipe:*` by the pattern of issuance BR15 (ASSUMPTION A1); history access O8 |
| C3 | Scope and non-goals | Partial | builder step and history columns decided (Q5, A2 answers); material detail page (O9) and builder details (Q10) open |
| C4 | Rules and examples | Partial | BR1–BR31 with AC1–AC57; BR28–BR31 wait for Q7–Q9 |
| C5 | Data, lifecycle, delete strategy | Partial | item delete handling decided (Q3, BR26); recipe delete hard (A3); the setting off under a recipe (Q8) |
| C6 | States and transitions | Partial | FG item statuses decided (Q4); the setting turned on or off under a recipe waits for Q8 |
| C7 | UX flow and list mode | Partial | the flow of the current screen (inventory #15–#17); list mode O1; builder step and recipe screen role Q10 |
| C8 | Edge, failure, and abuse cases | Partial | AB1–AB14; cycle depth (O4), lost update (O5), collision guard (Q7) |
| C9 | Integrations and background work | Clear | import queue and worker (inventory #20, #25); no sheet sync, no Integration API (Codebase findings) |
| C10 | Non-functional, privacy, compliance | Clear | limits 10 MiB, 50,000 rows, export cap 50,000 (inventory #18, #20); activity log (BR24); no personal data |
| C11 | Impact on modules and the contract | Clear | new item paths only; permission registry, sidebar, item delete paths, builder step; 19 reader files stay unchanged (Codebase findings) |
| C12 | Terminology | Partial | "item recipe", "line", "component", "bought FG item" are new terms; `RM SKU` vs a neutral name (Q6); `docs/product-context.md` gets them in design |
| C13 | Completion signal | Partial | AC33 and AC38; the AC marked "pending" wait for Q6–Q10 and O8 |

## Clarifications

### Session 2026-11-30

Round 1 (the user answered; the orchestrator confirmed each interpretation):

- Q1: Which types may be a component, and what is the own-item pair line? → A: "kita sudah hapus fitur fg-rm pasangan sehingga FG yang bisa dibeli itu tidak perlu recipes tapi langsung masuk Forecast RM/Recommendation" (user). Interpretation (confirmed): the pair feature is gone, so a bought FG item needs no recipe line for itself. Its demand goes directly to RM Recommendation in S3b. That is S3b scope: it is a note for S3b and D8, not an S3a rule. Applied: Problem and impact → Note for S3b; BR29.
- Q1 follow-up: the 5 gift sets that use `KEM-GIF`. → A: "if FG itu bisa dibeli, dia bisa dijadikan items recipes dari FG lain jadi memang sebenernya FG yang bisa di beli ini nantinya akan memiliki peran RM" (user). Interpretation (confirmed): a component is an RM item, or an FG item whose "Rencanakan Pembelian" (`items.plan_purchase`, slice S2) is on. An FG item with the setting off cannot be a component (400 on save, row error on import). A line whose component is the recipe's own FG item is refused. Applied: BR6, BR18, AC8, AC9, AC36, AC46, AB9; Actors table.
- Q1 follow-up: what to do with the pair lines in an old export? → A: "Dilewati + peringatan" (user). Interpretation (confirmed): the 77 pair lines (FG X, RM X) are skipped with a warning. The other lines of the recipe still import. The 9 recipes that hold only pair lines are not created. The import result reports their count. This replaces "the whole FG group fails on one bad row" for this one case. Other row errors keep it. Applied: BR17, BR18, BR29, AC35, AC47.
- Q2: Names of the import key headers? → A: "Atau kita jadikan FG SKU dan RM SKU?" (user). Interpretation (confirmed): the headers are `FG SKU` and `RM SKU`; `DESCRIPTION`, `QUANTITY`, and `USE SIZE CALC` stay. Applied: BR21, AC32, AC33, Success signal. The `RM SKU` name with a bought FG in that column and the fate of `DESCRIPTION` are in Q6.
- Q3: Recipes and item Trash, delete, retention? → A: option 1 (user). Interpretation (confirmed): Trash is allowed. The line shows "tidak valid" while the item is in Trash. Hapus Permanen, Clean Trash, and retention skip an item that has a recipe or is a component. Clean Trash reports the skipped count. Applied: BR11, BR26, AC41, AC42, AB10.
- Q4: `NEW_LAUNCHING` FG items? → A: option 1 (user). Interpretation (confirmed): hide `NEW_LAUNCHING` FG items in the list, the detail, and the export. Reject a save (404) and an import row (row error) until Prodev moves to items (S9). Applied: BR5, BR13, AC43, Problem and impact (non-goals).
- BOM calculation (was ASSUMPTION A2): the user wants the item recipe screen to show the BOM calculation. → A: "Sebagian: kolom histori dulu" (user). Interpretation (confirmed): S3a shows the history columns only: the item issuance of the last 4 months, and the line usage history with the quantity and `use_size_calc`. The forecast, safety stock, and opening stock columns come when Forecast FG (S8) and stock (S7) move to items. Applied: BR28, AC49–AC53, Problem and impact (non-goals). A2 is replaced; the exact content is Q9. Whether the material detail page shows supplier and price is O9.
- Q5: Recipe step in the FG Builder? → A: "Harusnya FG nantinya hanya ada 1 form Create dan Edit yang dimana legacy FG ada Create Lengkap jadi sudah di pastikan Recipes dan RM nantinya akan sekaligus di create" (user). Interpretation (confirmed): the item FG Builder, already the only create and edit form of an FG item, gets a step "Resep". In that step the user picks existing components, and can create a new RM item inline, like the legacy builder mode NEW. FG create, recipe, and new RM items save together. The inline RM fields, whether the step is optional, and the role of the recipe screen are in Q10. Applied: BR27, AC45, AC54, AC55, AB13, Scope.

## Ready

Not written. Round 2 is open.

## Open questions

Round 2 (to the user, at most 5, ordered by impact):

- Q6 — Import headers: `RM SKU` or a neutral name for the component column, and the column DESCRIPTION — owner: user, blocks: BR4, BR15, BR17, BR19, BR21, AC22, AC26, AC29
- Q7 — Guard for the own-item skip, so the 7 atomizer lines are not swallowed — owner: user, blocks: BR29, AC48, AB11
- Q8 — A bought FG item with a recipe, and turning the setting off under a recipe — owner: user, blocks: BR30, BR31, AC35, AC56, AC57, AB14
- Q9 — What the history part of the screen shows, and the material detail page — owner: user, blocks: BR28, AC51, O9
- Q10 — FG Builder step details and the role of the recipe screen — owner: user, blocks: BR27, Scope, Actors table

Later rounds (each has a default if the user says "cukup"):

- O1 — List loading mode of the recipe list (AGENTS.md → Open decisions). Default: paged with the ADR 0013 window, as the current list (`recipe.schema.ts:114`) and as S1b (issuance BR20).
- O2 — Menu and screen names, and the label of the old menu. Default: new "Resep (BOM)" beside "Resep (BOM) (Lama)" (ASSUMPTION A4).
- O3 — Duplicate lines of the same component in one recipe. Default: allowed on the recipe screen and in the import, as today, so the move loses nothing. The 8 repeated pairs of the dev data floor per line in the forecast. The legacy builder refuses a repeated existing component; BR27 keeps that.
- O4 — Cycle depth, now that a bought FG can be a component and may have a recipe (Q8): refuse only the own item, or refuse any loop (A holds B holds A). Default: refuse any loop. [Guessing]
- O5 — Lost update control: save sends the item `version` and a stale save answers 409 `STALE_VERSION` (parent AB6, D12), or last save wins as today. Default: 409, as the item master.
- O6 — Preview shows the matched item name next to the SKU, so the user sees a collision. Default: yes. [Guessing] Depends on Q7.
- O8 — History columns: status eligibility (default: ACTIVE only, as the current BOM, `recipe-discontinue` BR4) and access (default: no extra key beyond `item:recipe:read`, as the current screen). [Guessing] for the access default.
- O9 — Material detail page with supplier and price from item suppliers (S2), without stock. Default: not in S3a. Decide with Q9.
- ASSUMPTION A1 — Keys `item:recipe:read` and `item:recipe:write`, granted by migration from `forecast:recipe:*`. Source: issuance BR14, BR15.
- ASSUMPTION A3 — Delete of a recipe is a hard delete, as today (`recipe.service.ts:229`). The recipe is child data of the FG item, with no Trash of its own.
- ASSUMPTION A4 — The old menu is relabeled "Resep (BOM) (Lama)", and the new menu sits beside it. Source: issuance BR16.
- ASSUMPTION A5 — The rule "Others off" applies to an FG component too. Source: the current rule for an RM component (`recipe.service.ts:179`). [Guessing] for FG.
