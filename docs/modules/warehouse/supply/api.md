# Warehouse supply — API

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/warehouse/`)
and `apps/api/src/modules/application/warehouse/warehouse.route.ts`. Error envelope and codes:
`apps/api/docs/ERROR_HANDLING.md`. Every row is planned
(docs/plans/2026-11-22-warehouse-transfer-scope-supply.md).

The relation adds no route (README SOP H06). It extends the Warehouse master endpoints of
[access-scope/api.md](../access-scope/api.md).

| Method | Path | Change | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| PUT | `/api/app/warehouse/:slug` | Optional `supplied_from_warehouse_slugs` (the Warehouses this one is supplied from) and `supplies_to_warehouse_slugs` (the Warehouses this one supplies). Each field present replaces every relation of its side. Consumers: the dialogs "Dipasok dari" and "Gudang yang Dipasok" of Detail Gudang | `warehouse:update` and `warehouse:read` (unchanged) | 200 | 400, 401, 403, 404, 409, 422 | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| POST | `/api/app/warehouse` | The same two optional fields; absent means no relation. Consumer: the same shared request schema; the create dialog sends neither | `warehouse:create` and `warehouse:read` (unchanged) | 201 | 400, 401, 403, 422 | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| GET | `/api/app/warehouse/:slug` | Optional response fields `supplied_from` and `supplies_to`: per related Warehouse `slug`, `name`, `type`. Consumer: the two sections of Detail Gudang | warehouse read access (unchanged) | 200 | 401, 403, 404 | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| GET | `/api/app/warehouse` | No change; the list response has no relation fields. Consumer: the options of the two dialogs (`stock_role=STANDARD`, `take=500`) | unchanged | 200 | unchanged | implemented |
| DELETE | `/api/app/warehouse/:slug`, `/api/app/warehouse/clean` | New refusal while a relation names the Warehouse | unchanged | 200 | adds 409 | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| GET | `/api/app/warehouse/transfer/warehouse-options?purpose=destination&source_warehouse` | Reads the relation ([transfer/api.md](../transfer/api.md) → Warehouse options) | any transfer key | 200 | 401, 403, 422 | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |

Request rules of each field: an array of 0–50 Warehouse slugs, no duplicate (422 otherwise). An
empty array removes every relation of that side.

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 400 | `WAREHOUSE_SUPPLY_INVALID` | BR2: a slug names the Warehouse itself, a missing or trashed Warehouse, the system Warehouse, a Warehouse whose role is not `STANDARD`, or a Warehouse with no shared type; or the edited Warehouse is not `STANDARD` and a field is not empty. The message names the slugs | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| 409 | `WAREHOUSE_HAS_SUPPLY` | BR5, BR6: a soft delete, a trash clean, or a stock role change away from `STANDARD` while a relation names the Warehouse. The message names the related Warehouses and says to remove the relation first | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| 422 | `VALIDATION_ERROR` (exists) | More than 50 slugs, a duplicate slug, or a blank slug | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| 403 | `FORBIDDEN` (exists) | No `warehouse:update`, or no all-Warehouse access (access-scope BR6) | implemented |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-22 | `RequestWarehouseSchema` gains the optional `supplied_from_warehouse_slugs` and `supplies_to_warehouse_slugs`; `ResponseWarehouseSchema` gains the optional `supplied_from` and `supplies_to` (new schema of one related Warehouse) | no (additive, optional) | [plan](../../../plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| 2026-11-22 | New error codes `WAREHOUSE_SUPPLY_INVALID` (400) and `WAREHOUSE_HAS_SUPPLY` (409) | no | [plan](../../../plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| 2026-11-22 | The integration Warehouse API does not change: its own schemas (`packages/shared/src/integration/warehouse/warehouse.schema.ts`) get no relation field | no | [plan](../../../plans/2026-11-22-warehouse-transfer-scope-supply.md) |
