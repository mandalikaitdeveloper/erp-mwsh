# Forecast Discontinue on items (S9b) — UI

Delta on the existing screen `/forecast/discontinue` (`apps/web/src/features/forecast/discontinue/`, plan
[2026-11-11-forecast-discontinue](../../../plans/2026-11-11-forecast-discontinue.md)). Tabs "FG Discontinue" and
"Kebutuhan Material", the anchor dialog, the loss dialog, the Work Order save dialog, the sign-off, the CSV, the list
modes, and the URL state stay. Rules: [README](README.md#business-rules).

## Screen design decisions

| Screen | Task | Floorplan | Create/edit pattern | Primary action | Decision |
|---|---|---|---|---|---|
| Tab "FG Discontinue" | Set an anchor per FG item | list report (unchanged) | anchor dialog (unchanged) | – | Columns "KODE FG" → "SKU", "NAMA FG" → "NAMA", "RM ANCHOR" → "MATERIAL ANCHOR"; the anchor quantity shows its stock unit |
| Anchor dialog | Pick the anchor material and quantity | dialog (unchanged) | dialog | "Simpan" (unchanged) | Material combobox lists the counted recipe lines (`sku` + `name` + stock unit); the quantity field shows the stock unit as suffix (BR4) |
| Loss dialog | Read the use-up loss of one FG item | dialog (unchanged) | – | – | Columns "SKU", "Nama", "Satuan", "Stok", "Open PO", "Kebutuhan", … ; the "Di QC" column leaves (ID2) |
| Tab "Kebutuhan Material" | Plan Discontinue Work Orders | list report (unchanged) | Work Order save dialog (unchanged) | "Simpan WO" (unchanged) | Columns "KODE RM" → "SKU", "NAMA RM" → "NAMA" with an [FG|RM] badge; "Di QC" leaves; "Catatan" becomes the editable note cell with history (BR12) |
| Skip codes | Show why a Work Order is skipped | toast list (unchanged) | – | – | "Periode RM sudah difinalisasi" → "Periode material sudah difinalisasi" |

## Elements (changed rows only)

| Element | Data shown or sent | Action → endpoint | Permission | AC |
|---|---|---|---|---|
| FG tab row | `item_id`, `sku`, `name`, anchor material `sku`, quantity + unit, equivalent FG, status | `GET /api/app/forecast/discontinue/fg` | `forecast:rm:read` | AC1, AC2, AC16 |
| Anchor dialog material combobox | `recipe_materials[]`: `item_id`, `sku`, `name`, `uom`, effective quantity | same response | `forecast:rm:adjust` | AC3, AC5 |
| Anchor save / reset | `fg_item_id`, `anchor_item_id`, quantity, month, year | `PUT /anchors`, `DELETE /anchors/:fg_item_id` | `forecast:rm:adjust` | AC5 |
| Loss dialog | rows by material item; unconvertible lines with their reason | `GET /fg/:fg_item_id/loss` | `forecast:rm:read` | AC4, AC7, AC8 |
| Material tab row | `sku`, `name`, `item_type`, `uom`, stock, Open PO, total need, recommendation, Work Order, FG breakdown by `sku` | `GET /material` | `forecast:rm:read` | AC9, AC12 |
| Note cell | note text, edit, history | the item RM note endpoints (`/api/app/forecast/rm/note...`, by `item_id`) | rm-notes keys | AC14 |
| Simpan WO | rows by `item_id`, `idempotency_key` | `POST /material/work-orders` | `forecast:rm:workorder-write` | AC10, AC11 |
| CSV | columns `sku`, `name`, … | `POST /material/report/csv` | `forecast:rm:read` | AC16 |

## Permission matrix

| Action | `forecast:rm:read` | `forecast:rm:adjust` | `forecast:rm:workorder-write` | `forecast:rm:finalize` | none |
|---|---|---|---|---|---|
| View tabs, loss, CSV, sign-off | allow | deny | deny | deny | deny |
| Save, reset anchor | deny | allow | deny | deny | deny |
| Save Work Orders | deny | deny | allow | deny | deny |
| Sign, revoke month | deny | deny | deny | allow | deny |

Unchanged keys; a role usually holds `read` with the others. Notes follow the rm-notes keys.

## States (changed)

- An FG item whose recipe has no counted line does not show (BR1).
- A line without a conversion path: the loss dialog shows "Satuan tidak bisa dikonversi" on that line (BR3).
- Old anchors do not show; the FG item shows "Belum ada anchor" (BR4).
