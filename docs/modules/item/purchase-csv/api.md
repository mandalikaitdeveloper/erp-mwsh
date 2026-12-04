# Item purchase columns in CSV and print — API

Delta on the item API of slice 1 ([../api.md](../api.md)) and slice S2 ([../purchase/api.md](../purchase/api.md)). `{type}` is `fg` or `rm`. Status of every row: implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)).

H06 check: no new endpoint. The CSV columns and the report column keys grow; every new import column is optional. The preview row and `ResponseItemSupplierSchema` get one new field each; both are plain `z.object` without `.strict()`, so a parser of the old shape strips them. One tightening (README BR9, user Q6b): a supplier list with rows needs exactly one preferred row. Only `apps/web` sends that list, and the web track changes the form in the same branch. The data migration fixes stored rows before the rule applies to reads (data.md).

## Endpoints (changed behavior only)

| Method | Path | Change | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| POST | `/api/app/item/{type}/import/preview` | Reads the purchase columns (CSV columns below). Each preview row adds `supplier_code`. Adds the row errors of README BR3–BR8 | `item:{type}:read` | 200 | 400, 401, 403, 413, 422 | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| GET | `/api/app/item/{type}/import/preview/:import_id` | Same row shape as the `POST` | `item:{type}:read` | 200 | 401, 403, 404, 422 | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| POST | `/api/app/item/{type}/import/execute` | The import state (Redis, created at the first execute) stores the actor's supplier read access; the job payload is unchanged (J04, flow.md → Import execute). The worker writes the setting and the supplier rows and checks BR6–BR8 again under the locks | `item:{type}:write` | 202 | 400, 401, 403, 404, 409, 422 | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| POST | `/api/app/item/{type}/report/csv` | New column keys. Supplier cells come from the preferred row the actor can read; otherwise blank (BR10). Supplier code and name carry the reversible text marker; a leading LF is neutralized (BR12) | `item:{type}:read` | 200 | 400, 401, 403, 409, 422 | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| POST | `/api/app/item/{type}/report/print` | New column keys, same cells as the CSV. Boolean cells stay booleans; the web print renders "Ya" / "Tidak" (ui.md) | `item:{type}:read` | 200 | 400, 401, 403, 409, 422 | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| POST, PUT | `/api/app/item/{type}`, `/api/app/item/{type}/:id` | `suppliers` with one or more rows needs exactly one `is_preferred` true (BR9). An edit that omits `suppliers` keeps the rows | `item:{type}:write` | 201, 200 | 400, 401, 403, 404, 409, 422 | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |
| GET | `/api/app/item/{type}`, `/api/app/item/{type}/:id` | Each `suppliers[]` row adds `supplier_code` | `item:{type}:read` | 200 | unchanged | implemented ([plan](../../../plans/2026-11-29-item-purchase-csv.md)) |

## CSV columns

One column set per type for the template, the import, and the export (parent BR11). Headers are upper case. The new columns come after the slice 1 columns, so the old column positions stay.

| Type | Columns |
|---|---|
| FG | `SKU`, `NAME`, `CATEGORY`, `UNIT`, `STATUS`, `SIZE`, `GENDER`, `OTHERS`, `DESCRIPTION`, `PLAN PURCHASE`, `SUPPLIER`, `SUPPLIER NAME`, `PRICE`, `CURRENCY`, `MOQ`, `LEAD TIME` |
| RM | `SKU`, `NAME`, `CATEGORY`, `UNIT`, `STATUS`, `MIN STOCK`, `OTHERS`, `DESCRIPTION`, `SUPPLIER`, `SUPPLIER NAME`, `PRICE`, `CURRENCY`, `MOQ`, `LEAD TIME` |

Report column keys, same order (`ITEM_FG_REPORT_COLUMN_KEYS`, `ITEM_RM_REPORT_COLUMN_KEYS`): the slice 1 keys, then `plan_purchase` (FG), `supplier_code`, `supplier_name`, `unit_price`, `currency`, `min_buy`, `lead_time`. The header of a key stays found by position (`item-report.shared.ts:30-34`).

## Import cell rules

| Column | Rule | Row error (server wording) | Source |
|---|---|---|---|
| `PLAN PURCHASE` (FG) | `TRUE`, `FALSE`, or blank, without case. Blank: keep on update, off on create | "PLAN PURCHASE harus TRUE atau FALSE" | BR7 |
| `SUPPLIER` | Blank, or a supplier code: trimmed, at most 15 characters, letters, digits, and `-`. The reversible marker `'ERP-TEXT:` is removed first | "SUPPLIER tidak valid" | BR3, BR12; `supplier.schema.ts:11-18` |
| `SUPPLIER NAME` | Read and ignored. At most 100 characters | "SUPPLIER NAME tidak boleh lebih dari 100 karakter" | BR3 |
| `PRICE` | Required with `SUPPLIER`. Digits with an optional `.` and decimals; no `,`. Then `UnitPriceSchema` | "PRICE wajib diisi"; "Gunakan titik untuk desimal, tanpa pemisah ribuan"; the `UnitPriceSchema` messages | BR5 |
| `CURRENCY` | Blank, or one of `SupplierCurrency` (`IDR`, `USD`, `CNY`, `EUR`, `JPY`), without case | "CURRENCY tidak dikenal" | BR5 |
| `MOQ` | Blank, or digits with an optional `.`; no `,`; then the S2 `min_buy` rule (0 to 1,000,000,000, 2 decimals) | "Gunakan titik untuk desimal, tanpa pemisah ribuan"; the S2 messages | BR5 |
| `LEAD TIME` | Blank, or a whole number 1 to 36,500 | the S2 message | BR5 |
| any of `PRICE`, `CURRENCY`, `MOQ`, `LEAD TIME` | Filled while `SUPPLIER` is blank | "Kolom pembelian butuh SUPPLIER" | BR5 |

Row errors from the database state, in the preview and again in the worker:

| Case | Row error | Source |
|---|---|---|
| Unknown supplier code | 'Supplier code "<code>" tidak ditemukan' | BR3 |
| Supplier in Trash | "Supplier sudah dihapus, restore dulu via halaman Supplier" | BR3, purchase BR7 |
| A sixth supplier on the item | "Maksimal 5 supplier per item" | BR6 |
| FG row with `SUPPLIER` and the setting off after the row | "Rencanakan Pembelian harus Ya untuk menyimpan supplier" | BR7 |
| FG row `PLAN PURCHASE` = `FALSE`, item keeps supplier rows | "Rencanakan Pembelian tidak bisa dimatikan selama produk punya supplier" | BR7, purchase BR6 |
| Fragrance code, or `SUPPLIER` for an item with a fragrance row, without `supplier:fragrance:read` | "Tidak memiliki akses supplier fragrance" | BR8 |

The `<code>` in a message is the parsed code: at most 15 characters of letters, digits, and `-` (S26).

## Contract changes (`@erp/shared`)

| Schema | Change | Source |
|---|---|---|
| `ITEM_CSV_COLUMNS` (`item/import/import.schema.ts`) | The columns above | BR1 |
| `ItemImportFgRowSchema`, `ItemImportRmRowSchema` | The new optional columns and their cross-field rules; stay `.strict()` | BR1, BR5, BR7 |
| `ItemImportPreviewRowSchema` | Adds `supplier_code`: optional, `string \| null` (H06, L212). The API always sends it; the web shows "—" when it is absent or null | ui.md D1 |
| `ITEM_FG_REPORT_COLUMN_KEYS`, `ITEM_RM_REPORT_COLUMN_KEYS` | The new keys above | BR11 |
| `RequestItemSuppliersSchema` | Adds the refine: rows present → exactly one `is_preferred`; message "Pilih satu supplier utama" | BR9 |
| `ResponseItemSupplierSchema` | Adds `supplier_code`: optional `string` (H06, L212). The API always sends it; no screen shows it | BR10 (the export reads it) |
| A local comma refusal in `item/import/import.schema.ts` | Refuses `,` before `sanitizeNumber`; used by `PRICE` and `MOQ` only. `isAmbiguousNumberText` (`packages/shared/src/lib/ambiguous-number.ts:3-16`) does not fit: it refuses a 4-decimal price `2.125` that the export writes, and it accepts `1,580` | BR5, user Q10 |

## Export cells

| Key | Cell | Source |
|---|---|---|
| `plan_purchase` | `TRUE` / `FALSE` | BR7, BR10 |
| `supplier_code` | the preferred row's supplier code through `encodeItemCsvText` | BR10, BR12 |
| `supplier_name` | the preferred row's supplier name through `encodeItemCsvText` | BR10, BR12, AB1 |
| `unit_price`, `min_buy`, `lead_time` | numbers; `.` as the decimal point; blank for null | BR10 |
| `currency` | the preferred row's link currency | BR10 |

Every supplier cell is blank when the item has no supplier row or when the actor cannot read the preferred row's supplier (purchase BR8). `escapeCell` adds LF to its formula characters (BR12).

## Activity log

Unchanged (README BR14): one row per import execute, one row per CSV export, one row per print.
