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

| Step | Rule | Status |
|---|---|---|
| The route checks `warehouse:read` and `warehouse:update` | README BR3, access-scope BR6 | implemented (guard), planned (fields) |
| One query resolves every slug of the request; a missing slug answers 400 | BR2 | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| Lock the edited Warehouse, every Warehouse of the request, and every Warehouse of the current rows of that side, `FOR UPDATE` in sorted id order (D14). This lock replaces the single row lock of the update | BR2, AB3, AB5 | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| Check BR2 on the locked rows: differ, not trashed, `STANDARD`, not `IN_TRANSIT`, a shared type | BR2 | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| Replace the rows of the side in the same transaction (`deleteMany`, then `createMany`; D03) | BR3 | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| The update handler writes the activity log, as today | S02 | implemented |

A save that sends both fields replaces both sides in the same transaction, under the same locks.

## Guards of other Warehouse writes

| Write | Guard | Lock | Status |
|---|---|---|---|
| Soft delete | 409 `WAREHOUSE_HAS_SUPPLY` while a row names the Warehouse on either side (BR5) | after the existing `FOR UPDATE` of the row | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| Stock role change away from `STANDARD` | 409 `WAREHOUSE_HAS_SUPPLY` (BR6) | same | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| Trash clean | 409 while a row names a trashed Warehouse; the foreign key `RESTRICT` is the backstop (BR5) | the existing sorted `FOR UPDATE` of the trashed rows | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| Restore | no relation comes back | – | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |

## Cross-module readers

| Reader | Read | Lock | Status |
|---|---|---|---|
| Transfer create, edit, submit (transfer BR34) | Does a row (destination, source) exist? One query in the write transaction | after `FOR SHARE` on the source and the destination, so a relation save (`FOR UPDATE` on both) waits or runs first | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |
| Transfer Warehouse options, `purpose=destination` (transfer BR35) | The receiving Warehouses of one source, `STANDARD`, not trashed, at most 500 | none, read only | planned (docs/plans/2026-11-22-warehouse-transfer-scope-supply.md) |

The transfer reads `warehouse_supplies` with its own query; it imports no service of the master
(A02). DRP, the Forecast, and the outlet replenishment do not read the table (README → Scope).
