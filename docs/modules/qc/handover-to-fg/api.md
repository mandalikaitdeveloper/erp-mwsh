> History: the handover and the pair (FG with a paired RM) are removed. This file describes the old behavior. See [`docs/modules/item/release/`](../../item/release/README.md).

# QC — Handover to FG — API

No new endpoint. Changed behavior of existing routes (paths from `qc.route.ts:12`, `handover.route.ts`, `po.route.ts`, `rm-forecast.route.ts`):

| Method | Path | Change | Errors | Status |
|---|---|---|---|---|
| POST, PUT | `/api/app/purchase/po`, `/api/app/purchase/po/:slug` | `destination_warehouse_slug` may name an FG warehouse (README BR1, BR2) | 422 `PO_FG_DESTINATION_ITEM`; 422 when the warehouse is not a valid destination | implemented |
| POST | `/api/app/purchase/po/:slug/submit` | BR2 is checked again | 422 `PO_FG_DESTINATION_ITEM` | implemented |
| POST | `/api/app/purchase/po/candidates/*/:rm_slug/add-to-draft` | Merging into a draft with an FG destination checks BR2 | 422 `PO_FG_DESTINATION_ITEM` | implemented |
| GET | `/api/app/purchase/po/:slug` | Each item has optional `rm.paired_fg { code, name } \| null`, so the editor knows the FG eligibility | – | implemented |
| GET | `/api/app/inventory/rm`, `/api/app/inventory/rm/:slug` | Row has optional `paired_fg { code, name } \| null` (the PO line picker uses the list) | – | implemented |
| POST | `/api/app/qc/issue/*` (issue, return, settlement, reverse) | Whole quantities for an FG lot (README BR6) | 422 `QC_FG_QTY_NOT_WHOLE` | implemented |
| POST, PATCH | `/api/app/qc/incoming`, `/api/app/qc/incoming/:slug` | Accept a PO whose destination is an FG warehouse (README BR3) | existing destination errors | implemented |
| POST | `/api/app/qc/incoming/:slug/receive`, `/counts`, `/corrections`, `/decisions` | Whole quantities for an FG lot (README BR6) | 422 `QC_FG_QTY_NOT_WHOLE` | implemented |
| GET | `/api/app/qc/incoming`, `/api/app/qc/incoming/:slug` | Incoming has optional `destination_kind` (`RM` or `FG`); each lot has optional `fg { code, name } \| null` | – | implemented |
| POST, PATCH | `/api/app/qc/handover`, `/api/app/qc/handover/:slug` | FG destination accepted; kind must match every lot (README BR4, BR6) | 422 `QC_FG_QTY_NOT_WHOLE`; existing destination errors | implemented |
| POST | `/api/app/qc/handover/:slug/receive` | FG posting, stores `fg_id` (README BR5, BR7) | 409 `HANDOVER_FG_PAIR_INVALID` | implemented |
| POST | `/api/app/qc/handover/:slug/reverse` | FG mirror from the stored `fg_id` (README BR8) | 400 `STOCK_INSUFFICIENT` (existing) | implemented |
| GET | `/api/app/qc/handover`, `/:slug`, `/:slug/print-data` | Handover has optional `destination_kind`; each item has optional `fg { code, name } \| null` | – | implemented |
| GET | `/api/app/forecast/rm`, `/api/app/forecast/rm/:rm_slug`, `/api/app/forecast/rm/planning/report` | Row has optional `in_qc_quantity` (README BR9–BR11) | – | implemented |
| POST | `/api/app/forecast/rm/report/csv`, `/api/app/forecast/rm/report/print`; GET `/api/app/forecast/rm/export` (table mode) | Column `in_qc` (README BR12) | – | implemented |

Warehouse lists: the PO editor reads `GET /api/app/warehouse` with `type=RAW_MATERIAL` today; it also reads `type=FINISH_GOODS&stock_role=STANDARD` when every item has `rm.paired_fg`. No endpoint change.

Permissions are the existing keys (README → Actors and permissions). Every mutation keeps its activity log.
