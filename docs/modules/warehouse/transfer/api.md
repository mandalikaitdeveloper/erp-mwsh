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
| GET | `/warehouse-options` | Warehouses with the `STANDARD` role for the pickers and filters; the query `purpose` and `source_warehouse` (revision 2026-11-22, planned) | any transfer key | 200 | 401, 403, 422 (`purpose`, planned) | implemented |
| GET | `/item-options` | Items with their GOOD and REJECT stock at the source Warehouse | `warehouse:transfer:write` | 200 | 400, 401, 403, 422 | implemented |
| GET | `/settings/approval-policy` | The two switches, the revision, and the history | `system:settings:manage` | 200 | 401, 403 | implemented |
| PUT | `/settings/approval-policy` | Change a switch, with a reason and `expected_revision`; refuses an act-as session (`forbidActAs`) | `system:settings:manage` | 200 | 401, 403, 409, 422 | implemented |
| GET | `/:slug` | Detail: lines, receipts, difference outcomes, history | any transfer key | 200 | 401, 403, 404 | implemented |
| GET | `/:slug/print` | Data of one printout: `kind`, and `receipt` for a bukti penerimaan | `warehouse:transfer:read` | 200 | 401, 403, 404, 409 | implemented |
| POST | `/` | Create a draft | `warehouse:transfer:write` | 201 | 400, 401, 403, 409, 422 | implemented |
| PUT | `/:slug` | Edit a draft | `warehouse:transfer:write` | 200 | 400, 401, 403, 404, 409, 422 | implemented |
| POST | `/:slug/submit` | Submit a draft; it becomes a packing list | `warehouse:transfer:write` | 200 | 400 (BR3, BR34, planned), 401, 403, 404, 409 | implemented |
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

Status of every row: planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md). The route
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

Status: planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md). The response item keeps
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
(`apps/api/src/modules/application/warehouse/warehouse.service.ts:154-166`); the migration
renames an existing Warehouse with one of them (to `<slug>-<left(md5(id), 8)>` from the revision
2026-11-22, planned; `data.md` → Revision 2026-11-22).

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
| 400 | `STOCK_TRANSFER_ROUTE_INVALID` | BR34: on create, edit, or submit, the destination is not supplied from the source. Message "Gudang tujuan tidak dipasok dari gudang asal" | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| 403 | `STOCK_TRANSFER_SCOPE_FORBIDDEN` | BR29, BR30: the transfer is readable, but the side of the action is outside the actor's scope. Message "Gudang asal transfer ini di luar akses gudang Anda" or "Gudang tujuan transfer ini di luar akses gudang Anda" | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| 404 | `NOT_FOUND` (exists) | BR31: neither side of the transfer is in the actor's scope (same reply as a missing slug) | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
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
