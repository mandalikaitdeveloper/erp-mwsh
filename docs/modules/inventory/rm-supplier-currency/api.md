# Inventory RM — Currency per supplier price — API

No new endpoint. The endpoints below change their contract or their behavior. Wire schemas live
in `@erp/shared`.

| Method | Path | Change | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| POST | `/api/app/inventory/rm` | Each supplier entry requires `currency` (README BR3) | `inventory:rm:write` | 201 | 401, 403, 422 | implemented |
| POST | `/api/app/inventory/fg/builder` | Each entry of `paired_rm_suppliers` and of the recipe item suppliers requires `currency` | `inventory:fg:write` | 201 | 401, 403, 422 | implemented |
| PUT | `/api/app/inventory/rm/:slug` | The same | `inventory:rm:write` | 200 | 401, 403, 404, 422 | implemented |
| GET | `/api/app/inventory/rm`, `/api/app/inventory/rm/:slug` | Each supplier entry returns `currency` (link). `supplier_currency` stays | `inventory:rm:read` | 200 | 401, 403 | implemented |
| GET | `/api/app/inventory/rm/export`, `/export/print` | CURRENCY and PRICE IDR use the link currency | `inventory:rm:read` | 200 | 401, 403 | implemented |
| POST | `/api/app/inventory/rm/report/csv`, `/report/print` | The same | `inventory:rm:read` | 200 | 401, 403 | implemented |
| GET | `/api/app/purchase/po/candidates/<category>` and `/:rm_slug/suppliers` | `currency` from the link | the candidate read key of the category | 200 | 401, 403 | implemented |
| POST | `/api/app/purchase/po/candidates/<category>/:rm_slug/add-to-draft` | Draft picked or created by link currency (BR8) | the candidate key of the category | as today | as today | implemented |
| POST, PUT | `/api/app/purchase/po`, `/api/app/purchase/po/:slug` | Master price default per line by link currency; `sync_master_price` writes price and currency (BR6, BR7) | `purchase:po:<category>:write` | as today | 401, 403, 400 | implemented |
| PATCH | `/api/app/purchase/po/:slug/amend` | `sync_master_price` writes price and currency (BR7) | `purchase:po:<category>:amend` | as today | 401, 403, 400 | implemented |

`<category>` is `fragrance`, `general/local`, or `general/import`.

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 422 | `VALIDATION_ERROR` | RM or FG builder write with a supplier row without `currency`, or with a value outside `SupplierCurrency` | implemented |
| 400 | `VALIDATION_ERROR` | "Harga master tidak dapat disimpan karena mata uang PO berbeda dari supplier" | removed (BR7) |
| 400 | `VALIDATION_ERROR` | `sync_master_price` on a line whose supplier has no link for the RM | implemented (kept) |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-11 | `ResponseSupplierMaterialSchema.currency` added | no | [2026-11-11-rm-supplier-currency](../../../plans/2026-11-11-rm-supplier-currency.md) |
| 2026-11-11 | `RequestSupplierMaterialSchema.currency` required | yes: an old tab gets 422 on save until reload (README H06, user accepted) | [2026-11-11-rm-supplier-currency](../../../plans/2026-11-11-rm-supplier-currency.md) |
