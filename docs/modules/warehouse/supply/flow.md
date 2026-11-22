# Warehouse supply — Flows

Every item below is implemented (plan `docs/plans/2026-11-22-warehouse-transfer-scope-supply.md`). The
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
| 1 | The route checks `warehouse:read` and `warehouse:update`; the body passes `UpdateWarehouseSchema` | BR3, access-scope BR6 | implemented |
| 2 | Find the edited Warehouse in scope, not the system row. One query resolves every slug of the request; a missing slug answers 400 `WAREHOUSE_SUPPLY_INVALID` | BR2 | implemented |
| 3 | Lock, `FOR UPDATE` in sorted id order, in one step (D14): the edited Warehouse, every Warehouse of the request, every Warehouse of the current rows of each side that the request replaces, and, when the request removes a type, every partner Warehouse of the remaining rows of both sides. This replaces the single row lock of the update. Read `deleted_at`, `stock_role`, and `type` of every locked row | BR2, BR8, AB3, AB5, AB6 | implemented |
| 4 | Compute the next state of the edited Warehouse: `nextRole` = the request `stock_role`, else the locked one; `nextType` = the request `type`, else the locked one | BR2, BR6 | implemented |
| 5 | For each relation field that is not empty: the edited Warehouse is not trashed, `nextRole` is `STANDARD`; each partner differs from it, is not trashed, is `STANDARD` (never `IN_TRANSIT`), and shares a type with `nextType`. Else 400 `WAREHOUSE_SUPPLY_INVALID` | BR2 | implemented |
| 6 | The existing role and type rules of the update (QC type rule, stock history lock, open transfers) | existing | implemented |
| 7 | The relations that remain after the request are the rows of a side not in the request plus the new rows of a side in the request. When `nextRole` is not `STANDARD` and one relation remains: 409 `WAREHOUSE_HAS_SUPPLY` (BR6). When the request removes a type and a remaining partner of a side not in the request shares no type with `nextType`: 409 `WAREHOUSE_HAS_SUPPLY` with the names of those partners (BR8). Step 5 already checked the new rows | BR6, BR8 | implemented |
| 8 | Replace the rows of each side in the request (`deleteMany`, then `createMany`; D03), then write the Warehouse fields | BR3 | implemented |
| 9 | The response holds `supplied_from` and `supplies_to` (at most 500 per side, sorted by name, `warehouse.service.ts:39-48`); the update handler writes the activity log with the relation changes (below) | S02 | implemented |

A request with none of the three (no relation field, no role change, no removed type) keeps today's
order and its single row lock. The code also reads the relations for a type change that removes no
type; the checks then pass at once (`warehouse.service.ts:292-294`, `:363`).

Lock set check: the relation rows are read once before the lock and once after it. When the rows
after the lock need a Warehouse that the lock set does not hold, the transaction rolls back and runs
again, with every partner of both sides in the lock set. After 3 attempts the save answers 409
`CONFLICT` "Relasi gudang sedang berubah, coba lagi" (`warehouse.service.ts:258-259`, `:435`,
`:479-480`). A Warehouse with more than 1000 relation rows cannot be saved this way: 409 `CONFLICT`
(`:264-272`).

Activity log: besides the update line, the handler writes the added and removed partners of each
changed side ("dipasok dari", "memasok"), split in continuation rows when long
(`warehouse.shared.ts:39`, `warehouse.controller.ts:34-36`).

`POST /api/app/warehouse` makes no relation (README ASSUMPTION A7), so a create needs no partner
lock.

A save that sends both fields replaces both sides in the same transaction, under the same locks.

## Guards of other Warehouse writes

| Write | Guard | Lock | Status |
|---|---|---|---|
| Soft delete | 409 `WAREHOUSE_HAS_SUPPLY` while a row names the Warehouse on either side (BR5) | after the existing `FOR UPDATE` of the row | implemented |
| Stock role change away from `STANDARD` | 409 `WAREHOUSE_HAS_SUPPLY` (BR6), against the relations that remain after the request (step 7 above) | step 3 above | implemented |
| Trash clean | 409 while a row names a trashed Warehouse; the foreign key `RESTRICT` is the backstop (BR5) | the existing sorted `FOR UPDATE` of the trashed rows | implemented |
| Type change that removes a type | 409 `WAREHOUSE_HAS_SUPPLY` when a remaining partner then shares no type (BR8, step 7 above); also without a relation field | step 3 above: the partners of the remaining rows are locked with the edited row, so two parallel narrowing updates on A and B never both commit | implemented |
| Restore | no relation comes back | – | implemented |

## Cross-module readers

| Reader | Read | Lock | Status |
|---|---|---|---|
| Transfer create, edit, submit (transfer BR34) | Does a row (destination, source) exist? One query in the write transaction | after `FOR SHARE` on the source and the destination, so a relation save (`FOR UPDATE` on both) waits or runs first | implemented |
| Transfer Warehouse options, `purpose=destination` (transfer BR35) | The receiving Warehouses of one source, `STANDARD`, not trashed, at most 500 | none, read only | implemented |

The transfer reads `warehouse_supplies` with its own query; it imports no service of the master
(A02). DRP, the Forecast, and the outlet replenishment do not read the table (README → Scope).
