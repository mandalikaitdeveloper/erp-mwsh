# Item recipe (BOM)

Status: discovery, round 1 open (2026-11-30); slice S3a of the item master, branch `feature/item-recipe`
Owner modules: backend `apps/api/src/modules/application/item/` (extends the item module); contract `packages/shared/src/item/`; frontend `apps/web/src/features/item/`
Parent: [item module README](../README.md) (BR1–BR27, Target T1–T7). Slice list: [slices-todo.md](../slices-todo.md) → S3a
Pattern: [issuance/README.md](../issuance/README.md) (slice S1b: new data beside the old data, history by CSV)
Plans: none yet

## Purpose

A recipe (BOM) lists the components that one FG needs, with a quantity per line. Today it exists only for `finish_goods` and `raw_materials` (`fg_recipes`, `fg_recipe_items`). Five readers depend on it.

Slice S3a adds the item recipe to the `item` module: an FG item has lines of component items with a quantity. It reuses the rules, the editor, the import, and the export of the current recipe. The current recipe stays unchanged. Its data moves by CSV with the SKU as the key.

## Problem and impact

- **Problem.** Items have no recipe. RM Recommendation (S3b), Forecast FG (S8), Forecast Discontinue, and Prodev must read a recipe by item later. The current recipe has foreign keys to `finish_goods` and `raw_materials`, and items have no link to them (parent BR18). The only mapping key is the SKU (parent BR3, T6).
- **Who has it.** PPIC, who keep the recipes. Planners and Purchase staff, who read them through the forecasts later.
- **Outcome.** PPIC can create, edit, delete, import, export, and print the recipe of an FG item, with the same flow as the current "Resep (BOM)" screen.
- **Success signal.** In staging, a user exports the recipes from the current screen, renames the two key headers, and imports the file into item recipes. The item recipes then show the same lines, quantities, and flags per SKU. SKUs without a matching item show as row errors, not as wrong links.
- **Non-goals.**
  - Changing the route of `forecast/recipe` to items. The user rejected it (2026-11-30). `FGRecipe.fg_id` points to `finish_goods` and `FGRecipeItem.rm_id` points to `raw_materials`. 19 non-test files read these tables: forecast (recipe, discontinue, RM planning, anchor group), prodev, inventory FG, and the seed. An in-place change breaks all of them at once.
  - Any change to the current recipe tables, screens, import, export, or readers (forecast, RM planning, discontinue, prodev, inventory FG).
  - Item stock, RM Recommendation on items (S3b), PO and QC on items (S4), Prodev on items (S9).
  - BOM calculation columns and the material detail page (ASSUMPTION A2, round 2).
  - Versioning, effective dates, scrap or yield, a unit per line, alternate BOM, and phantom BOM. The current recipe has none of them, and the user chose reuse. The Practice lines below show that other ERP products have them.
  - A copy job or script from the current recipe. The user moves the data by CSV.
  - The two web-less endpoints `GET /export/csv` and `GET /export/print` of the current recipe. No screen calls them (dead code, reported in the recipe-discontinue README).
  - The Prodev OPEN guard of the current recipe. It reads `finish_goods`, and items are not Prodev members (Codebase findings).
- **Affected modules and data.** New: item recipe inside `item`. Changed: the permission registry and roles (new keys), the sidebar, the item FG Builder (a recipe step, Q5), and item permanent delete, Clean Trash, and retention (Q3). Read only: `items`. No change to `fg_recipes`, `fg_recipe_items`, or their readers.

## Codebase findings

Discovery on `feature/item-recipe` (from `origin/main` a3a895b09), 2026-11-30. The development database `flamboyan` is read only. It is not production. It has no `items` table, so the item counts are unknown.

### Exists

- Exists: `FGRecipe` (`fg_recipes`, key `fg_id`, `description`, `updated_by`) and `FGRecipeItem` (`fg_recipe_items`: `rm_id`, `quantity Decimal(18,6)`, `use_size_calc`). There is no unique key on `(fg_id, rm_id)`. The FK from the recipe to the FG is `onDelete: Cascade`. The FK from a line to the RM is `onDelete: Restrict` (`apps/api/prisma/schema.prisma:694-723`).
- Exists: `Item` has `sku`, `type`, `status` (ACTIVE, NEW_LAUNCHING, DISCONTINUE), `size_id` (required for FG), `is_others`, `version`, and a Trash column. It has no link to FG or RM (`docs/modules/item/data.md`).
- Exists: the recipe has no link to Google Sheets, no queue besides the import queue, and no Integration API route. A search of `apps/api/src/queues` and `apps/api/src/config` finds only `QUEUES.RECIPE_IMPORT` (`apps/api/src/config/queue.ts`).
- Exists: readers of `fg_recipe_items` outside the recipe module. They stay unchanged in S3a: `forecast/discontinue/discontinue.read.shared.ts`, `forecast/discontinue/material/material.service.ts`, `forecast/rm/anchor-group/anchor-group.read.shared.ts`, `forecast/rm/internal/rm-planning.{scope,source}.shared.ts`, `rm-forecast.{db,bom}.shared.ts`, `prodev/{recommendation,work-order,projection}`, `inventory/fg/fg.service.ts`, `inventory/fg/builder/builder.service.ts`, `inventory/shared/pair-rm.shared.ts`, and `prisma/seed.ts:364-388`.

### Inventory of the current recipe (L327)

Each behavior of the current recipe from code, and where it goes in S3a.

| # | Current behavior | Evidence | Goes to |
|---|---|---|---|
| 1 | One recipe per FG: `description` plus ordered lines. A save replaces all lines in one transaction | `recipe.service.ts:159-214` | BR1, BR9 |
| 2 | A save needs at least one line (`Resep minimal punya 1 bahan baku`) | `packages/shared/src/forecast/recipe/recipe.schema.ts:20-21` | BR2 |
| 3 | Line: `rm_slug`, `quantity` (0.000001 up to below 1 trillion, at most 6 decimals), `use_size_calc` (default off) | `recipe.schema.ts:9-16` | BR3 |
| 4 | Description: trimmed, at most 500 characters, optional | `recipe.schema.ts:19` | BR4 |
| 5 | The FG must be live. Detail and list hide `NEW_LAUNCHING`. Save, delete, and import do not check the status | `recipe.service.ts:152,167-172`; `recipe-read.shared.ts:38-39`; `import.service.ts:136` | BR5, Q4 |
| 6 | A component is a live RM with Others off. A trashed or Others RM gives 400 `Satu atau lebih bahan baku tidak ditemukan atau tidak valid` | `recipe.service.ts:177-184`; `materials` lookup `recipe.service.ts:243-250` | BR6, Q1 |
| 7 | Duplicate RM lines stay separate rows. The forecast floors each line, then sums | `recipe.service.ts:182`; `apps/api/docs/application/forecast/recipe/README.md:7,569` | Open question O3 |
| 8 | The quantity unit is the unit of the RM. A line has no unit of its own | `recipe-read.shared.ts:21-28` | BR7 |
| 9 | `use_size_calc` multiplies the need by the FG size. A missing size gives factor 0 | `apps/api/src/lib/planning/recipe-bom.utils.ts:11-20` | BR8 |
| 10 | The save locks the FG row `FOR UPDATE` and the RM rows `FOR SHARE`. The last save wins; there is no version check | `recipe.service.ts:166-185` | AB4, AB5, O5 |
| 11 | Delete removes the recipe and its lines. It answers 404 when no recipe exists. It is a hard delete | `recipe.service.ts:219-236` | BR10 |
| 12 | A saved line whose RM is in Trash shows as `valid: false`. The next save refuses it until the user removes the line | `recipe.service.ts:40,57,182-184` | BR11 |
| 13 | An FG in an OPEN Prodev projection refuses recipe save, delete, and import (409 `PRODEV_OPEN_MEMBER`) | `internal/prodev-member.shared.ts:5-27`; `docs/modules/prodev/flow.md:104` | Non-goal; Q4 |
| 14 | Keys: `forecast:recipe:read` (list, detail, export, report, material detail) and `forecast:recipe:write` (save, delete, lookup, import) | `recipe.route.ts:22-69`; `import.route.ts:10-13`; `permissions.ts:120-121` | BR12 |
| 15 | List: tabs "Sudah Ada Resep" and "Belum Ada Resep"; search over FG code, FG name, RM name, RM barcode; filters category, size, FG status; sort by FG code, FG name, update time; paged with the list window | `recipe-read.shared.ts:35-69`; `recipe.schema.ts:114-125`; `components/index.tsx:42-46` | BR13 |
| 16 | The row expands to its lines. The columns show the line count and the last update | `components/table/columns.tsx:9-58`; `recipe-read.shared.ts:30-31` | BR14 |
| 17 | Edit in a right side sheet: description, line list, add and remove line, flag per line | `components/recipe-dialog.tsx:59-160` | BR9 (screen in `ui.md`) |
| 18 | Table report (`POST /report/csv`, `/report/print`): column picker, scope all or selected, cap 50,000 emitted rows, read-only transaction, a changed selection answers 409 | `recipe.service.ts:261-293`; `recipe.route.ts:22-23` | BR15 |
| 19 | CSV text that starts with `=`, `+`, `-`, `@` gets the marker `'ERP-TEXT:`. The import removes it | `packages/shared/src/forecast/recipe/import/import.schema.ts:4-12` | BR15, BR18 |
| 20 | Import: preview, then execute in a BullMQ worker. Limits: 10 MiB, 50,000 rows. Required headers `FG CODE`, `DESCRIPTION`, `RM BARCODE`, `QUANTITY`, `USE SIZE CALC` | `import-parse.shared.ts:6-7,44-46`; `import.schema.ts:26-32` | BR16, BR21 |
| 21 | The import groups rows by FG code. Any invalid row skips the whole FG group. The description must be equal in all rows of a group | `import.service.ts:99-130,150-191`; `bulk.upsert.ts:80-104` | BR17 |
| 22 | Row checks: FG found and live, RM found, live, Others off, quantity digits with at most 6 decimals, flag exactly `TRUE` or `FALSE`, FG code at most 255 characters | `import.service.ts:62-75,87-95,134-148`; `import.schema.ts:41-53` | BR18 |
| 23 | Modes `replace` and `append`. Replace removes the old lines of valid groups and takes the CSV description. Append keeps old lines and the description of a populated recipe | `bulk.upsert.ts:119-142` | BR19 |
| 24 | One execute per preview session. A second execute returns the retained job. A different mode answers 409. A foreign session answers 404 | `import.service.ts:229-327` | BR20 |
| 25 | The worker saves groups in chunks of about 500 rows under an advisory lock and re-checks the FG and the RM under row locks | `bulk.upsert.ts:22-44,49-76,209-219` | BR16 |
| 26 | The activity log has one row for each save, delete, import preview, import execute, print, and CSV report | `recipe.controller.ts:43-70`; `import.controller.ts:10-30` | BR24 |
| 27 | The list calculates a BOM per line: history of 4 months, forecast, and safety stock. It reads forecast, FG safety stock, opening FG stock, and FG issuance | `recipe.service.ts:19-71`; `recipe-bom.shared.ts:61-183` | A2 (non-goal) |
| 28 | The material detail page (`/materials/:rm_slug`) adds RM stock, supplier, and price | `materials/materials.service.ts:23-139` | A2 (non-goal) |
| 29 | The FG Builder of the current FG creates a recipe, and it can create a new RM inline | `inventory/fg/builder/builder.service.ts:150-225` | BR27, Q5 |
| 30 | A paired RM has a recipe line in its own FG (1:1). The FG delete refuses while another recipe uses a paired RM | `inventory/shared/pair-rm.shared.ts:81-91`; `inventory/fg/fg.service.ts:602-606` | Q1; BR22 |
| 31 | Seeds fill `fg_recipes` from a fixture | `prisma/seed.ts:364-388` | Non-goal |
| 32 | No unique key stops a duplicate recipe import; the preview marker and the job id stop it | `import.service.ts:229-247` | BR20 |

### Data (development database `flamboyan`, read only, 2026-11-30)

- 255 recipes, 1,282 lines, 386 lines with `use_size_calc` on, 8 `(FG, RM)` pairs that repeat. No empty recipe, no trashed FG or RM in a recipe, no Others RM in a recipe.
- Recipes by FG status: 183 ACTIVE, 63 DISCONTINUE, 9 NEW_LAUNCHING. The current export hides NEW_LAUNCHING, so 246 recipes (1,228 lines) can leave through the export.
- 77 lines join a paired RM to its own FG. The RM barcode equals the FG code, so after the move both SKUs are the same item. 9 recipes hold only that line.
- 5 lines join the paired RM `KEM-GIF` (Gift Card) to the gift sets `GS15-B`, `GS15-B5`, `GS15-P`, `GS15-W`, `GS15-W5`. `KEM-GIF` is also an FG. In the target model it is one FG item. These 5 lines need an FG item as a component.
- 84 recipe FG codes equal some RM barcode: the 77 pairs plus the 7 collisions of the parent README (a different good with the same code).
- Value shapes (L322): no FG code or RM barcode starts with `=`, `+`, `-`, `@`, or `'`, and none has edge spaces. The longest FG code has 15 characters. The SKU rule (parent BR4) accepts all of them.

### Not found

- No path creates a recipe for an FG item. The item module has no recipe (L260 check: after S3a, PPIC creates it on the recipe screen, in the FG Builder step, or by import).
- No recipe of an item is read by any module (parent BR18).
- No document for versioning, scrap, or effective dates in the current recipe.

### Practice

Each source below is a search result summary read on 2026-11-30. Pages were not read in full. Facts can change with the product version.

- Practice: a BOM lists the components and the quantity of each. The unit of a line is limited to the unit category of the product. Odoo 18, "Bill of materials", <https://www.odoo.com/documentation/18.0/applications/inventory_and_mrp/manufacturing/basic_setup/bill_configuration.html>; unit rule in the source, <https://sources.debian.org/src/odoo/18.0.0%2Bdfsg-2/addons/mrp/models/mrp_bom.py>.
- Practice: scrap and yield are separate from the component quantity. Odoo records scrap as a by-product. ERPNext has a process loss percentage per secondary item since version 16. Sources: Odoo 18 page above; ERPNext "Production Scrap Management", <https://docs.frappe.io/erpnext/scrap-management.md>; ERPNext "Secondary items", <https://docs.frappe.io/erpnext/secondary-items.md>.
- Practice: versions and dates. SAP gives a BOM or a BOM item a valid-from date through a change number. The old state ends at 00:00 of that date. ERPNext marks one BOM as default, and a submitted BOM cannot be edited. Sources: SAP Library, "Validity Period", <https://help.sap.com/saphelp_470/helpdata/EN/ea/e9b7094c7211d189520000e829fbbd/content.htm>; ERPNext "Bill of Materials", <https://docs.frappe.io/erpnext/bill-of-materials>. The current ERP recipe has one editable recipe per FG with no date. This is the reuse baseline.
- Practice: circular reference. OpenERP and early Odoo reject a BOM line whose product equals the BOM product (message "BoM line product should not be same as BoM product"). A forum answer says Odoo 15 allows it again. ERPNext handles multi-level BOMs as a tree of sub-assemblies. Sources: Launchpad bug 1015679, <https://bugs.launchpad.net/bugs/1015679>; Odoo forum "using same product in the bom of the the product", <https://www.odoo.com/forum/help-1/using-same-product-in-the-bom-of-the-the-product-201181>; ERPNext "Bill of Materials" above. The own-item rule of Q1 follows this practice.
- Practice: inactive component. Odoo 18 warns when a product is archived while an active BOM uses it, and the BOM keeps it. Oracle E-Business Suite expects that an inactive item cannot be added to a BOM, but one already in the BOM stays. Sources: Odoo 18 `mrp/models/product.py`, <https://sources.debian.org/data/main/o/odoo/18.0.0%2Bdfsg-2/addons/mrp/models/product.py>; Oracle Support note 2045775.1, <https://support.oracle.com/knowledge/Oracle%20E-Business%20Suite/2045775_1.html> (title and summary only). This matches BR11: keep the line, flag it, block new use.
- Practice: keep the BOM of a discontinued item so planning can use up its components. Sources: see `docs/modules/forecast/recipe-discontinue/README.md` (SAP, Oracle PeopleSoft, Infor LN).
- Practice: replace a legacy part beside the new one, then move callers. Source: Martin Fowler, "Strangler Fig Application", <https://martinfowler.com/bliki/StranglerFigApplication.html> (as the parent README).

### Recommendation

Build the item recipe inside `item`, beside the current recipe. Copy the rules of the inventory above, and follow the SKU mapping of BR22. Move no reader. Reason: the pattern of slices 1 and S1b, and zero blast radius on five modules.

The route-only change is correctly rejected. No cheaper way reaches the outcome.

## Weak points of the request

Each point has its evidence. The user decided the approach; these points do not reopen it.

1. **"An FG item has lines of RM items" does not fit 82 lines.** 77 lines are the own-item pair line (FG `X` holds RM `X`). 5 lines use the gift card `KEM-GIF` as a component, and `KEM-GIF` becomes an FG item. With RM-only components, all 82 lines are row errors, and the 5 gift sets lose a component. Evidence: Data above; `docs/modules/forecast/paired-fg-stock/README.md:10`. → Q1.
2. **The SKU match can link a line to the wrong good.** 7 FG codes equal the barcode of a different good. One side gets a new SKU. If components can be FG items, an old RM barcode of such a good can match an FG item of the same SKU without any error. Evidence: parent README, Codebase findings, line 42. → Q1, O7.
3. **A group with one bad row loses the whole recipe.** The import skips the whole FG group on any row error. The 77 pair lines and the collisions are bad rows in 84 recipes. The user must fix the file first. Evidence: `bulk.upsert.ts:80-104`. → BR17, BR22.
4. **Two recipes drift apart.** Until S3b and S8 move the readers, PPIC can edit the current recipe (the forecast source) and the item recipe. Nothing reads the item recipe. Evidence: the readers list above; parent BR18. → BR23 (final re-import before the readers move).
5. **"Reuse the calculation" meets missing data.** The BOM columns read forecast, FG safety stock, opening stock, and issuance. Items have issuance only (S1b). Evidence: `recipe-bom.shared.ts:94-117`. → A2.
6. **The Prodev guard does not carry over.** The current recipe refuses an FG of an OPEN Prodev projection. Items are not Prodev members, and Prodev still writes `fg_recipes` for `NEW_LAUNCHING` FG (9 in the dev data). Evidence: `prodev-member.shared.ts:14-27`; `docs/modules/prodev/data.md:118`. → Q4.
7. **The old behavior has two inconsistencies.** The list hides `NEW_LAUNCHING`, but save and import accept it. Two export endpoints have no caller. Copying them as they are repeats the fault (L353). → Q4; non-goal.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| PPIC | See item recipes: list, detail, export, print | `item:recipe:read` | global master data | proposed — ASSUMPTION A1 |
| PPIC | Save and delete a recipe, look up components, import CSV | `item:recipe:write` | global master data | proposed — ASSUMPTION A1 |
| Master data editor | Trash and delete items (unchanged keys) | `item:fg:delete`, `item:rm:delete` | global | exists |

`item:recipe:write` needs `item:recipe:read` (as `forecast:recipe:write` does in `permission-dependencies.ts:102`). A system position passes every check. Do not use it to show a 403 or a hidden control.

## Scope

In scope (S3a):
- The recipe of an FG item: description and ordered lines (component, quantity, flag).
- A recipe screen with list, tabs, search, filters, edit, delete, export, print, and import CSV.
- Data move by CSV from the current recipe export, with the SKU as the key.
- The permission keys `item:recipe:*` and their grant from the current keys.
- A menu entry beside the current "Resep (BOM)".
- Recipe checks in item permanent delete, Clean Trash, and retention (Q3).
- A recipe step in the item FG Builder (Q5).

Out of scope (S3a): see Problem and impact → Non-goals.

## Business rules

One rule per row. "Pending" rules wait for the user's answer in round 1.

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | An FG item has at most one item recipe: a description and an ordered list of lines. An RM item has none. | inventory #1; `schema.prisma:694`; parent BR1 | DB + service | planned |
| BR2 | A saved recipe has at least one line. An FG item without lines is "Belum Ada Resep". | inventory #2; `recipe-read.shared.ts:57-59` | contract + service | planned |
| BR3 | A line has a component, a quantity, and the flag "use size calc". Quantity: 0.000001 or more, below 1,000,000,000,000, at most 6 decimals. The flag defaults to off. | inventory #3 | contract | planned |
| BR4 | The description is optional, trimmed, and at most 500 characters. | inventory #4 | contract | planned |
| BR5 | A recipe belongs to a live FG item. An item in Trash takes no recipe change. The statuses that the recipe screen shows and accepts are pending Q4. | inventory #5; D11 | service | pending Q4 |
| BR6 | A component is a live item with Others off. Its type is pending Q1 (today: RM only). A component equal to the recipe's own FG item is refused. | inventory #6, #30; Practice (circular reference) | service + import | pending Q1 |
| BR7 | The quantity of a line is in the unit of its component item. A line has no unit of its own. | inventory #8 | contract + UI | planned |
| BR8 | With the flag on, the need of a line is demand × quantity × the size of the FG item. The size of an FG item is required, so the factor is never missing. Example: demand 100, quantity 0.9, size 30 gives 2,700. S3a stores and exports the flag only; no reader uses it yet. | inventory #9; `data.md` CHECK `size_id IS NOT NULL` for FG | contract + DB | planned |
| BR9 | A save replaces the description and all lines in one atomic write. The FG item row is locked during the write. The activity log gets CREATE when the recipe had no lines, otherwise UPDATE. | inventory #1, #10, #26 | service | planned |
| BR10 | Delete removes the recipe and its lines. The FG item stays. A delete of a missing recipe answers 404. | inventory #11; ASSUMPTION A3 (hard delete, as today) | service | planned |
| BR11 | A saved line whose component is no longer eligible (Trash or Others on) stays visible and is flagged "tidak valid". A save that still holds it is refused until the user removes it. | inventory #12; Practice (inactive component) | service + UI | planned |
| BR12 | `item:recipe:read` guards list, detail, export, and print. `item:recipe:write` guards save, delete, component lookup, and import. Every role that holds `forecast:recipe:<action>` also gets `item:recipe:<action>`. | inventory #14; parent BR15 and issuance BR15 (user, 2026-11-27); ASSUMPTION A1 | route + data migration | planned |
| BR13 | The list has two tabs ("Sudah Ada Resep", "Belum Ada Resep"). Search matches the FG SKU, the FG name, the component SKU, and the component name. Filters: category, size, status. Sort: FG SKU, FG name, last update (default: newest first; an FG item without recipe uses its own update time). The list is paged with the ADR 0013 window. An invalid URL value falls back to its default. | inventory #15; parent BR16, BR27 | API + UI | planned (list mode: round 2) |
| BR14 | A list row expands to its lines in saved order. The row shows the line count and the last update with its author. | inventory #16 | UI | planned |
| BR15 | Export CSV and print follow the table report: a column picker, scope all filtered rows or selected rows, at most 50,000 emitted rows, a read-only snapshot, and a 409 when the selection changed. The default CSV columns are the import columns, so an export file imports again. Cells that start with a formula character are protected. | inventory #18, #19; parent BR11, BR25 | report | planned |
| BR16 | Import runs as preview, then execute in the worker. The file limit is 10 MiB and 50,000 data rows. The worker writes in chunks and re-checks the FG item and the components under row locks. | inventory #20, #25 | import job | planned |
| BR17 | The import groups rows by FG SKU. One invalid row skips the whole group. The description must be equal in all rows of a group. A missing or longer than 255 characters FG SKU is a row error outside any group. | inventory #21 | import preview + job | planned |
| BR18 | An import row is an error when: the FG SKU is unknown, belongs to an item that BR5 excludes, or is not an FG item; the component SKU is unknown or not eligible (BR6); the quantity is not digits with at most 6 decimals; or the flag is not exactly `TRUE` or `FALSE`. | inventory #22; issuance BR9 | import | pending Q1, Q4 |
| BR19 | Import has two modes. Replace removes the old lines of every valid group and takes the CSV description. Append keeps the old lines and adds the CSV lines; a populated recipe keeps its description. | inventory #23 | import job | planned |
| BR20 | One preview session has one effect. A second execute of the same session returns the same job. A different mode answers 409. Another user's session answers 404. | inventory #24, #32 | import service | planned |
| BR21 | The key columns of the import file name the SKU of the FG item and of the component. The header names are pending Q2. A file without a required header is refused as a whole. | inventory #20; parent README round 3 ("everything is SKU") | contract + import | pending Q2 |
| BR22 | The current recipes move by CSV: the user exports from the current screen and imports into item recipes. A line maps by SKU: FG code to the FG item, RM barcode to the component item. A group whose SKU has no eligible item is skipped with a row error that names the SKU. The import creates no item. | user, 2026-11-30; issuance BR19 (same pattern) | SOP + import | planned |
| BR23 | No existing module reads or writes the item recipe in S3a. The current recipe, its screens, and its readers keep their behavior. The current recipe stays the source for the forecasts until S3b and S8. Before the readers move, the user imports the current export again in Replace mode. The current menu is relabeled "Resep (BOM) (Lama)" during the transition. | user, 2026-11-30; parent BR18; issuance BR16 and BR19; ASSUMPTION A4 | tests of those modules + SOP | planned |
| BR24 | Every save, delete, import preview, import execute, print, and CSV report writes the activity log. | inventory #26; AGENTS.md → Backend rules | controller | planned |
| BR25 | The sidebar shows a new recipe menu for a user with `item:recipe:read`, beside the relabeled current menu. | parent BR13; issuance BR16; ASSUMPTION A4 | UI | planned |
| BR26 | Item permanent delete, Clean Trash, and retention treat an item that has a recipe or is a component as referenced. The exact handling is pending Q3. | issuance BR13; D11 "unreferenced rows" (`rules.md:119`) | service + job + DB FK | pending Q3 |
| BR27 | The item FG Builder has an optional recipe step that saves the recipe with the rules BR1–BR9. The step picks existing component items. Inline creation of a component is pending Q5. | parent README Clarifications round 4 (user, 2026-11-27); `builder.service.ts:150-225` | UI + service | pending Q5 |

## Acceptance criteria

Examples use these items. FG items: `GOR-30` (size 30, ACTIVE), `MYS-50` (DISCONTINUE), `NEW-01` (NEW_LAUNCHING), `KEM-GIF` (gift card, ACTIVE), `GS15-B` (ACTIVE). RM items: `FO-AAA` (unit ML), `BTL-30` (unit PCS), `ATM-10` (Others on), `OLD-01` (in Trash).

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
| AC9 | BR6 | Given `GS15-B` and the FG item `KEM-GIF`, when a user saves `KEM-GIF` 1 as a line of `GS15-B`, then the save succeeds. When the user saves `GS15-B` as a line of `GS15-B`, then it is refused | `/item/recipe` | route test (pending Q1) |
| AC10 | BR7 | Given the line `FO-AAA` 0.9, when the list expands the row, then the line shows the unit "ML" of `FO-AAA` | `/item/recipe` | UI test |
| AC11 | BR8 | Given `GOR-30` (size 30) and the line `FO-AAA` 0.9 with the flag on, when the recipe is read and exported, then the line shows the flag on and the CSV cell `TRUE`. The need for demand 100 is 100 × 0.9 × 30 = 2,700, as a documented rule for later readers | `/item/recipe` | route + export test |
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
| AC22 | BR15 | Given a description that starts with `=`, when the CSV exports, then the cell is protected. After the import of that file, the stored description is the original text | `/item/recipe` | export + import test |
| AC23 | BR15 | Given a print of 2 selected recipes, when one of them is deleted before the request, then the API answers 409 and the user selects again. An export that would emit 50,001 rows answers 400 | `/item/recipe` | route test |
| AC24 | BR16 | Given a valid file of 3 groups, when the user previews and executes it, then the result shows 3 created groups and the recipes exist | `/item/recipe/import` | import test |
| AC25 | BR16 | Given a file of 10 MiB plus 1 byte, when it is uploaded, then the API answers 413. A file with 50,001 data rows answers 413. A file without the header `QUANTITY` answers 400 "Header wajib 'QUANTITY' tidak ditemukan" | `/item/recipe/import` | import test |
| AC26 | BR17 | Given two rows of `GOR-30` with different descriptions, when the preview runs, then both rows show an error, the group is skipped, and the groups of other FG items stay valid | `/item/recipe/import` | import test |
| AC27 | BR17 | Given a group `GOR-30` with one valid row and one row with the quantity `1.5.5`, when the user executes, then `GOR-30` is skipped as a whole and a valid group `MYS-50` is applied | `/item/recipe/import` | import test |
| AC28 | BR18 | Given rows with an unknown FG SKU, an RM item as the FG SKU, `GOR-30` in Trash, an unknown component, a component with Others on, the quantity `1,5`, and the flag `YA`, when the preview runs, then each row has its own error | `/item/recipe/import` | import test |
| AC29 | BR19 | Given `GOR-30` with the lines `FO-AAA` and `BTL-30`, when a Replace import holds the line `ATM-20` (an RM item) and the description "Baru", then `GOR-30` has only `ATM-20` and the description "Baru", and the result says "replaced". For an FG item without lines, the result says "created" | `/item/recipe/import` | import test |
| AC30 | BR19 | Given the same recipe, when an Append import holds `ATM-20`, then `GOR-30` has `FO-AAA`, `BTL-30`, `ATM-20` in this order, and the old description stays | `/item/recipe/import` | import test |
| AC31 | BR20 | Given an executed session, when the same user executes the same session again, then the API returns the same job and no line is added. With another mode the API answers 409. A second user answers 404 | `/item/recipe/import` | import test |
| AC32 | BR21 | Given a file with the old header `FG CODE` (answer to Q2 decides the new names), when the preview runs, then the whole file is refused with a header error | `/item/recipe/import` | import test (pending Q2) |
| AC33 | BR22 | Given a current export of 3 recipes, the two key headers renamed, and an item for each SKU, when the user imports it in Replace mode, then each item recipe has the lines, quantities, and flags of the file | `/item/recipe/import` | import test + QA black box |
| AC34 | BR22 | Given one file row with the component SKU `X-99` and no item `X-99`, when the user executes, then that FG group is skipped with a row error that names `X-99`, the other groups apply, and no item is created | `/item/recipe/import` | import test |
| AC35 | BR6, BR22 | Given a file row of `GOR-30` with the component `GOR-30` (the old pair line), when the preview runs, then the row is an error. After the user removes the row, the group is valid | `/item/recipe/import` | import test (pending Q1) |
| AC36 | BR6, BR22 | Given the good `A10M-GOR` that exists as the FG item `A10M-GOR` and as the RM item `A10M-GOR-RM`, and a file row of `GOR-30` with the component `A10M-GOR` (the atomizer in the old file), when the preview runs, then the result follows the answer to Q1: an error "tipe salah" for RM only; an accepted FG component for Q1 option 1 | `/item/recipe/import` | import test (pending Q1) |
| AC37 | BR23 | Given `GOR-30` with an item recipe, when a user saves the item recipe, then the current recipe of the same FG (table `fg_recipes`) does not change | API | route test |
| AC38 | BR23 | Given the API and web test suites of every existing module, when they run after S3a, then they pass without a change to those modules' code | - | full `bun run --cwd apps/api test` |
| AC39 | BR24 | Given one successful save, delete, import preview, import execute, print, and CSV report, when each finishes, then the activity log has exactly one row per action | - | route test |
| AC40 | BR25 | Given a user with `item:recipe:read`, when the sidebar renders, then it shows the new recipe menu and the current menu as "Resep (BOM) (Lama)" | sidebar | UI test |
| AC41 | BR26 | Given `GOR-30` in Trash with a recipe, when a user with `item:fg:delete` deletes it permanently, then the result follows the answer to Q3. Under option 1 the API answers 409 and the item stays | `/item/fg` (tab Sampah) | route test (pending Q3) |
| AC42 | BR26 | Given the RM item `FO-AAA` in Trash that is a component, when Clean Trash runs, then `FO-AAA` stays and the result reports 1 skipped. The retention job does not archive it | `/item/rm` (tab Sampah) | route + job test (pending Q3) |
| AC43 | BR5 | Given `NEW-01` (NEW_LAUNCHING), when a user opens the list, saves a recipe, or imports a row for it, then the result follows the answer to Q4. Under option 2 it does not show, the save answers 404, and the import row is an error | `/item/recipe` | route + import test (pending Q4) |
| AC44 | BR5 | Given `MYS-50` (DISCONTINUE) without a recipe, when a user saves a recipe, then the save succeeds. The status filter "Discontinue" lists it | `/item/recipe` | route + UI test |
| AC45 | BR27 | Given the item FG Builder in edit mode for `GOR-30`, when the editor fills the step "Resep" and saves, then the recipe equals the result of AC1 | `/item/fg` (FG Builder panel) | UI + route test (pending Q5) |

QA scope: report needed: black box AC1–AC45, white box BR1–BR27.

## Abuse cases

The module touches imports, exports, and permissions. It touches no money and no stock.

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Tampered line | A client sends a negative quantity, a quantity with 7 decimals, or the flag as a string | 422 `VALIDATION_ERROR`; no line changes | BR3, H02 | contract + route test | planned |
| AB2 | Formula in CSV | A description, an item name, or a SKU starts with `=` | The export protects it; the SKU rule refuses it at create | BR15, BR21, export-csv | export test | planned |
| AB3 | Import double execute | The same session is executed twice, or twice in parallel | One effect; the second call returns the same job | BR20, S11 | import test | planned |
| AB4 | Parallel saves | Two saves of the same recipe run at once | The FG item lock serializes them; the recipe holds one complete list, never a mix | BR9, D12, D14 | race test | planned |
| AB5 | Component to Trash during a save | A save of a line that uses `FO-AAA` runs while `FO-AAA` moves to Trash | The save locks the component `FOR SHARE` and re-reads `deleted_at`. Either the save is refused, or the Trash waits. No line points to a trashed component after the commit | BR6, BR11, L354 | race test | planned |
| AB6 | Foreign import session | User B sends the `import_id` of user A | 404; no detail of A | BR20 | import test | planned |
| AB7 | Oversized input | A file over 10 MiB, over 50,000 rows, or an export over 50,000 emitted rows | 413 for the upload; 400 for the export | BR15, BR16, S06, S18 | import + export test | planned |
| AB8 | No permission | A token without the key calls a read or write route | 403; without a token 401 | BR12, S01 | route test | planned |
| AB9 | Own-item or wrong-type component | A client sends the FG item as its own component, or an RM item as the FG | Refused; no line | BR6, BR18 | route + import test | pending Q1 |
| AB10 | History loss | A user deletes an item that has a recipe or is a component, or retention runs on it | Handled as the answer to Q3; no silent loss of lines | BR26, D11 | route + job test | pending Q3 |
| AB11 | SKU collision link | An old row with a colliding code matches an item of the other good | The result follows Q1; the preview shows the matched item so the user can check | BR22 | import test | pending Q1, O7 |

## SOP decisions

None yet. `feature-design` fills this section (D11 for the recipe delete, D12 for the lost update, D14 for the locks).

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | user 2026-11-30 (approach and context); Problem and impact |
| C2 | Actors, permissions, scope | Partial | keys `item:recipe:*` by the pattern of issuance BR15 (ASSUMPTION A1); not confirmed for this slice |
| C3 | Scope and non-goals | Partial | non-goals from the user (2026-11-30); builder step (Q5) and BOM columns (A2) open |
| C4 | Rules and examples | Partial | BR1–BR27 with AC1–AC45; BR5, BR6, BR18, BR21 wait for Q1, Q2, Q4 |
| C5 | Data, lifecycle, delete strategy | Partial | recipe delete hard (A3); item delete handling waits for Q3 (D11) |
| C6 | States and transitions | Partial | the recipe has no state; the FG item statuses that it accepts wait for Q4 |
| C7 | UX flow and list mode | Partial | the flow of the current screen (inventory #15–#17); list mode asked in round 2 (AGENTS.md → Open decisions) |
| C8 | Edge, failure, and abuse cases | Partial | AB1–AB11; cycle depth (O4) and lost update (O5) open |
| C9 | Integrations and background work | Clear | import queue and worker (inventory #20, #25); no sheet sync, no Integration API (Codebase findings) |
| C10 | Non-functional, privacy, compliance | Clear | limits 10 MiB, 50,000 rows, export cap 50,000 (inventory #18, #20); activity log (BR24); no personal data |
| C11 | Impact on modules and the contract | Clear | new item paths only; permission registry, sidebar, item delete paths; 19 reader files stay unchanged (Codebase findings) |
| C12 | Terminology | Partial | "item recipe", "line", "component" are new terms; `docs/product-context.md` gets them in design |
| C13 | Completion signal | Partial | AC33 and AC38; three groups of AC wait for Q1–Q5 |

## Clarifications

### Session 2026-11-30

(no answers yet; round 1 is open)

## Open questions

Round 1 (to the user, at most 5, ordered by impact):

- Q1 — Component types and the own-item pair line — owner: user, blocks: BR6, BR18, AC9, AC35, AC36, AB9, AB11
- Q2 — Names of the import key headers — owner: user, blocks: BR21, AC32
- Q3 — Recipes and item delete, Clean Trash, retention — owner: user, blocks: BR26, AC41, AC42, AB10
- Q4 — `NEW_LAUNCHING` FG items — owner: user, blocks: BR5, BR18, AC43
- Q5 — Recipe step in the item FG Builder — owner: user, blocks: BR27, AC45

Later rounds (each has a default if the user says "cukup"):

- O1 — List loading mode of the recipe list (AGENTS.md → Open decisions). Default: paged with the ADR 0013 window, as the current list (`recipe.schema.ts:114`) and as S1b (issuance BR20).
- O2 — Menu and screen names, and the label of the old menu. Default: new "Resep (BOM)" beside "Resep (BOM) (Lama)" (ASSUMPTION A4).
- O3 — Duplicate lines of the same component in one recipe. Default: allowed, as today, so the move loses nothing. The 8 repeated pairs of the dev data floor per line in the forecast; a merge changes the sum.
- O4 — Cycle depth if FG items can be components (Q1 option 1): refuse only the own item, or refuse any loop (A holds B holds A). Default: refuse any loop. [Guessing]
- O5 — Lost update control: save sends the item `version` and a stale save answers 409 `STALE_VERSION` (parent AB6, D12), or last save wins as today. Default: 409, as the item master.
- O6 — Preview shows the matched item name next to the SKU, so the user sees a collision (O7). Default: yes. [Guessing]
- O7 — Handling of the 7 collided SKUs in the move: the user edits the file rows by hand (as issuance A4). Default: by hand.
- ASSUMPTION A1 — Keys `item:recipe:read` and `item:recipe:write`, granted by migration from `forecast:recipe:*`. Source: issuance BR14, BR15.
- ASSUMPTION A2 — S3a has no BOM calculation columns, no period parameters, and no material detail page. Items have no forecast, safety stock, or stock. They come with S3b and S8. Source: `recipe-bom.shared.ts:94-117`. Needs the user's confirmation, because the task says "reuse the calculation".
- ASSUMPTION A3 — Delete of a recipe is a hard delete, as today (`recipe.service.ts:229`). The recipe is child data of the FG item, with no Trash of its own.
- ASSUMPTION A4 — The old menu is relabeled "Resep (BOM) (Lama)", and the new menu sits beside it. Source: issuance BR16.
