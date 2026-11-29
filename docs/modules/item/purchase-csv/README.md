# Item purchase columns in CSV and print

Status: implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)); QA next (slice S2B of the item master, branch `feature/item-purchase-csv`, from `origin/staging` ac21ce24f)
Owner modules: backend `apps/api/src/modules/application/item/` (import, report); contract `packages/shared/src/item/`; frontend `apps/web/src/features/item/`
Design: [ui.md](ui.md) (SA), [api.md](api.md), [data.md](data.md), [flow.md](flow.md) (ARC), 2026-11-29
Parent: [item module README](../README.md) (BR10, BR11, BR23–BR25). Purchase data: [purchase README](../purchase/README.md) (BR1–BR17, AB5). Slice list: [slices-todo.md](../slices-todo.md) → S2B

## Purpose

Slice S2 stores the supplier rows of an item and the FG item setting "Rencanakan Pembelian". Its import CSV, export CSV, and print keep the slice 1 columns (purchase BR16). Slice S2B adds the purchase data to all three, so that an editor fills the purchase data of many items by CSV and an export file imports again without edits (parent BR11).

## Problem and impact

- **Problem.** An editor enters supplier rows one item at a time in the side panel. The local development database has 446 RM with supplier links (purchase README → Codebase findings). Entering them by hand item by item is slow. The export and the print do not show the purchase data.
- **Who has it.** Master data editors of the FG item and RM item screens.
- **Outcome.** The item import CSV sets the purchase data and the setting. The item export CSV and the print show them. An export file imports again without a row error and without a change to the data.
- **Success signal.** In staging, an editor exports the RM item CSV, adds the supplier code, price, and currency of some items, imports the file, and sees the supplier rows on the item detail. A second import of the same file changes nothing.
- **Non-goals.** See Scope → Out of scope.
- **Affected modules and data.** Changed: `item` (import preview and worker, report CSV and print, contract, import and list screens). Read only: `suppliers`. No schema change is expected: `item_suppliers` and `items.plan_purchase` exist from S2.

## Codebase findings

Discovery on `origin/staging` ac21ce24f, 2026-11-29.

- Exists: one column set per type serves the template, the import, and the export: `ITEM_CSV_COLUMNS` (`packages/shared/src/item/import/import.schema.ts:7-10`). The report column keys follow the same order (`packages/shared/src/item/item.schema.ts:13-18`), and the header of a report key is found by position (`apps/api/src/modules/application/item/shared/item-report.shared.ts:30-34`). The web template and the column picker read these lists (`apps/web/src/features/item/import/import-view.ts:17-18`, `apps/web/src/features/item/components/item-report-columns.ts:7-24`).
- Exists: one item per CSV row. A SKU on two or more rows makes every such row a row error (parent BR24, `apps/api/src/modules/application/item/import/import.service.ts:147-158`).
- Exists: the import refuses an unknown header and accepts a file without an optional column (`import.service.ts:56-67,132-136`). A slice 1 file therefore stays valid when new optional columns are added.
- Exists: an empty `OTHERS` cell keeps the stored value on update (`import.service.ts:77-78`).
- Exists: the import worker runs batches of 500 rows, one transaction per batch, and knows only `actorEmail` (`apps/api/src/modules/application/item/import/queue/item-import.worker.ts:24-25`; `import.service.ts:203`). It has no permission context today.
- Exists: the export keeps one row per item. Name, category, and description carry the reversible marker `'ERP-TEXT:` (`import.schema.ts:13-23`). Every other text cell that starts with `=`, `+`, `-`, `@`, tab, or CR gets a `'` prefix (`item-report.shared.ts:134-145`). The export filter already takes the supplier read access (`item-report.shared.ts:78-82`).
- Exists: the print uses the same report rows and columns (`apps/web/src/features/item/item-print.ts:9`).
- Exists, old RM import (`inventory/rm`): one row per RM with one supplier, by supplier code. A duplicate barcode in the file is a row error (`apps/api/src/modules/application/inventory/rm/import/import.service.ts:233-241`). The file supplier becomes the preferred link; the other links stay (merge). A new link takes the supplier currency; an existing link keeps its currency (`apps/api/src/modules/application/inventory/rm/import/bulk/bulk.upsert.ts:306-341`). An unknown or trashed supplier code is a row error (`import.service.ts:149-153`). Without fragrance access, a file that touches a fragrance supplier or an RM with a fragrance link refuses the whole import with 403 (`import.service.ts:300-302`, `bulk.upsert.ts:147-149`). The old import has no `CURRENCY` column.
- Exists, old RM export to Google Sheets: the preferred supplier only, else the oldest link: code, currency, price, MOQ, lead time (`apps/api/src/modules/application/inventory/rm/sheet/sheet.utils.ts:11-35`).
- Exists: supplier `code` is unique, at most 15 characters, letters, digits, and `-` (`apps/api/prisma/schema.prisma:777`, `packages/shared/src/suppliers/supplier.schema.ts:11-18`). A code can start with `-`, so the export prefixes it with `'`, and an import of that cell must remove the prefix.
- Exists: S2 writers for supplier rows: lock order supplier → item → rows, fragrance check after the item lock (`apps/api/src/modules/application/item/shared/item-supplier.shared.ts`). Limits: at most 5 rows, one preferred, a supplier once per item, unit price 0 to 1,000,000,000 with 4 decimals, currency required, MOQ ≤ 1,000,000,000 with 2 decimals, lead time 1 to 36,500 (`packages/shared/src/item/item-supplier.schema.ts`, purchase BR4, BR5).
- Exists: the import number parser removes `,` and spaces, then reads `.` as the decimal point (`packages/shared/src/lib/sanitize-number.ts:5-8`). The export writes `2500.5`, so the round trip holds. A hand-typed Indonesian value `2.500,5` reads as 2.5005, not 2500.5, without an error. The old RM import has the same parser.
- Data (local development database `flamboyan`, read-only, 2026-11-29; not production): 39 suppliers, 11 fragrance, 1 in Trash; no supplier code or name starts with a formula character; currencies IDR 16, USD 19, CNY 4. 2 RM have supplier links but no preferred link.
- Practice: supplier terms are imported per item and supplier pair. Odoo imports vendor pricelist lines by the vendor ID: a known ID updates the line, an unknown one creates a new line. Source: Odoo 10 documentation, "How to import supplier pricelists", <https://www.odoo.com/documentation/user/10.0/purchase/purchases/master/import.html> (search result, 2026-11-29). Forum reports show duplicate vendor lines on a re-import without the ID column, <https://www.odoo.com/hi_IN/forum/help-1/duplicate-seller-idsid-field-every-time-product-is-re-imported-156316>.
- Practice: an SAP purchasing info record is one record per material and vendor, created from the vendor number and the material number. Source: SAP Help, "Creating Info Records", <https://help.sap.com/saphelp_46C/helpdata/EN/75/ee105655c811d189900000e8322d00/content.htm> (search result, 2026-11-29).
- Practice: CSV injection triggers are `=`, `+`, `-`, `@`, tab, CR, and LF, plus full-width variants; a `'` prefix is the common mitigation. Source: OWASP, "CSV Injection", <https://owasp.org/www-community/attacks/CSV_Injection>; MITRE CWE-1236, <https://cwe.mitre.org/data/definitions/1236>. The item `escapeCell` does not prefix a leading LF (`item-report.shared.ts:140`).

## Challenge (weak points of the request)

1. **One row per item against up to 5 supplier rows.** Parent BR24 allows a SKU on one row only. The supplier columns of one row hold one supplier. A full round trip of 5 rows needs numbered columns or a separate supplier file. Evidence: `import.service.ts:147-158`, purchase BR4.
2. **Practice keys supplier terms per item and supplier.** Odoo and SAP import them as one line per pair, apart from the product master. The old RM import put one supplier on the RM row. The user knows the old RM file; the practice gives full fidelity. Evidence: Practice lines above.
3. **The worker has no permission context.** BR8 (fragrance access) must hold in the worker, which knows only the actor email. Evidence: `import.service.ts:203`.
4. **"Imports again without edits" depends on the update rule.** With one supplier per row, the round trip is clean only when the import merges (keeps the other rows), and the export writes the row that the import treats as preferred. 2 RM in development have links without a preferred one.
5. **Print width.** The FG print grows from 9 to about 15 columns. The column picker exists (parent BR25), so the editor can hide columns.

## Actors and permissions

| Actor | Can | Permission key | Scope (S05) | Status |
|---|---|---|---|---|
| Master data editor | Import FG items with the purchase columns | `item:fg:write` (exists) | global master data | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| Master data editor | Import RM items with the purchase columns | `item:rm:write` (exists) | global master data | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| Master data editor | Export and print FG / RM items with the purchase columns | `item:fg:read` / `item:rm:read` (exists) + `supplier:read` / `supplier:fragrance:read` per supplier cell | global master data | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| Master data editor | Import a row that touches a fragrance supplier | the write key above + `supplier:fragrance:read` | global master data | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |

No new permission key. A general supplier on an import row needs no `supplier:read`, as in the S2 form (`item-supplier.shared.ts:19-25,66-72`). A system position passes every permission check.

## Scope

In scope (S2B):
- Item import CSV, FG and RM: the preferred supplier columns; FG: the column `PLAN PURCHASE`.
- Item export CSV and print, FG and RM: the same columns, in the column picker.
- The rule "exactly one preferred row" on the S2 contract, the S2 form, and the data (BR9). It changes purchase BR4.
- Formula neutralization of the supplier code and name cells in the export (purchase AB5), and a leading LF in every export text cell.

Out of scope:
- Non-preferred supplier rows in a CSV file. The side panel keeps them (user Q1).
- Removing a supplier row or creating a new supplier by import (user Q2, Q3).
- A separate supplier CSV file per item and supplier pair (user Q1).
- An activity log row per item for import changes (user Q9).
- The old RM import and export (`inventory/rm`), and every reader of the purchase data (purchase BR17, slices S3 and S4).

## Business rules

| ID | Rule | Source | Enforced in | Status |
|---|---|---|---|---|
| BR1 | The FG item CSV adds the columns `PLAN PURCHASE`, `SUPPLIER`, `SUPPLIER NAME`, `PRICE`, `CURRENCY`, `MOQ`, and `LEAD TIME`. The RM item CSV adds the same columns without `PLAN PURCHASE`. Every new column is optional on import, so a slice 1 file imports as before. | user Q1, Q3, Q7, 2026-11-29; `import.service.ts:56-67,132-136` | contract + import preview | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| BR2 | One CSV row holds one item and, in the supplier columns, its preferred supplier row only. Parent BR24 (one row per SKU) stays. | user Q1 | contract | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| BR3 | `SUPPLIER` holds the supplier code. `SUPPLIER NAME` is information: the export and the print write it, the import ignores it. An unknown code, or a code of a supplier in Trash, is a row error. The import never creates a supplier. | user Q3; old RM import `import.service.ts:149-153`; purchase BR7 message | import preview + worker | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| BR4 | A filled `SUPPLIER` adds or updates that supplier row of the item with the cells of the row and marks it preferred. The old preferred row loses the mark. The other supplier rows stay. A row with every supplier cell blank leaves the supplier rows as they are. The import never removes a supplier row. | user Q2; old RM import `bulk.upsert.ts:306-341` | import worker | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| BR5 | With `SUPPLIER` filled, `PRICE` is required (purchase BR5 limits). `PRICE` and `MOQ` accept digits with `.` as the decimal point only; a cell with `,` is a row error "Gunakan titik untuk desimal, tanpa pemisah ribuan". A blank `CURRENCY` gives a new row the supplier currency and keeps the currency of an existing row; a filled one must be a known currency. A blank `MOQ` or `LEAD TIME` stores no value; a filled one follows purchase BR5. `PRICE`, `CURRENCY`, `MOQ`, or `LEAD TIME` with `SUPPLIER` blank is a row error. | user Q8, Q10; purchase BR5; old RM import `bulk.upsert.ts:313-315`; `sanitize-number.ts:5-8` | contract + import preview | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| BR6 | A row that adds a new supplier to an item with 5 supplier rows is a row error. | purchase BR4 | import preview + worker | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| BR7 | `PLAN PURCHASE` takes `TRUE` or `FALSE`. A blank cell keeps the stored setting on update and gives off on create, as `OTHERS`. An FG row with `SUPPLIER` filled needs the setting on after the row: `TRUE` in the row, or blank and stored on. `FALSE` on an item that keeps supplier rows is a row error. An RM file with the header `PLAN PURCHASE` is refused as an unknown header. | user Q5, Q7; purchase BR1, BR6; `import.service.ts:56-67,77-78` | contract + import preview + worker | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| BR8 | Without `supplier:fragrance:read`, a row whose `SUPPLIER` is a fragrance supplier, or a row with `SUPPLIER` filled for an item that has a fragrance supplier row, is a row error. The other rows run. A row with blank supplier cells may still change the item fields of an item with a fragrance row. The check holds in the preview and in the worker. | user Q4; purchase BR8 and DESIGN r1 A1 | import preview + worker | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| BR9 | An item with one or more supplier rows has exactly one preferred row. The API refuses a supplier list without one preferred row. The form marks the first added row as preferred. When the editor removes the preferred row, the form marks the first remaining row. The preferred toggle of the only preferred row cannot turn off. A data migration marks the oldest row preferred on each item that has rows and no preferred row. | user Q6, Q6b, Q6c, 2026-11-29; changes purchase BR4 | contract + service + form + data migration + DB constraint trigger | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| BR10 | The export and the print keep one row per item. The supplier columns show the preferred row. They are blank when the item has no supplier row, or when the actor cannot read the preferred supplier (purchase BR8). An export file imports again without a row error and without a change to the purchase data. | parent BR11; user Q6; purchase BR8 | report + import | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| BR11 | The CSV export and print column picker lists the new columns. Its default holds every column, so a default export imports again. | parent BR25; `item-report.shared.ts:85` | contract + UI | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| BR12 | The export writes the supplier code and the supplier name so that a spreadsheet does not run them as a formula. The import reads an exported supplier code back unchanged. Every export text cell that starts with LF is neutralized too. | purchase AB5; OWASP CSV Injection; `supplier.schema.ts:11-18` (a code can start with `-`) | report + contract | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| BR13 | In Skip mode, an existing SKU is skipped with its purchase columns; a new SKU gets its supplier row and setting. | parent BR23 | import worker | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| BR14 | An import execute writes one activity log row, as today. Purchase BR15 (values before and after) applies to the form, not to the import. Export and print log as today. | user Q9; parent BR17; `import.controller.ts:27-31` | controller | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| BR15 | An import and a side panel edit of the same item can run at the same time. The supplier rules (BR6, BR7, BR8, BR9, purchase BR4) hold after both. The import raises the item version, so a side panel save with the old version is refused with 409 `STALE_VERSION`. | purchase D12, D14; `bulk.upsert.ts:141` | import worker + service | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| BR16 | No other module changes. The old RM import and export keep their behavior. | purchase BR17 | tests of those modules | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |

## Acceptance criteria

Examples use RM items `BTL-30` "Botol 30ML", `LBL-01` "Label", `FO-AAA` "Fragrance AAA"; FG items `GOR-30` and `GOR-50`; suppliers `KJ-01` PT Kaca Jaya (general, IDR), `CBB-01` CV Botol Baru (general, IDR), `AP-01` Aroma Prima (fragrance, USD), and `OLD-01` (general, in Trash).

| ID | Rule | Given / when / then | Screen | Covered by |
|---|---|---|---|---|
| AC1 | BR1 | Given a slice 1 RM file with 8 columns and a row for `BTL-30`, when the preview runs, then it shows no header error and `BTL-30` is "update"; after execute, the supplier rows of `BTL-30` are unchanged | `/item/rm/import` | import test |
| AC2 | BR1, BR7 | Given an RM file with the header `PLAN PURCHASE`, when the preview runs, then the file is refused with "Header 'PLAN PURCHASE' tidak dikenal untuk item RM" | `/item/rm/import` | import test |
| AC3 | BR2, BR4 | Given `BTL-30` with `KJ-01` preferred (2500.5 IDR) and `CBB-01` (2400 IDR), when a row `BTL-30` has `SUPPLIER` = `CBB-01`, `PRICE` = 2600, then after execute `BTL-30` has 2 rows: `CBB-01` preferred at 2600 and `KJ-01` not preferred at 2500.5 | `/item/rm/import` | import test |
| AC4 | BR4 | Given `BTL-30` with the 2 rows of AC3, when a row `BTL-30` has every supplier cell blank and a new `NAME`, then after execute the name changes and the 2 rows and the preferred mark do not | `/item/rm/import` | import test |
| AC5 | BR4, BR9 | Given no item `BTL-50`, when a row `BTL-50` has `SUPPLIER` = `KJ-01`, `PRICE` = 3000, then after execute `BTL-50` exists with 1 row, `KJ-01`, preferred, 3000 IDR | `/item/rm/import` | import test |
| AC6 | BR3 | Given a row with `SUPPLIER` = `ZZ-99` (no such code) and a row with `SUPPLIER` = `OLD-01`, when the preview runs, then the first row has the error 'Supplier code "ZZ-99" tidak ditemukan' and the second "Supplier sudah dihapus, restore dulu via halaman Supplier" | `/item/rm/import` | import test |
| AC7 | BR3 | Given a row `BTL-30` with `SUPPLIER` = `KJ-01` and `SUPPLIER NAME` = "Nama Lain", when execute runs, then the row links to `KJ-01` and the supplier name stays "PT Kaca Jaya" | `/item/rm/import` | import test |
| AC8 | BR5 | Given rows with `SUPPLIER` = `KJ-01` and: `PRICE` blank; `PRICE` = 12.34567; `PRICE` = 100 and `LEAD TIME` = 0; `PRICE` = "2.500,5"; and a row with `PRICE` = 100 and `SUPPLIER` blank; when the preview runs, then each of the 5 rows is a row error; the fourth has "Gunakan titik untuk desimal, tanpa pemisah ribuan" | `/item/rm/import` | contract + import test |
| AC9 | BR5 | Given `FO-AAA` with an `AP-01` row in CNY and an editor with `supplier:fragrance:read`, when rows add `KJ-01` to `LBL-01` and update `AP-01` on `FO-AAA`, both with `CURRENCY` blank, then the new `LBL-01` row has IDR and the `FO-AAA` row keeps CNY | `/item/rm/import` | import test |
| AC10 | BR6 | Given `BTL-30` with 5 supplier rows, when a row adds a sixth supplier, then it is a row error "Maksimal 5 supplier per item"; a row with one of the 5 suppliers updates that row | `/item/rm/import` | import test |
| AC11 | BR7 | Given `GOR-30` with the setting off, when a row `GOR-30` has `SUPPLIER` = `KJ-01` and `PLAN PURCHASE` blank, then it is a row error; with `PLAN PURCHASE` = `TRUE`, then after execute the setting is on and `KJ-01` is the preferred row | `/item/fg/import` | import test |
| AC12 | BR7 | Given `GOR-30` with the setting on and 1 supplier row, when a row `GOR-30` has `PLAN PURCHASE` = `FALSE`, then it is a row error and the item keeps the setting and the row | `/item/fg/import` | import test |
| AC13 | BR7 | Given no item `GOR-50`, when a row `GOR-50` has `PLAN PURCHASE` blank and no supplier, then after execute `GOR-50` has the setting off | `/item/fg/import` | import test |
| AC14 | BR8 | Given an actor with `item:rm:write` and without `supplier:fragrance:read`, when rows are `BTL-30` with `SUPPLIER` = `AP-01`, `FO-AAA` (has an `AP-01` row) with `SUPPLIER` = `KJ-01`, and `FO-BBB` (has an `AP-01` row) with blank supplier cells and a new `NAME`, then the first two are row errors and the third updates the name | `/item/rm/import` | import test |
| AC15 | BR8 | Given that actor's preview of a row `LBL-01` with `SUPPLIER` = `KJ-01`, when `LBL-01` gets an `AP-01` row from the side panel before execute, then the worker fails that row with the fragrance error and writes no supplier row for it | - | worker test |
| AC16 | BR9 | Given `BTL-30`, when a supplier edit sends 2 rows without a preferred row, or 1 row without it, then the API refuses it with "Pilih satu supplier utama" | RM item form | contract test |
| AC17 | BR9 | Given the RM side panel with no supplier row, when the editor adds a row, then it is marked "Utama"; given 3 rows with row 2 "Utama", when the editor removes row 2, then row 1 is "Utama" | RM item form | UI test |
| AC18 | BR9 | Given item A with rows id 10 and id 11 and no preferred row, item B with a preferred row, and item C without rows, when the data migration runs, then row 10 is preferred, item B is unchanged, and item C has no row | - | migration test |
| AC19 | BR10 | Given `BTL-30` with preferred `KJ-01` (2500.5 IDR, MOQ 1000, lead time 14) and `LBL-01` without rows, when an editor with `supplier:read` exports the RM CSV, then `BTL-30` has `KJ-01`, "PT Kaca Jaya", 2500.5, IDR, 1000, 14 and `LBL-01` has blank supplier cells | RM item list | route test |
| AC20 | BR10 | Given `FO-AAA` with preferred `AP-01`, when an actor without `supplier:fragrance:read` exports and imports the file, then the `FO-AAA` supplier cells are blank and the `AP-01` row is unchanged after the import | RM item list | route + import test |
| AC21 | BR10 | Given 3 RM items and 2 FG items with supplier rows and the setting, when an editor exports each type and imports each file in Update mode, then the preview has no row error, and after execute the supplier rows, prices, currencies, MOQ, lead times, preferred marks, and settings are equal to the state before | FG and RM item lists | route + import test |
| AC22 | BR11 | Given the FG item list, when the editor opens the column picker, then it lists "Rencanakan Pembelian", "Kode Supplier", "Nama Supplier", "Harga", "Mata Uang", "MOQ", and "Lead Time"; a print with only "Kode Supplier" and "Harga" holds those 2 columns, and "Others" shows "Ya" or "Tidak" | FG item list | route + UI test |
| AC23 | BR12 | Given a supplier name "=HYPERLINK(\"x\")" and a supplier code "-AB1" on preferred rows, when the RM CSV is exported, then no cell starts with `=` or `-`, and an import of the file links the item to "-AB1" | RM item list | route + import test |
| AC24 | BR12 | Given a stored description that starts with LF (written directly to the database; the form and the import trim text), when the CSV is exported, then the cell does not start with an unescaped LF, and the import reads the description back trimmed, as every import text cell | RM item list | route + import test |
| AC25 | BR13 | Given `BTL-30` live, when a Skip mode row `BTL-30` has `SUPPLIER` = `CBB-01` and a row `BTL-60` (new) has `SUPPLIER` = `KJ-01`, then `BTL-30` is "dilewati" with its rows unchanged and `BTL-60` gets `KJ-01` preferred | `/item/rm/import` | import test |
| AC26 | BR14 | Given an import of 3 rows with supplier cells, when execute runs, then the activity log has one row for the import | - | route test |
| AC27 | BR15 | Given an editor opens `BTL-30` at version 3, when an import updates `BTL-30` and then the editor saves a supplier edit with version 3, then the save is refused with 409 `STALE_VERSION`, and `BTL-30` has one preferred row and at most 5 rows | RM item form | route test |
| AC28 | BR16 | Given the change, when the suites of the old RM import, RM Recommendation, PO, QC, and supplier run, then they pass without a change | - | existing suites |

QA scope: report needed: black box AC1–AC28, white box BR1–BR16.

## Abuse cases

The slice touches prices (money), permissions, and CSV output.

| ID | Case | Attack | Expected result | Rule | Test | Status |
|---|---|---|---|---|---|---|
| AB1 | Formula in a supplier cell | A supplier name starts with `=`, `+`, `-`, `@`, tab, CR, or LF; a code starts with `-` | The export cell does not run as a formula; the import reads the code back (AC23) | BR12, S06; purchase AB5 | route + import test | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| AB2 | Hidden fragrance supplier by import | An actor without `supplier:fragrance:read` puts a fragrance code in `SUPPLIER`, or changes the supplier of an item with a fragrance row | Row error in the preview and in the worker; no supplier row changes (AC14, AC15) | BR8, S10 | import + worker test | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| AB3 | Import against the side panel | An import and a side panel save change the same item at the same time | Never two preferred rows, more than 5 rows, a preferred-less item with rows, or an FG item with the setting off and rows (AC27) | BR15, D14 | route test (held-lock race) | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| AB4 | Setting on an RM file | An RM file adds the header `PLAN PURCHASE` | The file is refused (AC2) | BR7, purchase BR1 | import test | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| AB5 | Out-of-range or misread money | `PRICE` = 1e12 or -1; `MOQ` = 1e12; `LEAD TIME` = 99999; `PRICE` = "2.500,5" | Row error; nothing is written (purchase BR5 bounds, DB CHECKs, the comma refusal of BR5) | BR5 | contract test | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| AB6 | Supplier probing by error text | An editor without `supplier:read` sends codes to learn which suppliers exist | Same messages as the S2 form and the old RM import ("tidak ditemukan", "sudah dihapus"); the message holds the code and the fixed text only, no supplier name, price, or other data; accepted as low | BR3 | import test (message text) | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| AB7 | Hidden supplier in export | An actor without `supplier:read` or `supplier:fragrance:read` exports items with such preferred rows | The supplier cells are blank (AC20) | BR10, purchase BR8 | route test | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |

## SOP decisions

| Rule | Decision | Reason |
|---|---|---|
| H06 | The import contract adds optional columns; the export adds columns; BR9 tightens the S2 supplier list contract (a list with rows needs one preferred) | User Q6b. Only the ERP web app sends the supplier list; the data migration fixes stored rows first |
| D14 | The import worker locks suppliers, then items, then their supplier rows, as the S2 writer | purchase D14 |
| D09 | The import reads suppliers and existing supplier rows with a fixed number of queries per batch; the export reads supplier rows in the same snapshot | parent D09 |
| J04 | The job payload stays ids, mode, and actor. The supplier read access, taken at execute, lives in the owner-checked import state in Redis | [flow.md](flow.md) → Import execute; DESIGN r1 F1 |
| D13 | "Exactly one preferred": the partial unique index (at most one) and a deferred constraint trigger (at least one), after the data migration; the contract refine gives the message first | [data.md](data.md) → Constraint trigger; DESIGN r1 F2 |
| S06 | Supplier code and name go through the reversible marker; `escapeCell` adds LF | OWASP CSV Injection; BR12 |

## Coverage

| # | Category | Status | Source |
|---|---|---|---|
| C1 | Problem and outcome | Clear | Problem and impact; slices-todo S2B; user, 2026-11-29 |
| C2 | Actors, permissions, scope | Clear | Actors table; no new key; BR8 in preview and worker (user Q4); global master data, no organization scope (S09) |
| C3 | Scope and non-goals | Clear | Scope; user Q1, Q2, Q3, Q9 |
| C4 | Rules and examples | Clear | BR1–BR16, AC1–AC28 |
| C5 | Data, lifecycle, delete strategy | Clear | No new table; merge rule BR4; the import never removes a row; data migration BR9 |
| C6 | States and transitions | Clear | The setting on import BR7 (purchase BR6); the preferred mark BR4, BR9 |
| C7 | UX flow and list mode | Clear | Import, export, print, and side panel screens exist; picker BR11; form behavior BR9 (user Q6c); preview layout in `ui.md` by `feature-design` |
| C8 | Edge, failure, and abuse cases | Clear | AB1–AB7; race BR15 |
| C9 | Integrations and background work | Clear | The BullMQ import job exists; the fragrance check runs in the worker (BR8) |
| C10 | Non-functional, privacy, compliance | Clear | 10,000 rows, 5 MiB, 50,000 export rows (existing); audit BR14 (user Q9); no personal data |
| C11 | Impact on modules and the contract | Clear | `ITEM_CSV_COLUMNS`, report keys, import row schemas, the supplier list refine (BR9); readers unchanged (BR16) |
| C12 | Terminology | Clear | Headers in English as the other columns (user Q7); labels "Rencanakan Pembelian", "Supplier", "Utama", "MOQ", "Lead Time" from purchase `ui.md`; new labels "Nama Supplier", "Harga", "Mata Uang" |
| C13 | Completion signal | Clear | AC1–AC28 |

## Clarifications

### Session 2026-11-29

- Correction: the handoff said the old RM import has one row per supplier. The code has one row per RM with one supplier, which becomes the preferred link (`inventory/rm/import/import.service.ts:233-241`, `bulk.upsert.ts:306-341`).
- Q1: Shape of the supplier columns in the item CSV? → A: Preferred supplier only, one row per item (user). Not chosen: numbered columns 1–5; a separate supplier file (Odoo and SAP practice). Applied: BR1, BR2, Scope.
- Q2: Update rule for the supplier rows on import? → A: Merge: the file supplier is added or updated and becomes preferred; other rows stay; blank cells change nothing (user). Applied: BR4.
- Q3: Supplier key column? → A: Supplier code, plus `SUPPLIER NAME` as information that the import ignores; an unknown or trashed code is a row error; no inline create (user). Applied: BR3.
- Q4: Fragrance supplier on import without `supplier:fragrance:read`? → A: Row error per row; the other rows run (user). Applied: BR8.
- Q5: FG row with a supplier while the setting is off, and `PLAN PURCHASE` = `FALSE` with stored rows? → A: Row error for both (user). Applied: BR7.
- Q6: Export of an item with rows but no preferred row? → A: The user: a preferred row must always exist when an item has suppliers. S2 allows none today (`item-supplier-form.ts:123,243-246`, `item-supplier.schema.ts:29`). Applied: BR9, BR10.
- Q6b: How to enforce "exactly one preferred"? → A: In S2B: API refusal, form behavior, data migration for stored rows (user). Applied: BR9, H06. `feature-design` updates purchase BR4 and BR16 in the purchase README.
- Q6c: The editor removes the preferred row while other rows remain? → A: The first remaining row becomes preferred (user). Applied: BR9, AC17.
- Q7: Header of the FG setting column? → A: `PLAN PURCHASE` (user). Applied: BR1, BR7.
- Q8: Blank cells when `SUPPLIER` is filled? → A: `PRICE` required, `CURRENCY` optional (new row: supplier currency; existing row: kept), blank `MOQ` and `LEAD TIME` store no value; purchase cells without `SUPPLIER` are a row error (user). Applied: BR5.
- Q10: Number format of `PRICE` and `MOQ`? → A: Refuse a cell with `,`; only digits and `.` as the decimal point (user). Older columns (`SIZE`, `MIN STOCK`) keep the old parser. Applied: BR5, AC8, AB5.
- Q9: Audit of supplier changes by import? → A: One activity log row per import execute (user). Applied: BR14.
- Applied without a question (S2 and parent rules, L327): 5-row limit BR6 (purchase BR4), Skip mode BR13 (parent BR23), hidden supplier cells in the export BR10 (purchase BR8), version raise BR15 (`bulk.upsert.ts:141`), no `supplier:read` needed for a general supplier on import (S2 form, `item-supplier.shared.ts:19-25`).
- Execution (T13, 2026-11-29): AC14 held `FO-AAA` on two rows, which parent BR24 turns into two duplicate-SKU row errors. The third row now uses `FO-BBB` with an `AP-01` row; the rule (BR8) is unchanged.
- Execution (T8 review, 2026-11-29): the supplier master stores codes in upper case (`apps/api/src/modules/application/suppliers/supplier.service.ts:118`), so the import compares the `SUPPLIER` cell in upper case: `kj-01` links to `KJ-01`. Applied without a question (L327); BR3 is unchanged.
- Execution (security L4, 2026-11-29): full-width `＝＋－＠` start a formula in some locales (OWASP). The export marks them too (`encodeItemCsvText`, `escapeCell`); BR12 is unchanged.
- PLAN r1 F2 (2026-11-29): AC24 said the import reads a leading LF back unchanged. The import trims every text cell (`packages/shared/src/item/import/import.schema.ts:24`), and the form trims too, so no writer stores a leading LF. AC24 now expects the trimmed value; BR12 is unchanged.
- Applied without a question (security, OWASP): leading LF in an export text cell is neutralized (BR12). The current `escapeCell` misses it (`item-report.shared.ts:140`).

### Session 2026-11-29 (design, SA)

- D1: A preview column for the file supplier? → A: Yes, "Kode Supplier" after SKU (user). Applied: ui.md.
- D2: Picker labels of `SUPPLIER` and `SUPPLIER NAME`? → A: "Kode Supplier" and "Nama Supplier" (user). Applied: ui.md, AC22. The preview column uses "Kode Supplier" too (DS-W01).
- D3: Booleans in the item print? → A: "Ya" / "Tidak" for "Others" and "Rencanakan Pembelian"; the CSV keeps `TRUE` / `FALSE` (user). Applied: ui.md, AC22.
- D4: Helper text on the upload step? → A: Yes, one text with the supplier, blank-cell, and decimal rules (user). Applied: ui.md.
- Applied without a question (BR9, user Q6c): the "Utama" toggle of the "Utama" card is disabled with a Tooltip; "Utama" moves when another card turns it on.

## Ready

Ready: 2026-11-29, user (SA = Mikael). No ASSUMPTION rows. Next: SA (`ui.md` requirements in `feature-design` step 6 part A).

SA hand-off (2026-11-29, Mikael): `ui.md` written. Self-review part A: pass. Every user answer (Q1–Q10, D1–D4) is in the docs; no invented rule; no ASSUMPTION row; every AC is a route, contract, import, worker, migration, or UI test or a QA case; every changed screen has a flow entry and an Elements table; the permission matrix has no empty cell; the Screen design decisions table comes before the Elements tables. SA executor: orchestrator (claude:opus-5-5). Open questions for ARC: where the worker gets the actor's fragrance access (BR8); the exact CSV column order; the server wording of the new row errors (ui.md → Messages); the data migration for BR9 and its check on staging data; whether BR9 also needs a DB constraint or stays a service check (purchase data.md → Invariants). Next: ARC.

## Open questions

None.
