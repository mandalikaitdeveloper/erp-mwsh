# PO and QC on items — API

Status: planned ([plan S4-1](../../../plans/2026-12-11-item-s4-1-po.md); S4-2 plan after S4-1 merges). Paths stay unless this file says otherwise. Every response goes through `sendSuccess`; every write
writes the activity log; permission keys stay (BR20). Contract: `@erp/shared` `purchase/po`, `purchase/po/candidates`,
`purchase/approval`, `purchase/tracking`, `qc/incoming`, `qc/issue`.

## Contract rules

| Rule | Decision |
|---|---|
| Item identity in requests | `item_id` (UUID) replaces `rm_slug` in bodies, queries, and paths (S8 BR18 pattern, BR18) |
| Item identity in responses | Additive object `item { id, sku, name, type }` and `unit { id, name }`, `item_unit_ratio { n, d }` (text, `RatioText`), `item_unit { id, name }` on every PO line, candidate row, tracking item, QC incoming item, and lot reference |
| The old `rm` object | Stays for the frozen compat schemas (`compat-main`, `compat-pre-discount`): `rm.slug` = item id, `rm.code` = SKU, `rm.name` = item name, `rm.uom` = line unit name, `rm.paired_fg` = null. Marked deprecated in `@erp/shared`; removed in S12 |
| Quantities | In the line unit (BR9). Responses add `item_unit_qty` where a screen shows "= n <item unit>" |
| Errors | 422 for a refused item, unit, or fraction (BR1, BR6, BR15, BR12 sync); 409 `PO_LINE_UNIT_LOCKED` (BR24), 409 `QC_ITEM_FLOW_PENDING` (BR22), and 409 `ITEM_HAS_PURCHASE` |
| Where the item fields live (ARC, at the lock) | Delivery production rows (2026-12-13): optional fields on the row, as tracking rows. PO detail: the line object stays as the frozen compat schemas expect; the optional PO-level map `item_lines` (line slug → `item`, `unit`, `item_unit_ratio`, `item_unit`, `item_unit_qty`, `unit_locked`) carries them, after the `item_extras` precedent. PO line list: no new field; `rm.code` = SKU, `rm.uom` = line unit. Candidate and tracking rows: optional fields on the row |
| Approval correction of an item line (ARC, at the lock) | A PO_ITEM correction names its line by exactly one of `rm_slug` (old line) or `po_item_slug` (item line); the response adds `anchor_po_item_slug`; `anchor_rm_id` stays NULL (BR21). Accepted limit: the frozen approval schema refuses `anchor_po_item_slug`; only item-line rows carry it |
| Amend with a unit change | A line that sends `unit_id` also sends `ordered_qty` and `unit_price` ("Qty dan harga wajib diisi saat satuan diganti") |

## New endpoint

| Method and path | Purpose | Permission | Request | Response | Status |
|---|---|---|---|---|---|
| `GET /api/app/purchase/po/item-options` | Item picker of the PO line editor and the item filter: eligible items (BR1) linked to the supplier through `item_suppliers`, with their unit list and master price | the read key of the supplier's category (`purchase:po:fragrance:read` for a fragrance supplier, else `:local:read` or `:import:read` by source); checked in the service after the supplier lookup, `requireAnyPerm` of the three read keys on the route | query `supplier_slug` (required), `search` (SKU or name), `take` (1–50, default 50) | `items[]`: `item_id`, `sku`, `name`, `item_type`, `unit { id, name }`, `units[] { unit_id, name, ratio { n, d } }` (`unitOptionsFor` of `unit-ratio.ts`: item unit first, then the conversion units), `master_price`, `master_currency` | planned ([S4-1](../../../plans/2026-12-11-item-s4-1-po.md)) |

## Changed endpoints (S4-1)

| Method and path | Change |
|---|---|
| `GET /api/app/purchase/po` (and category lists, approvals, deleted drafts) | Lists POs with item lines only (BR3). Query `rm_slug` → `item_id` |
| `GET /api/app/purchase/po/:slug` | Lines with the identity and unit fields above. Old-row PO → 404 (BR3) |
| `POST /api/app/purchase/po`, `PUT /api/app/purchase/po/:slug` (draft) | Line: `item_id`, `unit_id`, `ordered_qty` and `unit_price` in the line unit, `sync_master_price` (refused for a line not in the item unit, BR12). Server checks BR1, BR6, BR7, BR11, BR15 and freezes the line ratio (BR8) |
| `PATCH /api/app/purchase/po/:slug/amend` | Line `unit_id` may change under BR24; quantities in the line unit; price sync as BR12 |
| Approval, correction, cancel, order, publish | Same paths; read item lines; correction anchor empty for item lines (BR21) |
| `GET /api/app/purchase/po/candidates/{fragrance,general/local,general/import}` | Rows are item Work Orders (BR4, BR5) |
| `…/candidates/<bucket>/:rm_slug/{suppliers,add-to-draft,work-order/approve,correction}` | Path param becomes `:item_id`; add-to-draft creates a line in the item unit (BR10) |
| `…/candidates/<bucket>/work-order/approve-bulk` | Item Work Orders only |
| `GET /api/app/purchase/po/prodev-sources` | Unchanged path; item PO lines have no Prodev source until S9 (BR4) |
| `GET /api/app/purchase/tracking/*` | Item identity and line unit; old-row POs hidden (BR3) |
| `GET /api/app/purchase/tracking/production-items` | Item lines only (BR3). Each row adds the optional `item`, `unit_id`, `item_unit_ratio`, `item_unit`, `item_unit_qty` (BR26); `rm.code` = SKU, `rm.name` = item name, `unit` = line unit. `search` matches the SKU and the item name |
| `GET /api/app/purchase/tracking/deliveries` | Shipments of item POs only (BR3); same fields |
| Payment and term-document endpoints (`POST /api/app/purchase/po/:slug/payments[/:payment_slug/cancel]` and the term-document paths under `/api/app/purchase/po/:slug`) | Same paths and fields; an old-row PO answers 404 (BR3). The first payment auto-start reads item lines and takes planned days from earlier item-line productions (BR25) |
| Shipment save (`POST`/`PATCH /api/app/purchase/tracking/:poSlug/shipments[/:shipmentSlug]`), `GET /api/app/purchase/tracking/destination-warehouses` | Per-item destination: FG item → STANDARD FINISH_GOODS allowed (BR13). S4-1: a save with a file, a destination, or SJ data (`touchesIncoming`, `tracking.service.ts:876-881`) on a PO with item lines answers 409 `QC_ITEM_FLOW_PENDING` before any write and before the termin-tracking document checks (BR22). Every new shipment needs a document (termin-tracking BR36), so S4-1 refuses every shipment save of an item PO |
| `GET /api/app/forecast/rm` (Open PO read) | Item Open PO from item PO lines in the item unit (BR17); same response fields |

## Changed endpoints (S4-2)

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

| Item | Removal |
|---|---|
| `GET /api/integration/v1/purchase-orders`, `GET /api/integration/v1/purchase-orders/:slug` | Route, controller, service, `@erp/shared` `integration/purchase-order`, the OpenAPI paths (`lib/integration-openapi.ts`, `docs/integration/openapi.v1.json`), the web integration docs entries, Postman entries, and tests. The path answers 404 |
| Scopes `integration:purchase-order:{fragrance,import,local}:read` | Removed from `INTEGRATION_SCOPES` and the API key form; the migration removes them from stored keys (`data.md`) |
| `docs/modules/integration/` purchase order docs | Marked removed, with a link to this module |
