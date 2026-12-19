> History note (S12b, 2026-12-18): this file uses terms of the old FG and RM masters ("Daftar Produk", "Daftar RM", RM barcode, FG code, paired RM). S12 removes those masters. Read each hit of these terms as history. Items replace them (`docs/modules/item/`).

# Forecast Discontinue on items (S9b) — UI

Delta on the existing screen `/forecast/discontinue` (`apps/web/src/features/forecast/discontinue/`, plan
[2026-11-11-forecast-discontinue](../../../plans/2026-11-11-forecast-discontinue.md)). Tabs "FG Discontinue" and
"Kebutuhan Material", the anchor dialog, the loss dialog, the Work Order save dialog, the sign-off, the CSV, the print
view, the list modes, and the URL state stay. Rules: [README](README.md#business-rules).

## Screen design decisions

| Screen | Task | Floorplan | Create/edit pattern | Primary action | Decision |
|---|---|---|---|---|---|
| Tab "FG Discontinue" | Set an anchor per FG item | list report (unchanged) | anchor dialog (unchanged) | – | Columns "KODE FG" → "SKU", "NAMA FG" → "NAMA", "RM ANCHOR" → "MATERIAL ANCHOR"; the anchor quantity shows its stock unit |
| Anchor dialog | Pick the anchor material and quantity | dialog (unchanged) | dialog | "Simpan" (unchanged) | Material combobox lists the counted recipe lines (`sku` + `name` + stock unit); the quantity field shows the stock unit as suffix (BR4) |
| Loss dialog | Read the use-up loss of one FG item | dialog (unchanged) | – | – | Columns "SKU", "Nama", "Satuan", "Stok", "Open PO", "Kebutuhan", … ; the "Di QC" column leaves (ID2) |
| Tab "Kebutuhan Material" | Plan Discontinue Work Orders | list report (unchanged) | Work Order save dialog (unchanged) | "Simpan Work Order" (unchanged, `material-tab.tsx:106`) | Columns "KODE RM" → "SKU", "NAMA RM" → "NAMA" with an [FG|RM] badge; "Di QC" leaves; "Catatan" becomes the editable note cell with history (BR12) |
| Print "Cetak / PDF" of the material tab (`discontinue-print.ts`) | Print the material plan | print view (unchanged) | – | – | Headers "Kode RM" → "SKU", "Nama RM" → "Nama"; "Di QC" leaves (BR14) |
| Skip codes in the Work Order save dialog | Show why a Work Order is skipped | list inside `WorkOrderSaveDialog` (unchanged, `work-order-save-dialog.tsx:38-42`) | – | – | "Periode RM sudah difinalisasi" → "Periode material sudah difinalisasi" (code `ITEM_PERIOD_FINALIZED`) |

## Elements (changed rows only)

| Element | Data shown or sent | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| FG tab row | `item_id`, `sku`, `name`, `anchor` (`item_id`, `sku`, `name`, `uom`, quantity), equivalent FG, status | `GET /api/app/forecast/discontinue/fg` | `forecast:rm:read` | AC1, AC2, AC16 |
| Anchor dialog material combobox | `recipe_materials[]`: `item_id`, `sku`, `name`, `uom`, effective quantity | same response | `forecast:rm:adjust` | AC3, AC5 |
| Anchor save / reset | `fg_item_id`, `anchor_item_id`, quantity, month, year | `PUT /api/app/forecast/discontinue/anchors`, `DELETE /api/app/forecast/discontinue/anchors/:fg_item_id` | `forecast:rm:adjust` | AC5 |
| Loss dialog | rows by material item | `GET /api/app/forecast/discontinue/fg/:fg_item_id/loss` | `forecast:rm:read` | AC7, AC8 |
| Material tab row | `item_id`, `sku`, `name`, `item_type`, `uom`, stock, Open PO, total need, recommendation, Work Order, FG breakdown by `item_id` + `sku` | `GET /api/app/forecast/discontinue/materials` | `forecast:rm:read` | AC9, AC12 |
| Note cell | note text, edit, history | `PUT /api/app/forecast/rm/notes/:item_id` (edit), `GET /api/app/forecast/rm/notes/:item_id/history` | edit `forecast:rm:adjust`, history `forecast:rm:read` | AC14 |
| "Simpan Work Order" | `{ month, year, idempotency_key }`; the server computes the rows; the reply lists `skipped[]` (`item_id`, `sku`, `code`) | `POST /api/app/forecast/discontinue/materials/work-orders` | `forecast:rm:workorder-write` | AC10, AC11 |
| CSV | columns `sku`, `name`, … (no `in_qc`); `selected_ids` are item UUIDs | `POST /api/app/forecast/discontinue/materials/report/csv` | `forecast:rm:read` | AC16 |
| Print view | the material rows of the page | client print (`discontinue-print.ts`) | `forecast:rm:read` | AC16 |

## Permission matrix

| Action | `forecast:rm:read` | `forecast:rm:adjust` | `forecast:rm:workorder-write` | `forecast:rm:finalize` | `purchase:po:*:candidate-approve` (any) | none |
|---|---|---|---|---|---|---|
| View tabs, loss, CSV, print, sign-off, note history | allow | deny | deny | deny | deny | deny |
| Save, reset anchor; edit a note | deny | allow | deny | deny | deny | deny |
| Save Work Orders | deny | deny | allow | deny | deny | deny |
| Sign, revoke month (PPIC) | deny | deny | deny | allow | deny | deny |
| Sign, revoke "Diketahui" (approver) | deny | deny | deny | deny | allow | deny |

Unchanged keys; a role usually holds `read` with the others.

## States (changed)

- An FG item whose recipe has no counted line does not show (BR1).
- Old anchors do not show; the FG item shows "Belum ada anchor" (BR4).
