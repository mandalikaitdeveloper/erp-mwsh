# PO and QC on items — API

Status: S4-1 implemented (plan [2026-12-11-item-s4-1-po](../../../plans/2026-12-11-item-s4-1-po.md)); S4-2 planned (plan after S4-1 merges). Paths stay unless this file says otherwise. Every response goes through `sendSuccess`; every write
writes the activity log; permission keys stay (BR20). Contract: `@erp/shared` `purchase/po`, `purchase/po/candidates`,
`purchase/approval`, `purchase/tracking`, `qc/incoming`, `qc/issue`.

## Contract rules

| Rule | Decision |
|---|---|
| Item identity in requests | `item_id` (UUID) replaces `rm_slug` in bodies, queries, and paths (S8 BR18 pattern, BR18). A PO line is named by `po_item_slug` |
| Item identity in responses (user, 2026-12-13) | Items replace RM and FG (BR18). Every PO line, PO line list row, candidate row, approval correction, tracking item, shipment item, and Delivery production row carries `item { id, sku, name, type }`, `unit { id, name }` (line unit), `item_unit_ratio { n, d }` (text, `RatioText`), `item_unit { id, name }`, and `item_unit_qty`. PO detail lines also carry `unit_locked`. These fields sit on the row itself; no side map. An amend audit line (`PurchaseOrderAmendAuditSchema.items`, PO change history) carries `item_slug` (the PO line slug), `sku`, `item_name`, and `unit_name` instead of `rm_name` |
| RM and FG fields | Removed from the S4-1 schemas: `rm`, `rm_slug`, `rm_code`, `rm_name`, `uom`, `paired_fg`, `anchor_rm_slug` (old rows never show, BR3). Two steps for L212: T33 adds the item fields as optional and marks the RM fields optional and deprecated; T34, after the BE and FE tracks, makes the item fields required and removes the RM fields. The frozen compat tests of PO responses retire in T34 (H06 break; reload the web app after deploy). QC and receipt schemas follow the same rule in S4-2 |
| Quantities | In the line unit (BR9). Responses add `item_unit_qty` where a screen shows "= n <item unit>" |
| Errors | 422 for a refused item, unit, or fraction (BR1, BR6, BR15, BR12 sync); 409 `PO_LINE_UNIT_LOCKED` (BR24), 409 `QC_ITEM_FLOW_PENDING` (BR22), and 409 `ITEM_HAS_PURCHASE` |
| Where the item fields live | On the row (above). The 2026-12-11 lock map `item_lines` is removed in T33; its fields move onto the PO detail line |
| Approval correction of an item line | A PO_ITEM correction names its line by `po_item_slug` only; the response shows `anchor_po_item_slug`; `anchor_rm_id` stays NULL (BR21) |
| Amend with a unit change | A line that sends `unit_id` also sends `ordered_qty` and `unit_price` ("Qty dan harga wajib diisi saat satuan diganti") |

## New endpoint

| Method and path | Purpose | Permission | Request | Response | Status |
|---|---|---|---|---|---|
| `GET /api/app/purchase/po/item-options` | Item picker of the PO line editor and the item filter: eligible items (BR1) linked to the supplier through `item_suppliers`, with their unit list and master price | the read key of the supplier's category (`purchase:po:fragrance:read` for a fragrance supplier, else `:local:read` or `:import:read` by source); checked in the service after the supplier lookup, `requireAnyPerm` of the three read keys on the route | query `supplier_slug` (required), `search` (SKU or name), `take` (1–50, default 50) | `items[]`: `item_id`, `sku`, `name`, `item_type`, `unit { id, name }`, `units[] { unit_id, name, ratio { n, d } }` (`unitOptionsFor` of `unit-ratio.ts`: item unit first, then the conversion units), `master_price`, `master_currency` | implemented ([S4-1](../../../plans/2026-12-11-item-s4-1-po.md)) |

## Changed endpoints (S4-1)

| Method and path | Change | Status |
|---|---|---|
| `GET /api/app/purchase/po` (and category lists, approvals, deleted drafts) | Lists POs with item lines only (BR3). Query `rm_slug` → `item_id` | implemented |
| `GET /api/app/purchase/po/:slug` | Lines with the identity and unit fields above. Old-row PO → 404 (BR3) | implemented |
| `POST /api/app/purchase/po`, `PUT /api/app/purchase/po/:slug` (draft) | Line: `item_id`, `unit_id`, `ordered_qty` and `unit_price` in the line unit, `sync_master_price` (refused for a line not in the item unit, BR12). Server checks BR1, BR6, BR7, BR11, BR15 and freezes the line ratio (BR8) | implemented |
| `PATCH /api/app/purchase/po/:slug/amend` | Line `unit_id` may change under BR24; quantities in the line unit; price sync as BR12 | implemented |
| Approval, correction, cancel, order, publish | Same paths; read item lines; correction anchor empty for item lines (BR21) | implemented |
| `GET /api/app/purchase/po/candidates/{fragrance,general/local,general/import}` | Rows are item Work Orders (BR4, BR5) | implemented |
| `…/candidates/<bucket>/:rm_slug/{suppliers,add-to-draft,work-order/approve,correction}` | Path param becomes `:item_id`; add-to-draft creates a line in the item unit (BR10) | implemented |
| `…/candidates/<bucket>/work-order/approve-bulk` | Item Work Orders only | implemented |
| `GET /api/app/purchase/po/prodev-sources` | Unchanged path; item PO lines have no Prodev source until S9 (BR4) | implemented |
| `GET /api/app/purchase/tracking/*` | Item identity and line unit; old-row POs hidden (BR3) | implemented |
| `GET /api/app/purchase/tracking/production-items` | Item lines only (BR3). Each row carries the item fields of Contract rules (BR26) and no `rm` object. `search` matches the SKU and the item name | implemented |
| `GET /api/app/purchase/tracking/deliveries` | Shipments of item POs only (BR3); same fields | implemented |
| Payment and term-document endpoints (`POST /api/app/purchase/po/:slug/payments[/:payment_slug/cancel]` and the term-document paths under `/api/app/purchase/po/:slug`) | Same paths and fields; an old-row PO answers 404 (BR3). The first payment auto-start reads item lines and takes planned days from earlier item-line productions (BR25) | implemented |
| Shipment save (`POST`/`PATCH /api/app/purchase/tracking/:poSlug/shipments[/:shipmentSlug]`), `GET /api/app/purchase/tracking/destination-warehouses` | Per-item destination: FG item → STANDARD FINISH_GOODS allowed (BR13, S4-2). S4-1: a save with a file, a destination, or SJ data (`touchesIncoming`, `tracking.service.ts:876-881`) on a PO with item lines answers 409 `QC_ITEM_FLOW_PENDING` before any write and before the termin-tracking document checks (BR22). Every new shipment needs a document (termin-tracking BR36), so S4-1 refuses every shipment save of an item PO | implemented (BR22 409); FG destination planned (S4-2) |
| `GET /api/app/forecast/rm` (Open PO read) | Item Open PO from item PO lines in the item unit (BR17); same response fields | implemented |

## Changed endpoints (S4-2)

Status: planned (S4-2 plan after S4-1 merges).

| Method and path | Change |
|---|---|
| `GET /api/app/qc/incoming`, `GET /api/app/qc/incoming/:slug` | Item lots only (BR3); lot identity and line unit |
| `POST /api/app/qc/incoming/:slug/receive` | Posts GOOD of the item in the item stock ledger at the destination (BR14); quantities in the line unit; BR15 |
| `POST /api/app/qc/incoming/:slug/counts`, `/decisions`, `/corrections` | Item ledger postings; same rules (arrival-document BR17–BR19) |
| `POST /api/app/qc/incoming/:slug/cancel` | No change: an item incoming always comes from a shipment, and QC cannot cancel it (shipment-arrival BR10) |
| `GET /api/app/qc/incoming/:slug/sampling-plans` | Lot size in `PCS` by BR16 |
| `GET /api/app/qc/incoming/destination-warehouses` | FG item lines get STANDARD FINISH_GOODS options (BR13) |
| `/api/app/qc/issue` (`GET /`, `POST /`, `GET /:slug`, `POST /:slug/returns`, `POST /:slug/settlements`, `POST /:slug/reverse`, the event reverses) | Item lots; item ledger postings; quantities in the line unit |
| Shipment save | The 409 of BR22 is removed |

## Removed (S4-1, BR19)

| Item | Removal | Status |
|---|---|---|
| `GET /api/integration/v1/purchase-orders`, `GET /api/integration/v1/purchase-orders/:slug` | Route, controller, service, `@erp/shared` `integration/purchase-order`, the OpenAPI paths (`lib/integration-openapi.ts`, `docs/integration/openapi.v1.json`), the web integration docs entries, Postman entries, and tests. The path answers 404 | removed |
| Scopes `integration:purchase-order:{fragrance,import,local}:read` | Removed from `INTEGRATION_SCOPES` and the API key form; the migration removes them from stored keys (`data.md`) | removed |
| `docs/modules/integration/` purchase order docs | Marked removed, with a link to this module ([integration purchase order](../../integration/purchase-order/README.md)) | removed |
