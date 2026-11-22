# Warehouse supply — Flows

Every item below is planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md). The
relation has no status and no job.

## Relation save (`PUT /api/app/warehouse/:slug` with a relation field)

```mermaid
sequenceDiagram
    actor M as Master data owner
    participant A as warehouse service
    participant D as Postgres
    M->>A: PUT /warehouse/b, supplied_from_warehouse_slugs holds a
    A->>D: find B in scope (not the system row)
    A->>D: resolve the slugs in one query
    A->>D: lock B and every named and current partner FOR UPDATE, sorted id
    A->>A: BR2 checks on the locked rows
    A->>D: delete the rows of this side, insert the new rows
    A-->>M: 200 with supplied_from and supplies_to
```

Order of `update` when the request holds a relation field, changes `stock_role`, or removes a type
(`data.type` lacks a type of the locked `type`). One transaction:

| # | Step | Rule | Status |
|---|---|---|---|
| 1 | The route checks `warehouse:read` and `warehouse:update`; the body passes `UpdateWarehouseSchema` | BR3, access-scope BR6 | implemented (guard), planned (schema) |
| 2 | Find the edited Warehouse in scope, not the system row. One query resolves every slug of the request; a missing slug answers 400 `WAREHOUSE_SUPPLY_INVALID` | BR2 | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| 3 | Lock, `FOR UPDATE` in sorted id order, in one step (D14): the edited Warehouse, every Warehouse of the request, every Warehouse of the current rows of each side that the request replaces, and, when the request removes a type, every partner Warehouse of the remaining rows of both sides. This replaces the single row lock of the update. Read `deleted_at`, `stock_role`, and `type` of every locked row | BR2, BR8, AB3, AB5, AB6 | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| 4 | Compute the next state of the edited Warehouse: `nextRole` = the request `stock_role`, else the locked one; `nextType` = the request `type`, else the locked one | BR2, BR6 | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| 5 | For each relation field that is not empty: the edited Warehouse is not trashed, `nextRole` is `STANDARD`; each partner differs from it, is not trashed, is `STANDARD` (never `IN_TRANSIT`), and shares a type with `nextType`. Else 400 `WAREHOUSE_SUPPLY_INVALID` | BR2 | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| 6 | The existing role and type rules of the update (QC type rule, stock history lock, open transfers) | existing | implemented |
| 7 | The relations that remain after the request are the rows of a side not in the request plus the new rows of a side in the request. When `nextRole` is not `STANDARD` and one relation remains: 409 `WAREHOUSE_HAS_SUPPLY` (BR6). When the request removes a type and a remaining partner of a side not in the request shares no type with `nextType`: 409 `WAREHOUSE_HAS_SUPPLY` with the names of those partners (BR8). Step 5 already checked the new rows | BR6, BR8 | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| 8 | Replace the rows of each side in the request (`deleteMany`, then `createMany`; D03), then write the Warehouse fields | BR3 | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| 9 | The response holds `supplied_from` and `supplies_to`; the update handler writes the activity log, as today | S02 | planned (response), implemented (log) |

A request with none of the three (no relation field, no role change, no removed type) keeps today's
order and its single row lock.

`POST /api/app/warehouse` makes no relation (README ASSUMPTION A7), so a create needs no partner
lock.

A save that sends both fields replaces both sides in the same transaction, under the same locks.

## Guards of other Warehouse writes

| Write | Guard | Lock | Status |
|---|---|---|---|
| Soft delete | 409 `WAREHOUSE_HAS_SUPPLY` while a row names the Warehouse on either side (BR5) | after the existing `FOR UPDATE` of the row | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| Stock role change away from `STANDARD` | 409 `WAREHOUSE_HAS_SUPPLY` (BR6), against the relations that remain after the request (step 7 above) | step 3 above | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| Trash clean | 409 while a row names a trashed Warehouse; the foreign key `RESTRICT` is the backstop (BR5) | the existing sorted `FOR UPDATE` of the trashed rows | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| Type change that removes a type | 409 `WAREHOUSE_HAS_SUPPLY` when a remaining partner then shares no type (BR8, step 7 above); also without a relation field | step 3 above: the partners of the remaining rows are locked with the edited row, so two parallel narrowing updates on A and B never both commit | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| Restore | no relation comes back | – | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |

## Cross-module readers

| Reader | Read | Lock | Status |
|---|---|---|---|
| Transfer create, edit, submit (transfer BR34) | Does a row (destination, source) exist? One query in the write transaction | after `FOR SHARE` on the source and the destination, so a relation save (`FOR UPDATE` on both) waits or runs first | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| Transfer Warehouse options, `purpose=destination` (transfer BR35) | The receiving Warehouses of one source, `STANDARD`, not trashed, at most 500 | none, read only | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |

The transfer reads `warehouse_supplies` with its own query; it imports no service of the master
(A02). DRP, the Forecast, and the outlet replenishment do not read the table (README → Scope).
