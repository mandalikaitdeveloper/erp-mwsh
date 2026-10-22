# QC — Handover to FG — API

No new endpoint. Changed behavior of existing routes:

| Method | Path | Change | Errors | Status |
|---|---|---|---|---|
| POST, PUT | `/api/app/purchase/po` and `/:slug` | `destination_warehouse_slug` may name an FG warehouse (README BR1, BR2) | 422 `PO_FG_DESTINATION_ITEM`; 422 when the warehouse is not a valid destination | planned |
| POST | `/api/app/purchase/po/candidates/*/:rm_slug/add-to-draft` | Merging into a draft with an FG destination checks BR2 | 422 `PO_FG_DESTINATION_ITEM` | planned |
| PATCH | `/api/app/purchase/po/:slug/submit` | BR2 is checked again | 422 `PO_FG_DESTINATION_ITEM` | planned |
| POST, PUT | `/api/app/qc/handovers` and `/:slug` | FG destination accepted; whole quantity for FG (BR6) | 422 `HANDOVER_FG_QTY_NOT_WHOLE` | planned |
| PATCH | `/api/app/qc/handovers/:slug/receive` | FG posting (BR5, BR7) | 409 `HANDOVER_FG_PAIR_INVALID`; 422 `HANDOVER_FG_QTY_NOT_WHOLE` | planned |
| PATCH | `/api/app/qc/handovers/:slug/reverse` | FG mirror (BR8) | 409 `STOCK_INSUFFICIENT` (existing) | planned |
| GET | `/api/app/qc/handovers`, `/:slug`, `/:slug/print-data` | Each item has optional `fg { code, name }` when the destination is an FG warehouse; the handover has optional `destination_kind` (`RM` or `FG`) | – | planned |
| GET | `/api/app/forecast/rm`, `/:rm_slug`, `/report`, `/export` | Row has optional `in_qc_quantity`; report and CSV column `in_qc` (README BR9–BR12) | – | planned |

Warehouse lists: the PO editor reads `GET /api/app/warehouse` with `type=RAW_MATERIAL` today. It also reads `type=FINISH_GOODS&stock_role=STANDARD` when every item is a paired RM. No endpoint change.

Permissions are the existing keys (README → Actors and permissions). Every mutation keeps its activity log.
