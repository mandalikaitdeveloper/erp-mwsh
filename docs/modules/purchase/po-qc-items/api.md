# PO and QC on items — API

Status: S4-1 implemented (plan [2026-12-11-item-s4-1-po](../../../plans/2026-12-11-item-s4-1-po.md)); S4-2 planned (S4-2). Paths stay unless this file says otherwise. Every response goes through `sendSuccess`; every write
writes the activity log; S4-1 keys stay (BR20); S4-2 adds keys ([Permission keys (S4-2)](#permission-keys-s4-2)). Contract: `@erp/shared` `purchase/po`, `purchase/po/candidates`,
`purchase/approval`, `purchase/tracking`, `qc/incoming`, `qc/issue`.

## Contract rules

| Rule | Decision |
|---|---|
| Item identity in requests | `item_id` (UUID) replaces `rm_slug` in bodies, queries, and paths (S8 BR18 pattern, BR18). A PO line is named by `po_item_slug` |
| Item identity in responses (user, 2026-12-13) | Items replace RM and FG (BR18). Every PO line, PO line list row, candidate row, approval correction, tracking item, shipment item, and Delivery production row carries `item { id, sku, name, type }`, `unit { id, name }` (line unit), `item_unit_ratio { n, d }` (text, `RatioText`), `item_unit { id, name }`, and `item_unit_qty`. PO detail lines also carry `unit_locked`. These fields sit on the row itself; no side map. An amend audit line (`PurchaseOrderAmendAuditSchema.items`, PO change history) carries `item_slug` (the PO line slug), `sku`, `item_name`, and `unit_name` instead of `rm_name` |
| RM and FG fields | Removed from the S4-1 schemas: `rm`, `rm_slug`, `rm_code`, `rm_name`, `uom`, `paired_fg`, `anchor_rm_slug` (old rows never show, BR3). Two steps for L212: T33 adds the item fields as optional and marks the RM fields optional and deprecated; T34, after the BE and FE tracks, makes the item fields required and removes the RM fields. The frozen compat tests of PO responses retire in T34 (H06 break; reload the web app after deploy). QC and receipt schemas follow the same rule in S4-2 |
| Quantities | In the line unit (BR9). Responses add `item_unit_qty` where a screen shows "= n <item unit>" |
| Errors | 422 for a refused item, unit, or fraction (BR1, BR6, BR15, BR12 sync); 409 `PO_LINE_UNIT_LOCKED` (BR24), 409 `QC_ITEM_FLOW_PENDING` (BR22, S4-1 only; retired in S4-2), and 409 `ITEM_HAS_PURCHASE`. S4-2 codes: [Error codes (S4-2)](#error-codes-s4-2) |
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
| Shipment save (`POST`/`PATCH /api/app/purchase/tracking/:poSlug/shipments[/:shipmentSlug]`), `GET /api/app/purchase/tracking/destination-warehouses` | Per-item destination: S4-2 changes it to the main Warehouses only ([Changed endpoints (S4-2)](#changed-endpoints-s4-2)). S4-1: a save with a file, a destination, or SJ data (`touchesIncoming`, `tracking.service.ts:876-881`) on a PO with item lines answers 409 `QC_ITEM_FLOW_PENDING` before any write and before the termin-tracking document checks (BR22). Every new shipment needs a document (termin-tracking BR36), so S4-1 refuses every shipment save of an item PO | implemented (BR22 409); S4-2 change planned |
| `GET /api/app/forecast/rm` (Open PO read) | Item Open PO from item PO lines in the item unit (BR17); same response fields | implemented |

## Changed endpoints (S4-2)

Status: planned (S4-2). Phase per row: [flow.md → Delivery](flow.md#delivery-s4-2). Paths and keys stay unless the
row says otherwise. Every write keeps its `idempotency_key`, `expected_version`, and activity log. Item identity on
each row follows [Item identity in QC responses](#item-identity-in-qc-responses-s4-2). Old `rm_id` rows answer 404 on
a detail and do not show in a list (BR3).

| Method and path | Change | Phase |
|---|---|---|
| `GET /api/app/purchase/tracking/destination-warehouses`, `GET /api/app/qc/incoming/destination-warehouses` | The shared reader (`destination-warehouse.shared.ts:10-24`) returns the live holders of the main mark only: at most two rows `{ slug, name, kind }`, where `kind` comes from `main_kind` (RAW_MATERIAL → `RM`, FINISH_GOODS → `FG`). No Warehouse holds a mark: an empty list. Same keys and same row shape (no field change). Consumers: the shipment sheet and the `Terima Fisik` dialog (BR13, AC46) | P1 |
| Shipment save `POST /api/app/purchase/tracking/:poSlug/shipments`, `PATCH …/shipments/:shipmentSlug` | (1) The BR22 409 `QC_ITEM_FLOW_PENDING` is removed (BR27). (2) An old-row PO answers 404 `NOT_FOUND` before any file is read or stored (BR28): `itemLinesOnly` applies to the save (`tracking.service.ts:199-203,672`); the internal legacy schemas `LegacyTrackingShipmentItemSchema` and `TrackingShipmentSaveResultSchema` retire. (3) `destination_warehouse_slug` must name the main RM holder; an FG item line may name the main FG holder in its per-item destination; any other Warehouse, Q included, answers 422 `QC_DESTINATION_NOT_ALLOWED` at the field (BR13, AC12). (4) No main holder for a needed type: 409 `WAREHOUSE_MAIN_NOT_SET` "Gudang utama belum diatur" (BR34, AC45). (5) The QC incoming of the item lines is created at Q with item rows (`item_id`, `item_type`, line unit snapshot); the destination type is stored per item | P2 |
| `GET /api/app/qc/incoming`, `GET /api/app/qc/incoming/:slug` | Item rows only (BR3). Lots carry the item identity (BR29). The detail adds `penyerahan[]`: `slug`, `penyerahan_number` (null in DRAFT), `status`, `destination_kind`, `destination_warehouse` (`slug`, `name`; the current main holder for a DRAFT, null when none), `line_count`, `submitted_at`, `submitted_by` (ui.md section "Penyerahan"; the lines are on the `Penyerahan` detail). A lot `good_qty` is its remaining GOOD (BR39) | P2 |
| `POST /api/app/qc/incoming/:slug/receive` (`Terima Fisik`) | Posts GOOD of each received row at Q in the item ledger, one posting group per row (BR14, BR32), at the posting time (BR31; `received_on` keeps its limits). A per-row destination change takes the main RM holder, or for an FG item line the main FG holder; else 422 `QC_DESTINATION_NOT_ALLOWED` (BR13, AC41). A row without a change keeps its stored destination type and is not refused when the mark moved (BR44). Errors added: 409 `WAREHOUSE_MAIN_NOT_SET` (BR34), 409 `STOCK_WAREHOUSE_FROZEN` (opname at Q, BR49), 400 `STOCK_LOCATION_INVALID` (Q in Trash, BR35), 422 `QC_ITEM_UNIT_QTY_INVALID` (BR15) | P2 |
| `POST /api/app/qc/incoming/:slug/counts`, `/decisions`, `/corrections` | Post at Q in the item ledger, one posting group per row (BR14, BR32). A decision with GOOD > 0 adds the lot to the open `Penyerahan` DRAFT of its incoming and destination type, or creates it (BR40). A decision correction of a lot with `handed_over_qty > 0` answers 409 `QC_LOT_HANDED_OVER` (BR45); a receive or count correction is already refused by `QC_DOWNSTREAM_EXISTS` once the lot has a decision (`qc.shared.ts:325-327`). 422 `QC_ITEM_UNIT_QTY_INVALID` replaces `QC_FG_QTY_NOT_WHOLE` on item lots (BR15) | P2 |
| `GET /api/app/qc/incoming/:slug/sampling-plans` | Units by id (BR16): the line unit, else the item unit, passes the `PCS` text test; the plan lot quantity is the lot quantity, or the lot quantity × the line factor. No new field: the screen shows the lot quantity in the line unit from the lot row (Consumer rule). A stored plan keeps its `lot_qty` in `PCS` | P2 |
| `POST /api/app/qc/incoming`, `PATCH /api/app/qc/incoming/:slug` (LEGACY create and update) | Routes unchanged: the create answers 409 `ARRIVAL_VIA_TRACKING` (`incoming.controller.ts:47`). The unreachable service `create` and `update`, which write `rm_id` rows, are removed (BR28); their 14 test files move to the arrival fixture | P2 |
| `POST /api/app/qc/incoming/:slug/cancel` | No change (shipment-arrival BR10) | – |
| `GET /api/app/qc/issue`, `GET /api/app/qc/issue/:slug` | Item rows only (BR3); lot references carry the item identity (BR29). An item line adds `released_qty` (P4) and the detail adds `releases[]` (P4) | P2, P4 |
| `POST /api/app/qc/issue` | Item lots at Q: GOOD → REJECT at Q, one posting group per line (BR33, BR32). A line above the lot remaining GOOD keeps 400 `STOCK_INSUFFICIENT` (`issue.service.ts:425-427`). The DRAFT line of the lot follows the new remaining GOOD (BR40) | P2 |
| `POST /api/app/qc/issue/:slug/returns` | Item lots: no stock movement; the lot moves the quantity from `loan_outstanding_qty` to `reject_qty` (BR33) | P2 |
| `POST /api/app/qc/issue/:slug/settlements` | Item lots: REJECT − at Q in one posting group (BR33) | P2 |
| `POST /api/app/qc/issue/:slug/reverse`, `…/returns/:event_slug/reverse`, `…/settlements/:event_slug/reverse` | The opposite entries, one posting group per issue line for the issue reversal. A return reversal below the released quantity answers 409 `QC_RELEASE_EXISTS` (P4, CHECK `qc_issue_items_release_check` as backstop) | P2, P4 |
| `GET /api/app/purchase/po/:slug` (receipts) | Receipt rows carry the item identity and no `rm` object (BR29). The old receipt endpoints `/api/app/purchase/po/:slug/receipts[...]` keep their old-row schema (non-goal) | P2 |
| `DELETE /api/app/item/{rm,fg}/:id` (item Trash move, `rm.route.ts:102`) | 409 `ITEM_HAS_OPEN_PURCHASE` while an open PO line, an open QC incoming item, an open LOAN goods issue, or a `Penyerahan` DRAFT line names the item (BR30) | P2 |
| `GET/POST/PUT …/warehouse/stock/fg/disposal[...]` | The Warehouse may be the QC Warehouse (BR47); item options at Q list REJECT stock there | P4 |
| `…/warehouse/stock-opname` plan and count | The QC Warehouse is accepted; its count snapshot lists items with a non-zero balance in any condition at Q, plus added items; GOOD only (BR49) | P4 |
| Item stock reads (`/warehouse/stock/*`, Detail Gudang stock tab) | The QC Warehouse shows GOOD and REJECT per item; Tersedia stays STANDARD GOOD only (BR37). Adjust, "Saldo Awal", and transfer pickers keep it out (BR50) | P4 |


## New endpoints (S4-2)

Status: planned (S4-2). Base `/api/app/qc/penyerahan` (P2), the release (P4), and the RM disposal (P4). Every list and
detail of the QC module also needs a PO category key, as today (`permissions.ts:219,223`): `purchase:po:<category>:read`,
`:receive`, or `:reverse`; it limits the list rows, and a detail or an action on a document of another category answers
403 (`assertPurchaseCategory`, `qc.shared.ts:71-76`, the existing QC rule; S05).
Writes take `forbidActAs` (S14) and write the activity log (S02).

| Method and path | Purpose (consumer) | Permission | Request | Response | Errors |
|---|---|---|---|---|---|
| `GET /api/app/qc/penyerahan` | `Penyerahan` list (`/qc/penyerahan`, paged) | `qc:penyerahan:read` + category key | query `page`, `take` (`zListTake` 1–500, ADR 0026; the screen sends 50), `status` (DRAFT, POSTED, REVERSED), `destination_kind`, `search` (number, incoming number, PO number); order `created_at` desc, then `id` (D10, `GetPagination`, `withListWindow`) | rows: `slug`, `penyerahan_number`, `status`, `incoming` (`slug`, `incoming_number`), `po` (`slug`, `po_number`), `destination_kind`, `destination_warehouse` (stored, or the current main holder for a DRAFT, or null), `line_count`, `created_at`, `submitted_at`; paging meta | 401, 403, 422 |
| `GET /api/app/qc/penyerahan/:slug` | Detail (`/qc/penyerahan/$slug`) | `qc:penyerahan:read` + category key | – | header as the list row plus `version`, `qc_warehouse`, `submitted_by`, `reversed_by`, `reversed_at`, `reverse_reason`; `lines[]`: `slug`, `lot` (`slug`, `lot_code`, `supplier_batch`), the item identity (BR29), `remaining_good_qty` (DRAFT: the lot `good_qty`), `qty` and `item_unit_qty` (posted) | 401, 403, 404 |
| `POST /api/app/qc/penyerahan/:slug/submit` | "Ajukan" of a DRAFT (BR40). Posts at once | `qc:penyerahan:submit` + category key | `expected_version`, `idempotency_key` (UUID), `lines[]` (1–200, unique `line_slug`): `line_slug`, `qty` (> 0, 2 decimals, line unit). A line left out is not posted and goes to the next DRAFT | the posted document (detail shape), 200 | 401, 403, 404; 409 `STALE_VERSION`; 409 `QC_PENYERAHAN_STATE_INVALID` (not DRAFT, D12); 422 `QC_PENYERAHAN_QTY_INVALID` (above the lot remaining GOOD, or a lot without a decision, BR39); 422 `QC_ITEM_UNIT_QTY_INVALID` (BR15); 409 `WAREHOUSE_MAIN_NOT_SET` (BR34); 400 `STOCK_INSUFFICIENT` (item GOOD at Q short, BR39); 409 `STOCK_WAREHOUSE_FROZEN` (BR38); 409 `IDEMPOTENCY_CONFLICT` (same key, other payload, BR41) Error order under the DRAFT row lock (`FOR UPDATE`): status not DRAFT → 409 `QC_PENYERAHAN_STATE_INVALID` first, then a stale `expected_version` → 409 `STALE_VERSION`; a `line_slug` that is not a line of this DRAFT → 422 `QC_PENYERAHAN_LINE_INVALID` at `lines.<i>.line_slug` (ARC, 2026-12-15) |
| `POST /api/app/qc/penyerahan/:slug/reverse` | "Balik" of a POSTED document (BR42) | `qc:penyerahan:reverse` + category key | `expected_version`, `idempotency_key`, `reason` (1–500) | the document, status REVERSED, 200 | 401, 403, 404; 409 `STALE_VERSION`; 409 `QC_PENYERAHAN_STATE_INVALID` (not POSTED, a second reversal, D12); 400 `STOCK_INSUFFICIENT` (GOOD Tersedia at the main Warehouse short, BR42); 409 `STOCK_WAREHOUSE_FROZEN`; 409 `IDEMPOTENCY_CONFLICT` |
| `GET /api/app/qc/penyerahan/:slug/print-data` | "Cetak" with the QC and receiver signature boxes | `qc:penyerahan:read` + category key | – | number, `submitted_at`, `submitted_by`, QC Warehouse, destination Warehouse, incoming and PO numbers, supplier name, lines (lot code, SKU, name, `qty` with the line unit, `item_unit_qty` with the item unit), status | 401, 403, 404; 409 `QC_PENYERAHAN_STATE_INVALID` for a DRAFT |
| `POST /api/app/qc/issue/:slug/releases` | "Lepas ke Good" of a LOAN goods issue (BR48) | `qc:issue:release` + category key | `expected_version`, `idempotency_key`, `issue_item_slug`, `qty` (line unit), `reason` | the goods issue detail, 200 | 401, 403, 404; 409 `STALE_VERSION`; 422 `QC_RELEASE_QTY_INVALID` (above returned − released, or a CONSUMPTION issue); 422 `QC_ITEM_UNIT_QTY_INVALID`; 400 `STOCK_INSUFFICIENT` (REJECT at Q short); 409 `STOCK_WAREHOUSE_FROZEN` |
| `POST /api/app/qc/issue/:slug/releases/:event_slug/reverse` | Reversal of a release, once, whole (BR48) | `qc:issue:reverse` + category key | `expected_version`, `idempotency_key`, `reason` | the goods issue detail, 200 | 401, 403, 404; 409 `QC_RELEASE_ALREADY_REVERSED` (D12); 400 `STOCK_INSUFFICIENT` (lot remaining GOOD or GOOD at Q short); 409 `STOCK_WAREHOUSE_FROZEN` |
| `GET/POST/PUT /api/app/warehouse/stock/rm/disposal[...]` (list, item options, create, detail, update, cancel, approve, attachments, download) | RM disposal at the QC Warehouse (BR47); same shapes as `/fg/disposal` | `warehouse:item-stock:rm:read`, `warehouse:item-stock:rm:dispose`, `warehouse:item-stock:rm:approve-dispose` (the FG route key pattern of `disposal.route.ts:83-160`) | as FG; lines take RM items with 2 decimals | as FG | as FG; 400 `STOCK_LOCATION_INVALID` for a Warehouse other than Q |

The DRAFT is created by the system (BR40): no create endpoint and no line edit endpoint exist. The submit carries the
line edits. The print reads the stored document only.

## Permission keys (S4-2)

New keys in `packages/shared/src/rbac/permissions.ts`, with the level and dependency maps (`permission-levels.ts`,
`permission-dependencies.ts`) and the web permission scopes. No key starts with `qc:handover:` (AB16): the
migration `20261214120000_remove_handover_role_permissions` already removed those keys from role rows.

| Key | Group | Depends on | Phase |
|---|---|---|---|
| `qc:penyerahan:read` | QC — Penyerahan | – | P2 |
| `qc:penyerahan:submit` | QC — Penyerahan | `qc:penyerahan:read` | P2 |
| `qc:penyerahan:reverse` | QC — Penyerahan | `qc:penyerahan:read` | P2 |
| `qc:issue:release` | QC — Goods Issue | `qc:issue:read` | P4 |
| `warehouse:item-stock:rm:dispose` | Gudang — Stok Item | `warehouse:item-stock:rm:read` | P4 |
| `warehouse:item-stock:rm:approve-dispose` | Gudang — Stok Item | `warehouse:item-stock:rm:read` | P4 |

Unchanged: the main mark uses `warehouse:update` with `warehouse:read` ([supply api](../../warehouse/supply/api.md));
the opname at Q uses `warehouse:opname:*`; `qc:incoming:*` and `qc:issue:*` keep their meaning. The text of
`qc:incoming:receive` changes from "ke HOLD gudang QC" to "ke gudang QC" (no key change).

## Item identity in QC responses (S4-2)

BR29 applies the S4-1 rule (Contract rules above) to: the QC incoming item and lot, the lot reference of a goods issue
line (`QCLotReferenceSchema`), the `Penyerahan` line, and the PO detail receipt row. Each carries `item { id, sku, name,
type }`, `unit { id, name }` (line unit), `item_unit_ratio { n, d }`, `item_unit { id, name }`, and `item_unit_qty`.
Removed: `rm`, `rm_slug`, `rm_code`, `rm_name`, `uom`, `paired_fg`, the lot `fg`, and `QCRawMaterialReferenceSchema`,
`QCFinishedGoodReferenceSchema` from the item path. H06: breaking, in the PR with `apps/web`, in two contract steps
(L212): the lock adds the item fields as optional and marks the RM fields deprecated; the last contract task makes the
item fields required and removes the RM fields. `packages/shared/src/purchase/receipt/receipt.schema.ts` keeps `rm`
(old receipt endpoints). The web reloads after the deploy.

## Error codes (S4-2)

New codes go into `@erp/shared` beside their schema. Statuses follow the existing QC and stock codes.

| Status | Code | When | Phase |
|---|---|---|---|
| 422 | `QC_DESTINATION_NOT_ALLOWED` (exists; scope widened) | A destination that is not the main holder of an allowed type, at the shipment save or at `Terima Fisik` (BR13) | P2 |
| 409 | `WAREHOUSE_MAIN_NOT_SET` | The main holder of a needed type is missing: shipment save, `Terima Fisik`, `Penyerahan` submit (BR34). Message "Gudang utama belum diatur" | P2 |
| 422 | `QC_ITEM_UNIT_QTY_INVALID` | An item-unit quantity (qty × line factor) is not whole for an FG item or has more than 2 decimals for an RM item (BR15). Same message as the PO line rule (`purchase-order.shared.ts:477-483`) | P2 |
| 422 | `QC_PENYERAHAN_QTY_INVALID` | A submit line above the lot remaining GOOD, or on a lot without a decision (BR39) | P2 |
| 409 | `QC_PENYERAHAN_STATE_INVALID` | Submit of a document that is not DRAFT, reverse of one that is not POSTED, print of a DRAFT (D12: wrong state → 409) | P2 |
| 409 | `QC_RELEASE_ALREADY_REVERSED` | A second reversal of a release (D12) | P4 |
| 409 | `QC_LOT_HANDED_OVER` | A decision correction on a lot with a posted `Penyerahan` that is not reversed (BR45) | P2 |
| 409 | `ITEM_HAS_OPEN_PURCHASE` | Item Trash move with an open PO line, QC incoming item, LOAN goods issue, or `Penyerahan` DRAFT line (BR30) | P2 |
| 422 | `QC_RELEASE_QTY_INVALID` | A release above the returned quantity not released, or on a CONSUMPTION issue (BR48) | P4 |
| 409 | `QC_RELEASE_EXISTS` | A return reversal that would leave the returned quantity below the released quantity | P4 |
| – | `QC_ITEM_FLOW_PENDING` | Retired from the contract and the web (BR27) | P2 |

Main mark and QC Warehouse codes (`WAREHOUSE_MAIN_LOCKED`, `WAREHOUSE_QC_INCOMING_EXISTS`, `WAREHOUSE_HAS_SUPPLY`,
`WAREHOUSE_SUPPLY_INVALID`): [supply api](../../warehouse/supply/api.md#main-mark-s4-2).

## Removed (S4-1, BR19)

| Item | Removal | Status |
|---|---|---|
| `GET /api/integration/v1/purchase-orders`, `GET /api/integration/v1/purchase-orders/:slug` | Route, controller, service, `@erp/shared` `integration/purchase-order`, the OpenAPI paths (`lib/integration-openapi.ts`, `docs/integration/openapi.v1.json`), the web integration docs entries, Postman entries, and tests. The path answers 404 | removed |
| Scopes `integration:purchase-order:{fragrance,import,local}:read` | Removed from `INTEGRATION_SCOPES` and the API key form; the migration removes them from stored keys (`data.md`) | removed |
| `docs/modules/integration/` purchase order docs | Marked removed, with a link to this module ([integration purchase order](../../integration/purchase-order/README.md)) | removed |
