# Warehouse transfer — API

After the contract lock, the source of truth is `@erp/shared`
(`packages/shared/src/inventory/transfer/`) and the route files in
`apps/api/src/modules/application/inventory/transfer/`. This file lists endpoints, permissions,
and error cases. Error envelope and codes: `apps/api/docs/ERROR_HANDLING.md`.

Base path: `/api/app/inventory/transfer`. Every write carries an `idempotency_key` (S11). Every
write on an existing transfer carries `expected_version` (D12).

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/` | List, page and take (D10) | `inventory:transfer:read` | 200 | 401, 403 | planned |
| GET | `/warehouse-options` | Warehouses with the `STANDARD` role for the pickers and filters | `inventory:transfer:read` | 200 | 401, 403 | planned |
| GET | `/item-options` | Items with their GOOD and REJECT stock at the source Warehouse | `inventory:transfer:write` | 200 | 401, 403 | planned |
| GET | `/settings/approval-policy` | The two switches and their history | `system:settings:manage` or `inventory:transfer:read` | 200 | 401, 403 | planned |
| PUT | `/settings/approval-policy` | Change a switch | `system:settings:manage` | 200 | 401, 403, 409, 422 | planned |
| GET | `/:slug` | Detail: lines, receipts, difference outcomes, history | `inventory:transfer:read` | 200 | 401, 403, 404 | planned |
| GET | `/:slug/print` | Data of one printout (`kind`, optional receipt) | `inventory:transfer:read` | 200 | 401, 403, 404, 409 | planned |
| POST | `/` | Create a draft | `inventory:transfer:write` | 201 | 400, 401, 403, 409, 422 | planned |
| PUT | `/:slug` | Edit a draft | `inventory:transfer:write` | 200 | 400, 401, 403, 404, 409, 422 | planned |
| POST | `/:slug/submit` | Submit a draft | `inventory:transfer:write` | 200 | 401, 403, 404, 409 | planned |
| POST | `/:slug/approve` | Approve a submitted draft | `inventory:transfer:approve-send` | 200 | 401, 403, 404, 409 | planned |
| POST | `/:slug/reject` | Reject a submitted draft with a reason | `inventory:transfer:approve-send` | 200 | 401, 403, 404, 409, 422 | planned |
| POST | `/:slug/cancel` | Cancel before send, with a reason | `inventory:transfer:write` | 200 | 401, 403, 404, 409, 422 | planned |
| POST | `/:slug/prepare` | Save the prepared quantities | `inventory:transfer:prepare` | 200 | 400, 401, 403, 404, 409, 422 | planned |
| POST | `/:slug/send` | Post the send | `inventory:transfer:send` | 200 | 400, 401, 403, 404, 409 | planned |
| POST | `/:slug/receipts` | Save a receipt check | `inventory:transfer:receive` | 201 | 400, 401, 403, 404, 409, 422 | planned |
| POST | `/:slug/receipts/:receipt/approve` | Approve a receipt check | `inventory:transfer:approve-receive` | 200 | 401, 403, 404, 409 | planned |
| POST | `/:slug/receipts/:receipt/reject` | Reject a receipt check with a reason | `inventory:transfer:approve-receive` | 200 | 401, 403, 404, 409, 422 | planned |
| POST | `/:slug/resolutions` | Record a return or a loss for an open difference | `inventory:transfer:receive` | 201 | 400, 401, 403, 404, 409, 422 | planned |
| POST | `/:slug/resolutions/:id/confirm` | The source Warehouse confirms a return | `inventory:transfer:send` | 200 | 401, 403, 404, 409 | planned |
| POST | `/:slug/resolutions/:id/approve` | Approve a loss | `inventory:transfer:approve-loss` | 200 | 401, 403, 404, 409 | planned |
| POST | `/:slug/resolutions/:id/reject` | Reject a loss with a reason | `inventory:transfer:approve-loss` | 200 | 401, 403, 404, 409, 422 | planned |
| POST | `/:slug/resolutions/:id/cancel` | Cancel a waiting return or loss | `inventory:transfer:receive` | 200 | 401, 403, 404, 409 | planned |

The static paths (`/warehouse-options`, `/item-options`, `/settings/…`) are registered before
`/:slug`.

## List query

| Param | Values | Default |
|---|---|---|
| `page`, `take` | page ≥ 1; take 1–100 | 1, 20 |
| `status` | a status group of `ui.md` → List | all |
| `search` | document number | empty |
| `entity_type` | `RM`, `FG` | all |
| `source_warehouse`, `destination_warehouse` | Warehouse slug | all |
| `sortBy` | `created_at`, `document_number` (D05) | `created_at` |
| `sortOrder` | `asc`, `desc` | `desc` |

The list reply holds the count per status tab for the current filters.

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 400 | `STOCK_TRANSFER_INVALID` | BR1–BR4: mixed entity types, equal Warehouses, wrong Warehouse type or role, HOLD | planned |
| 400 | `STOCK_TRANSFER_QUANTITY_INVALID` | BR9, BR12, BR16, BR17: a quantity above its limit, or nothing to send | planned |
| 400 | `STOCK_INSUFFICIENT` (exists) | BR11: the source stock is below the prepared quantity at send | planned |
| 409 | `STOCK_TRANSFER_STATE_INVALID` | An action that the status does not allow (BR5, BR18, AB8) | planned |
| 409 | `STOCK_TRANSFER_ACTOR_INVALID` | BR6, BR13, BR17: an actor decides the own document | planned |
| 409 | `STOCK_TRANSFER_PENDING_EXISTS` | A receipt check waits for its approval, and a new check or outcome is sent | planned |
| 409 | `STALE_VERSION` (exists) | `expected_version` is not the current version | planned |
| 409 | `IDEMPOTENCY_CONFLICT` (exists) | The same key with another payload | planned |
| 409 | `WAREHOUSE_HAS_OPEN_TRANSFER` | A Warehouse archive while a transfer of it is open (A9) | planned |
| 422 | `VALIDATION_ERROR` (exists) | A field fails the schema; a required reason is empty | planned |

AC9 is 409 `STOCK_TRANSFER_ACTOR_INVALID`: the actor holds the key, so 403 does not apply.

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-21 | New module contract `inventory/transfer` | no | PENDING |
| 2026-11-21 | `WarehouseStockRole` gains `IN_TRANSIT` (see `data.md`). A deployed web client that parses a Warehouse reply with the old enum fails on the system Warehouse; the Warehouse list hides that row for this reason | additive enum value | PENDING |
| 2026-11-21 | `StockDocumentSequenceType` gains `TRF` | no | PENDING |
