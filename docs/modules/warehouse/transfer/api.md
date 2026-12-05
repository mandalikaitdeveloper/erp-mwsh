# Warehouse transfer — API

After the contract lock, the source of truth is `@erp/shared`
(`packages/shared/src/warehouse/transfer/`) and the route files in
`apps/api/src/modules/application/warehouse/transfer/`. This file lists endpoints, permissions,
and error cases. Error envelope and codes: `apps/api/docs/ERROR_HANDLING.md`.

Base path: `/api/app/warehouse/transfer`. Every write carries an `idempotency_key` (S11); a
replay returns the stored first response with `replayed: true`. Every write route refuses an
act-as session with 403 `ACT_AS_BLOCKED` (`forbidActAs`, act-as BR7). Every write on an existing transfer carries `expected_version`
(D12).

"Any transfer key" means one of the eight `warehouse:transfer:*` keys (`requireAnyPerm`). A
screen that an action key opens can then read what it shows.

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/` | List, page and take (D10) | `warehouse:transfer:read` | 200 | 401, 403 | implemented |
| GET | `/warehouse-options` | Warehouses with the `STANDARD` role for the pickers and filters; the query `purpose` and `source_warehouse` (revision 2026-11-22) | any transfer key | 200 | 401, 403, 422 (`purpose`) | implemented |
| GET | `/item-options` | Items with their GOOD and REJECT stock at the source Warehouse | `warehouse:transfer:write` | 200 | 400, 401, 403, 422 | implemented |
| GET | `/settings/approval-policy` | The two switches, the revision, and the history | `system:settings:manage` | 200 | 401, 403 | implemented |
| PUT | `/settings/approval-policy` | Change a switch, with a reason and `expected_revision`; refuses an act-as session (`forbidActAs`) | `system:settings:manage` | 200 | 401, 403, 409, 422 | implemented |
| GET | `/:slug` | Detail: lines, receipts, difference outcomes, history | any transfer key | 200 | 401, 403, 404 | implemented |
| GET | `/:slug/print` | Data of one printout: `kind`, and `receipt` for a bukti penerimaan | `warehouse:transfer:read` | 200 | 401, 403, 404, 409 | implemented |
| POST | `/` | Create a draft | `warehouse:transfer:write` | 201 | 400, 401, 403, 409, 422 | implemented |
| PUT | `/:slug` | Edit a draft | `warehouse:transfer:write` | 200 | 400, 401, 403, 404, 409, 422 | implemented |
| POST | `/:slug/submit` | Submit a draft; it becomes a packing list | `warehouse:transfer:write` | 200 | 400 (BR3, BR34), 401, 403, 404, 409 | implemented |
| POST | `/:slug/request-send` | Submit the prepared quantities for the send approval. Optional `items` with the prepared quantities: the save and the submit run in one transaction ("Simpan dan Ajukan") | `warehouse:transfer:prepare` | 200 | 400, 401, 403, 404, 409, 422 | implemented |
| POST | `/:slug/approve` | Approve the prepared quantities | `warehouse:transfer:approve-send` | 200 | 401, 403, 404, 409 | implemented |
| POST | `/:slug/reject` | Reject the prepared quantities with a reason | `warehouse:transfer:approve-send` | 200 | 401, 403, 404, 409, 422 | implemented |
| POST | `/:slug/cancel` | Cancel before send, with a reason | `warehouse:transfer:write` | 200 | 401, 403, 404, 409, 422 | implemented |
| POST | `/:slug/prepare` | Save the prepared quantities | `warehouse:transfer:prepare` | 200 | 400, 401, 403, 404, 409, 422 | implemented |
| POST | `/:slug/send` | Post the send | `warehouse:transfer:send` | 200 | 400, 401, 403, 404, 409 | implemented |
| POST | `/:slug/receipts` | Save a receipt check | `warehouse:transfer:receive` | 201 | 400, 401, 403, 404, 409, 422 | implemented |
| POST | `/:slug/receipts/:receipt/approve` | Approve a receipt check | `warehouse:transfer:approve-receive` | 200 | 400, 401, 403, 404, 409 | implemented |
| POST | `/:slug/receipts/:receipt/reject` | Reject a receipt check with a reason | `warehouse:transfer:approve-receive` | 200 | 401, 403, 404, 409, 422 | implemented |
| POST | `/:slug/resolutions` | Record a return or a loss within the free difference | `warehouse:transfer:receive` | 201 | 400, 401, 403, 404, 409, 422 | implemented |
| POST | `/:slug/resolutions/:id/confirm` | The source Warehouse confirms a return | `warehouse:transfer:send` | 200 | 400, 401, 403, 404, 409 | implemented |
| POST | `/:slug/resolutions/:id/approve` | Approve a loss | `warehouse:transfer:approve-loss` | 200 | 401, 403, 404, 409 | implemented |
| POST | `/:slug/resolutions/:id/reject` | Reject a loss with a reason | `warehouse:transfer:approve-loss` | 200 | 401, 403, 404, 409, 422 | implemented |
| POST | `/:slug/resolutions/:id/cancel` | Cancel a waiting return or loss | `warehouse:transfer:receive` | 200 | 401, 403, 404, 409 | implemented |

## Warehouse scope per endpoint (revision 2026-11-22)

Status of every row: implemented (plan `docs/plans/2026-11-22-warehouse-transfer-scope-supply.md`). The route
guards above do not change (S01). The service applies the Warehouse scope of the actor
(`resolveWarehouseScope`, README BR28) under the transfer row lock, before the replay check (A23).
"Not readable" means neither the source nor the destination is in the scope: 404 `NOT_FOUND`, the
reply for a missing slug (BR31). "Other side" means the transfer is readable but the side of the
action is not in the scope: 403 `STOCK_TRANSFER_SCOPE_FORBIDDEN` (A16).

| Method | Path | Side (README) | Out of scope |
|---|---|---|---|
| GET | `/` | either (BR31): the rows, the total, and the group counts hold only transfers with a side in scope | left out |
| GET | `/warehouse-options` | see Warehouse options below (BR35) | left out |
| GET | `/item-options` | source (BR29) | 400 `STOCK_TRANSFER_INVALID` "Gudang asal tidak ditemukan" (A17) |
| GET | `/:slug`, `/:slug/print` | either (BR31) | 404 |
| POST | `/` | source (BR29); then the route check (BR34) | 400 `STOCK_TRANSFER_INVALID` "Gudang tidak ditemukan" (A17) |
| PUT | `/:slug` | source, the current one and the new one (BR29); then the route check (BR34) | not readable 404; other side 403; new source out of scope 400 (A17) |
| POST | `/:slug/submit` | source (BR29); then the route check (BR34) | not readable 404; other side 403 |
| POST | `/:slug/cancel` | source (BR29) | not readable 404; other side 403 |
| POST | `/:slug/prepare`, `/:slug/request-send` | source (BR29) | not readable 404; other side 403 |
| POST | `/:slug/approve`, `/:slug/reject` | source (BR29) | not readable 404; other side 403 |
| POST | `/:slug/send` | source (BR29) | not readable 404; other side 403 |
| POST | `/:slug/resolutions/:id/confirm` | source (BR29) | not readable 404; other side 403 |
| POST | `/:slug/receipts` | destination (BR30) | not readable 404; other side 403 |
| POST | `/:slug/receipts/:receipt/approve`, `/:slug/receipts/:receipt/reject` | destination (BR30) | not readable 404; other side 403 |
| POST | `/:slug/resolutions` | destination (BR30) | not readable 404; other side 403 |
| POST | `/:slug/resolutions/:id/approve`, `/:slug/resolutions/:id/reject` | destination (BR30) | not readable 404; other side 403 |
| POST | `/:slug/resolutions/:id/cancel` | destination (BR30) | not readable 404; other side 403 |
| GET, PUT | `/settings/approval-policy` | none: a system setting | – |

A system position and a holder of `warehouse:read` have every Warehouse in scope. The actor rules of
BR6, BR13, and BR17 still apply after the scope check.

### Warehouse options (`GET /warehouse-options`)

Status: implemented. The response item keeps
its shape (`slug`, `name`, `type`). Every row is a `STANDARD` Warehouse that is not trashed (A22).

| Param | Values | Result |
|---|---|---|
| `purpose` | `filter` (default) | The Warehouses of the actor's scope. Consumer: the list filters and the Detail Gudang section |
| `purpose` | `source` | The Warehouses of the actor's scope. Consumer: Gudang asal of the form |
| `purpose` | `destination`, with `source_warehouse` (required) | The Warehouses supplied from `source_warehouse` ([supply](../supply/README.md)). Empty when the source is missing, trashed, or outside the actor's scope. Consumer: Gudang tujuan of the form |
| `source_warehouse` | Warehouse slug | Only with `purpose=destination`; otherwise 422 |

The static paths (`/warehouse-options`, `/item-options`, `/settings/…`) are registered before
`/:slug`. The transfer route is mounted in `warehouse.route.ts` before `GET /warehouse/:slug`.
The Warehouse slug generator never issues the slugs `transfer` and `dalam-perjalanan`
(`apps/api/src/modules/application/warehouse/warehouse.service.ts:169-181`); the migration
renames an existing Warehouse with one of them (to `<slug>-<left(md5(id), 8)>` from the revision
2026-11-22; `data.md` → Revision 2026-11-22).

## List query

| Param | Values | Default |
|---|---|---|
| `page`, `take` | page ≥ 1; take 1–500 (user, 2026-11-21) | 1, 20 |
| `status_group` | `draft` (`DRAFT`), `preparing` (`PACKING_LIST`, `PREPARED`), `pending_approval` (`PENDING_SEND_APPROVAL`), `ready_to_send` (`READY_TO_SEND`), `in_transit` (`IN_TRANSIT`), `completed` (`COMPLETED`), `cancelled` (`CANCELLED`) | all |
| `search` | document number | empty |
| `entity_type` | `RM`, `FG` | all |
| `source_warehouse`, `destination_warehouse` | Warehouse slug | all |
| `sortBy` | `created_at`, `document_number` (D05) | `created_at` |
| `sortOrder` | `asc`, `desc` | `desc` |

The list reply holds the count per `status_group` for the other filters, from one grouped query.

## Error cases

A value that the request schema refuses answers 422 (`apps/api/src/lib/validator.ts:10`): an
unknown `stock_condition` such as HOLD, a quantity that is not positive, an empty reason. A rule
that needs a database read answers 400 or 409 from the service.

| Status | `code` | When | Status |
|---|---|---|---|
| 400 | `STOCK_TRANSFER_INVALID` | BR1–BR3: an item of the other entity type, equal Warehouses, a Warehouse with the wrong type or role, or a trashed Warehouse | implemented |
| 400 | `STOCK_TRANSFER_ROUTE_INVALID` | BR34: on create, edit, or submit, the destination is not supplied from the source. Message "Gudang tujuan tidak dipasok dari gudang asal" | implemented |
| 403 | `STOCK_TRANSFER_SCOPE_FORBIDDEN` | BR29, BR30: the transfer is readable, but the side of the action is outside the actor's scope. Message "Gudang asal transfer ini di luar akses gudang Anda" or "Gudang tujuan transfer ini di luar akses gudang Anda" | implemented |
| 404 | `NOT_FOUND` (exists) | BR31: neither side of the transfer is in the actor's scope (same reply as a missing slug) | implemented |
| 400 | `STOCK_TRANSFER_QUANTITY_INVALID` | BR9, BR12, BR16, BR17: a quantity above its limit, or nothing to send | implemented |
| 400 | `STOCK_INSUFFICIENT` (exists) | BR11: the source stock is below the prepared quantity at send | implemented |
| 409 | `STOCK_TRANSFER_STATE_INVALID` | An action that the status does not allow (BR5, BR18, AB8) | implemented |
| 409 | `STOCK_TRANSFER_ACTOR_INVALID` | BR6, BR13, BR17: an actor decides an entry of its own | implemented |
| 409 | `STOCK_TRANSFER_PENDING_EXISTS` | A receipt check waits for its approval, and a new receipt check is sent (A14) | implemented |
| 409 | `STOCK_TRANSFER_POLICY_STALE` | `expected_revision` of a policy change is not the current revision | implemented |
| 409 | `STALE_VERSION` (exists) | `expected_version` is not the current version | implemented |
| 409 | `IDEMPOTENCY_CONFLICT` (exists) | The same key with another payload | implemented |
| 409 | `WAREHOUSE_HAS_TRANSFER` | A Warehouse archive, role change, or type change while an open transfer names it; a trash clean while any transfer names it | implemented |
| 404 | `NOT_FOUND` (exists) | A missing transfer slug, receipt id, or resolution id; the Warehouse detail, update, delete, or restore of the system Warehouse | implemented |
| 422 | `VALIDATION_ERROR` (exists) | A field fails the schema; a required reason is empty | implemented |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-21 | New module contract `warehouse/transfer` (24 endpoints) | no | [plan](../../../plans/2026-11-21-warehouse-transfer.md) |
| 2026-11-21 | `WarehouseStockRole` gains `IN_TRANSIT` (see `data.md`). The application Warehouse list and detail never return the system row | additive enum value | [plan](../../../plans/2026-11-21-warehouse-transfer.md) |
| 2026-11-21 | The integration Warehouse schemas (`packages/shared/src/integration/warehouse/warehouse.schema.ts`) get their own two-value role enum (`STANDARD`, `QC_INCOMING`), so `docs/integration/openapi.v1.json` does not change. The integration list and detail never return the system row | no | [plan](../../../plans/2026-11-21-warehouse-transfer.md) |
| 2026-11-21 | `StockDocumentSequenceType` gains `TRF` | no | [plan](../../../plans/2026-11-21-warehouse-transfer.md) |
| 2026-11-22 | `GET /warehouse-options` gains the optional query `purpose` (`filter`, `source`, `destination`) and `source_warehouse`; new shared query schema in `packages/shared/src/warehouse/transfer/transfer.schema.ts`. Every read and write applies the Warehouse scope; the response shapes do not change | no (additive query; stricter access) | [plan](../../../plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| 2026-11-22 | New error codes `STOCK_TRANSFER_ROUTE_INVALID` (400) and `STOCK_TRANSFER_SCOPE_FORBIDDEN` (403) | no | [plan](../../../plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| 2026-11-22 | `packages/shared/src/rbac/permission-dependencies.ts`: every `warehouse:transfer:*` key also needs `warehouse:read`; `packages/shared/src/rbac/warehouse-access.ts` gains the list of keys that need Warehouse access and the scope helper (README SOP A02). `GET /api/app/rbac/permissions` returns the new `depends_on` | no (additive) | [plan](../../../plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| 2026-11-21 | Stok RM and Stok FG replies, with no code change in `inventory`: the location breakdown gains the row "Dalam Perjalanan", and its GOOD stock counts in `available_qty` | no (same shape) | [plan](../../../plans/2026-11-21-warehouse-transfer.md) |

## S7c1: item transfer delta (implemented)

Every endpoint and error in this section has the status `implemented (docs/plans/2026-12-04-item-stock-s7c1.md)`.
This section lists names only. The Zod types are in `@erp/shared` after the contract lock.
The rules here apply to `ITEM` documents. `LEGACY` documents keep the rows above (A30).

### Endpoints for ITEM documents

| Method | Path | Request | Response | Permission | Errors | Status |
|---|---|---|---|---|---|---|
| POST | `/` | `entity_type` (required, `FG` or `RM`, no default), `source_warehouse_slug`, `destination_warehouse_slug`, `notes`, `items: [{ item_id, qty }]` with optional `stock_condition` (literal `GOOD`), `idempotency_key`. Each item is active and of type `entity_type`. The legacy `item_slug` line is no longer accepted (AC99) | 201, the new draft (read additions below) | `warehouse:transfer:write` | 400 `VALIDATION_ERROR`, 400 `STOCK_INSUFFICIENT`; see Error cases below | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |
| PUT | `/:slug` | The create request, with `expected_version`. The resulting lines replace the old lines | 200 | `warehouse:transfer:write` | 400 `STOCK_INSUFFICIENT` (all lines and reservations unchanged), 409 `STALE_VERSION`, 409 `STOCK_TRANSFER_STATE_INVALID`, 409 `STOCK_TRANSFER_DOMAIN_INVALID` for a `LEGACY` document (the edit is closed; cancel and create an ITEM transfer) | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |
| POST | `/:slug/submit` | No change | 200 | `warehouse:transfer:write` | 409 `STOCK_TRANSFER_NOTHING_RESERVED` (every line has `reserved_qty = 0`). `next_steps` then omit SUBMIT | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |
| POST | `/:slug/prepare`, `/:slug/request-send` | The prepared quantities. Each `prepared_qty` is at most the line `reserved_qty` | 200 | existing permission of the row | 422 `STOCK_TRANSFER_PREPARED_ABOVE_RESERVED` with `details[].path = ["items", i, "prepared_qty"]` | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |
| POST | `/:slug/send` | No change | 200 | `warehouse:transfer:send` | Existing rows. A replay posts nothing twice (AC105, AC12) | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |
| POST | `/:slug/cancel` | The reason, as today | 200 | `warehouse:transfer:write` | Existing rows. A second cancel answers 409 `STOCK_TRANSFER_STATE_INVALID` and releases nothing (AC106, AB28) | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |
| POST | `/:slug/reservation-reductions` (new) | `lines: [{ line_id, reserved_qty }]` (1 to n), `reason` (1–500, required), `expected_version`, `idempotency_key`. Each target: `prepared_qty` ≤ target < current `reserved_qty` | 200, the transfer detail | `warehouse:transfer:write` and source scope | 403 `STOCK_TRANSFER_SCOPE_FORBIDDEN`, 409 `STOCK_TRANSFER_DOMAIN_INVALID`, 409 `STOCK_TRANSFER_STATE_INVALID`, 422 `STOCK_TRANSFER_RESERVATION_BELOW_PREPARED`, 422 `VALIDATION_ERROR`, 409 `STALE_VERSION`, 409 `IDEMPOTENCY_CONFLICT` | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |
| GET | `/item-options` | ITEM only. Query: `entity_type` (required), `source_warehouse_slug`, `search`, `take` (1 to 100, default 25). Rows: `item_id`, `sku`, `name`, `good_qty`, `good_reserved_qty`, `good_available_qty`. Only rows with `good_available_qty > 0` | 200, the rows | as the existing row | as the existing row | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |

Notes for the reservation reduction:

- `requested_qty` and `prepared_qty` do not change.
- The request writes the event `RESERVATION_REDUCED` with `reason`, the actor snapshot, and `details`.
- The request writes an activity log row.
- The action works in statuses before Send only (AC108, AC109, AB28).

Every transfer write route above takes a body of at most 64 KiB. A larger body answers 413 `PAYLOAD_TOO_LARGE`, before the body is parsed.

Receipt, return, and loss rows keep their permissions and errors. Their item postings carry `stock_transfer_id` (see flow).

### Read additions for ITEM documents

Status of every row: implemented (docs/plans/2026-12-04-item-stock-s7c1.md).

| Read | Addition |
|---|---|
| List row | `stock_domain`. The web shows the badge "Stok lama" for `LEGACY` (AC100) |
| Detail | `stock_domain`. An `ITEM` line has `item: { id, sku, name, type }` and `reserved_qty`. A `LEGACY` line keeps its current item shape and `reserved_qty = 0` |
| Events | `details`. Only a reservation reduction writes it. Other events leave it null |
| Print (Packing List, Surat Jalan) | SKU and name for `ITEM` lines |
| `my_tasks` and next steps | Unchanged, except SUBMIT is not offered for an `ITEM` draft whose lines all have `reserved_qty = 0` |

### Error cases for ITEM documents

Status of every row: implemented (docs/plans/2026-12-04-item-stock-s7c1.md).

| Status | `code` | When |
|---|---|---|
| 422 | `VALIDATION_ERROR` | `stock_condition` is not `GOOD` (schema literal; `validator.ts:10`). Message "Saat ini transfer hanya untuk kondisi Good" |
| 400 | `STOCK_INSUFFICIENT` (exists) | Create or edit: available stock (Tersedia) is below a line quantity. `details[].path` names the line (`["items", i, "qty"]`). Nothing is written (AC101–AC103). Same status as at Send (BR11, H06) |
| 409 | `STOCK_TRANSFER_NOTHING_RESERVED` | Submit: every line has `reserved_qty = 0` (AC109) |
| 422 | `STOCK_TRANSFER_PREPARED_ABOVE_RESERVED` | Prepare or request-send: a `prepared_qty` is above the line `reserved_qty`. `details[].path = ["items", i, "prepared_qty"]` (AC105, AB27) |
| 409 | `STOCK_TRANSFER_DOMAIN_INVALID` | Reservation reduction or edit (PUT) of a `LEGACY` document |
| 403 | `STOCK_TRANSFER_SCOPE_FORBIDDEN` (exists) | Reservation reduction: the source is outside the actor's scope |
| 422 | `STOCK_TRANSFER_RESERVATION_BELOW_PREPARED` | Reservation reduction: a target is below `prepared_qty`. No change is made |
| 422 | `VALIDATION_ERROR` (exists) | Reservation reduction: a target is not lower than the current `reserved_qty` |
| 409 | `STOCK_TRANSFER_STATE_INVALID` (exists) | An action that the status does not allow, such as a second cancel or a reduction after Send |
| 413 | `PAYLOAD_TOO_LARGE` (exists) | Any transfer write route: a body above 64 KiB. Refused before the body is parsed (`transfer.route.ts:44-48`) |

### Contract changes (implemented)

| Change | Breaking (H06) | Status |
|---|---|---|
| Create and edit request: `entity_type` required. `ITEM` lines use `item_id` and `qty`. Optional literal `GOOD`. The `item_slug` line is not accepted (AC99) | Yes, by design (BR49). Ships with the web change in the same PR | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |
| New `POST /:slug/reservation-reductions` and its request schema `RequestStockTransferReservationReductionSchema` in `packages/shared/src/warehouse/transfer/transfer.schema.ts` | no (additive) | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |
| Response additions: `stock_domain`, the `ITEM` line `item` and `reserved_qty`, and the event `details` | no (additive) | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |
| Item options query and response, ITEM branch | no (additive) | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |
| New error codes `STOCK_TRANSFER_NOTHING_RESERVED`, `STOCK_TRANSFER_PREPARED_ABOVE_RESERVED`, `STOCK_TRANSFER_RESERVATION_BELOW_PREPARED`, `STOCK_TRANSFER_DOMAIN_INVALID`. Added to the shared error list if one exists | no | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |

## S7c2: freeze and shortage hold on item transfers (implemented)

Plan: [2026-12-04-item-stock-s7c2](../../../plans/2026-12-04-item-stock-s7c2.md) (approved 2026-12-04, start bundle, mode 1; implemented on `feature/item-stock-s7c2`, tracks merged at `b11b5be3f`).

Every row in this section has the status `implemented`. The rules apply to `ITEM` and `LEGACY` documents. A row that says `ITEM` applies to `ITEM` documents only. The names follow `@erp/shared`. The Zod types follow the contract lock. The step order and the side of each step are in [flow.md](flow.md#s7c2-freeze-and-shortage-hold-on-item-transfers-implemented).

Terms in this section:

- Frozen Warehouse: a Warehouse with an active stock opname. Active means status `COUNTING`, `COUNTED`, or `WAITING_APPROVAL`.
- Frozen side: the source or the destination of a transfer, when that Warehouse is frozen.
- Short key: a balance key (item, source Warehouse, `GOOD`) whose `reserved_qty` is above `qty`.
- Held transfer: an unsent `ITEM` transfer with a reserved line on a short key. Its `held` field is `true`.

### Endpoints (S7c2 changes)

| Method | Path | S7c2 change | Permission | Success | Status |
|---|---|---|---|---|---|
| GET | `/` | Each row adds `held`. `status_group=my_tasks` leaves out held transfers and blocked steps | `warehouse:transfer:read` | 200 | implemented |
| GET | `/:slug` | Adds `held`, `frozen_sides`, and `shortage_qty` on each line. A blocked step stays in `next_steps` with `can_act` false | any transfer key | 200 | implemented |
| POST | `/` | Refused with 409 `STOCK_WAREHOUSE_FROZEN` when the source is frozen | `warehouse:transfer:write` | 201 | implemented |
| PUT | `/:slug` | Refused with 409 `STOCK_WAREHOUSE_FROZEN` when the source is frozen, also for a line that only goes down. A held draft refuses a raise on a short key with 409 `STOCK_TRANSFER_HELD` | `warehouse:transfer:write` | 200 | implemented |
| POST | `/:slug/submit` | Refused with 409 `STOCK_WAREHOUSE_FROZEN` (source) or 409 `STOCK_TRANSFER_HELD` | `warehouse:transfer:write` | 200 | implemented |
| POST | `/:slug/request-send` | Refused with 409 `STOCK_WAREHOUSE_FROZEN` (source) or 409 `STOCK_TRANSFER_HELD` | `warehouse:transfer:prepare` | 200 | implemented |
| POST | `/:slug/prepare` | Refused with 409 `STOCK_WAREHOUSE_FROZEN` (source) or 409 `STOCK_TRANSFER_HELD` | `warehouse:transfer:prepare` | 200 | implemented |
| POST | `/:slug/approve` (approve send) | Refused with 409 `STOCK_WAREHOUSE_FROZEN` (source) or 409 `STOCK_TRANSFER_HELD` | `warehouse:transfer:approve-send` | 200 | implemented |
| POST | `/:slug/send` | Refused with 409 `STOCK_WAREHOUSE_FROZEN` (source) or 409 `STOCK_TRANSFER_HELD` | `warehouse:transfer:send` | 200 | implemented |
| POST | `/:slug/cancel` (cancel) | No change. Passes a frozen side and a hold | `warehouse:transfer:write` | 200 | implemented (no change) |
| POST | `/:slug/reservation-reductions` (reduce) | No change. Passes a frozen side and a hold | `warehouse:transfer:write` | 200 | implemented (no change) |
| POST | `/:slug/receipts` (receive) | Refused with 409 `STOCK_WAREHOUSE_FROZEN` when the destination is frozen | `warehouse:transfer:receive` | 201 | implemented |
| POST | `/:slug/receipts/:receipt/approve` (approve receipt) | Refused with 409 `STOCK_WAREHOUSE_FROZEN` when the destination is frozen | `warehouse:transfer:approve-receive` | 200 | implemented |
| POST | `/:slug/resolutions` (record return or loss) | No change. No posting, so no freeze check (ARC decision 3) | `warehouse:transfer:receive` | 201 | implemented (no change) |
| POST | `/:slug/resolutions/:id/confirm` (return) | Refused with 409 `STOCK_WAREHOUSE_FROZEN` when the source is frozen | `warehouse:transfer:send` | 200 | implemented |
| POST | `/:slug/resolutions/:id/approve` (loss) | No Warehouse check. The posting leaves transit only | `warehouse:transfer:approve-loss` | 200 | implemented (no change) |

The reject routes (reject send, reject receipt, reject loss) and the cancel of a waiting outcome keep their S7c1 contract. They post no stock, so they pass a frozen side and a hold (ARC decision 3).

The list and detail routes keep their paths, their paging, and their permission keys (BR63). S7c2 adds no route and no permission key.

### Read additions

| Read | Field | Type | Meaning |
|---|---|---|---|
| List row and detail header | `held` | boolean | `true` when the transfer is held (flow.md → Hold derivation). `false` for every `LEGACY` document |
| Detail header | `frozen_sides` | array | One entry for each side that is a frozen Warehouse. Empty when no side is frozen. Both sides can appear |
| `frozen_sides[]` entry | `side` | `SOURCE` or `DESTINATION` | The side of the transfer that is frozen |
| `frozen_sides[]` entry | `warehouse_name`, `opname_slug`, `document_number` | text | The frozen Warehouse name, and the slug and number of its active opname. The UI links to the opname by `opname_slug` |
| Detail line (`ITEM` only) | `shortage_qty` | quantity | `reserved_qty` minus `qty` of the line's short key, when above 0. Otherwise 0. A `LEGACY` line has 0 |
| Detail `next_steps` | `reason` | enum | `WAREHOUSE_FROZEN` or `BOOKING_SHORTAGE` on a blocked step (see Contract changes) |

Rules for the read fields:

- The list computes `held` for the whole page in one query: a join of the page lines to their source balance keys, never a query per row (D09). The detail reads `frozen_sides` and every line `shortage_qty` in one query each.
- `shortage_qty` is the total of the key. It is not split across transfers. Every held transfer on that key shows the same value.
- A user sees `held`, `frozen_sides`, and `shortage_qty` only on a transfer the user can open. The access scope does not change (BR31). No list access is added.
- `shortage_qty` can include reservations of transfers that the user cannot open (ARC decision 2).

### Error cases (S7c2)

| Status | `code` | When |
|---|---|---|
| 409 | `STOCK_WAREHOUSE_FROZEN` (new for transfers) | A step of the side table in flow.md touches a frozen side. The message uses the text of the stock ledger guard (`apps/api/src/lib/stock-ledger.ts:203`) with the Warehouse name and the opname number. No `details`. Nothing is written |
| 409 | `STOCK_TRANSFER_HELD` (new) | Submit, request send, prepare, approve send, or send of a held transfer. Or a raise on a short key of a held draft. `details` has one entry for each short key of the transfer, with `sku` and `shortage_qty`. Nothing is written |
| 400 | `STOCK_INSUFFICIENT` (exists) | Create or edit: a new reservation is above available stock. Unchanged from S7c1 |
| 409 | `STOCK_TRANSFER_STATE_INVALID` (exists) | Unchanged |

A refused step changes no line, no reservation, and no stock. The check order is in flow.md → Check order for progressions.

### Contract changes (S7c2, `@erp/shared` names)

| Change | Breaking (H06) | Status |
|---|---|---|
| `WAREHOUSE_NEXT_STEP_REASONS` in `packages/shared/src/warehouse/next-step.schema.ts` gains `WAREHOUSE_FROZEN` and `BOOKING_SHORTAGE`. The check order is `NO_PERMISSION`, `OUT_OF_SCOPE`, `WAREHOUSE_FROZEN`, `BOOKING_SHORTAGE`, `ACTOR_RULE`, `NOT_YET`. The enum is shared with the opname steps | no (additive enum values) | implemented |
| `ResponseStockTransferSchema` in `packages/shared/src/warehouse/transfer/transfer.schema.ts` gains `held` (boolean) and `frozen_sides` (array). The list row uses the same schema | no (additive) | implemented |
| New schema `ResponseStockTransferFrozenSideSchema` with `side`, `warehouse_name`, `opname_slug`, `document_number`. New enum `StockTransferFrozenSideEnumSchema` with `SOURCE` and `DESTINATION` | no (additive) | implemented |
| `ResponseStockTransferItemSchema` gains `shortage_qty`, typed like `reserved_qty` | no (additive) | implemented |
| New error code `STOCK_TRANSFER_HELD`. `STOCK_WAREHOUSE_FROZEN` joins the transfer error list | no | implemented |
| The new fields are optional in the lock, as the S7c1 fields are, until the web change ships | no | implemented |

### ARC decisions on the draft open points (2026-12-04, ARC)

1. Edit and reduced reservation. An unchanged line (same item, same `requested_qty`) keeps its current `reserved_qty`; a changed line targets the new request (ADR 0025 line 105, L415). The S7c1 code restores the request (`transfer.service.ts:309-311`, `internal/transfer-item.shared.ts:105-115`). S7c2 fixes it test-first as a `be` task.
2. `shortage_qty` is the total of the key, readable on every transfer that holds a reservation on it. ADR 0025 D5 chose the aggregate shortage. It names no other document, so AC118 holds: a user cannot see T1 itself.
3. Reject send, reject receipt, reject loss, recording a return or loss, and the cancel of a waiting outcome post no stock. They pass a frozen side and a hold.
4. Approve receipt checks the destination, because the approval posts destination stock (BR57: Receive waits).
5. The frozen and hold reasons come before `ACTOR_RULE` in the reason order.
6. The `my_tasks` filter uses a database subquery for the hold and the freeze, never an id list with a cap.
7. An edit that raises the reservation on a held key answers 409 `STOCK_TRANSFER_HELD` before the ledger runs.
8. The wire values of the frozen side are `SOURCE` and `DESTINATION`; the service maps the internal lowercase `TransferSide`.
9. Held steps are hidden like frozen steps (`ui.md` S7c2 delta, design Q3).


## S7e delta: REJECT and RETURN lines (implemented, [plan](../../../plans/2026-12-05-item-stock-s7e.md))

Item lines carry `stock_condition` GOOD, REJECT, or RETURN; REJECT and RETURN on FG items only (400 `STOCK_CONDITION_INVALID`), HOLD refused. `GET /item-options` takes an optional `stock_condition` (missing = GOOD) and answers `qty`, `reserved_qty`, `available_qty` of that condition. `GET /warehouse-options?purpose=destination` adds `route` (`SUPPLY`, `REVERSE`): a `REVERSE` destination takes REJECT and RETURN lines only. The owner of the rules is item stock: README BR50, BR56, BR71, BR72; `api.md` → S7e delta.
