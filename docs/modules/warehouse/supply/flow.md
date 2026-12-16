# Warehouse supply — Flows

Every item below is implemented (plan `docs/plans/2026-11-22-warehouse-transfer-scope-supply.md`), except
[Main mark move (S4-2)](#main-mark-move-s4-2), which is implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)). The relation has no status and no job.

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
| 5 | For each relation field that is not empty: the edited Warehouse is not trashed, `nextRole` is `STANDARD`; each partner differs from it, is not trashed, and is `STANDARD` (never `IN_TRANSIT`). Else 400 `WAREHOUSE_SUPPLY_INVALID`. No type rule applies (decision l, 2026-12-04) | BR2 | implemented (docs/plans/2026-12-04-item-stock-s7c1.md, T29 `85c5f0b87`) |
| 6 | The existing role and type rules of the update (QC type rule, stock history lock, open transfers) | existing | implemented |
| 7 | The relations that remain after the request are the rows of a side not in the request plus the new rows of a side in the request. When `nextRole` is not `STANDARD` and one relation remains: 409 `WAREHOUSE_HAS_SUPPLY` (BR6). Step 5 already checked the new rows. A removed type no longer refuses (BR8 retired, decision l) | BR6 | implemented; BR8 retired (decision l, 2026-12-04) |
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
| Type change that removes a type | Retired (decision l, 2026-12-04): no refusal. The partners still lock with the edited row (step 3), so parallel narrowing saves run in id order | step 3 above | retired (decision l, 2026-12-04) |
| Restore | no relation comes back | – | implemented |

## Cross-module readers

| Reader | Read | Lock | Status |
|---|---|---|---|
| Transfer create, edit, submit (transfer BR34) | Does a row (destination, source) exist? One query in the write transaction | after `FOR SHARE` on the source and the destination, so a relation save (`FOR UPDATE` on both) waits or runs first | implemented |
| Transfer Warehouse options, `purpose=destination` (transfer BR35) | The receiving Warehouses of one source, `STANDARD`, not trashed, at most 500 | none, read only | implemented |

The transfer reads `warehouse_supplies` with its own query; it imports no service of the master
(A02). DRP, the Forecast, and the outlet replenishment do not read the table (README → Scope).

## Main mark move (S4-2)

Status: implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)), phase P1. README BR9–BR13. `POST /api/app/warehouse/:slug/main` ([api.md](api.md#main-mark-s4-2)).
Precedent: the default move of the sampling standard under `FOR UPDATE` (`sampling-standard.service.ts:195-199`) and the
lock set check of the relation save above.

```mermaid
sequenceDiagram
    actor M as Master data owner
    participant A as warehouse service
    participant D as Postgres
    M->>A: POST /warehouse/b/main, main_kind RAW_MATERIAL
    A->>D: find B in scope, read the holder A of RAW_MATERIAL
    A->>D: lock A and B FOR UPDATE, sorted id
    A->>A: holder still A, else roll back and retry (3 times, then 409 CONFLICT)
    A->>A: BR9 checks on B, BR12 no Dipasok dari rows of B
    A->>D: UPDATE A SET main_kind NULL, then UPDATE B SET main_kind RAW_MATERIAL
    A-->>M: 200, activity log of A and B
```

| # | Step | Rule |
|---|---|---|
| 1 | The route checks `warehouse:read` and `warehouse:update` (all scope), `forbidActAs`, and the body | BR10, access-scope BR6 |
| 2 | Find the target in scope (not the system row); read the current holder of the type (unlocked) | – |
| 3 | Lock the target and the holder `FOR UPDATE` in one sorted statement; read both again. When the holder is no longer the one read in step 2, roll back and run again; after 3 attempts answer 409 `CONFLICT` | D14, AB7 |
| 4 | Target already holds this mark: return 200 with no write. Target is trashed, not `STANDARD`, lacks the type, or holds the other mark: 422 `WAREHOUSE_MAIN_INVALID` | BR9 |
| 5 | The target has a `warehouse_supplies` row as the receiver: 409 `WAREHOUSE_HAS_SUPPLY` with the supplier names | BR12 |
| 6 | Clear the mark of the old holder, then set it on the target (this order keeps the partial unique true after each statement) | BR10 |
| 7 | The handler writes the activity log of both Warehouses | BR10, S02 |

Two parallel moves (AC18): both read holder A; the first locks A and B and commits; the second waits on A, sees in step
3 that A is no longer the holder, runs again with holder B, and commits. The partial unique
`warehouses_one_main_per_kind_key` is the last guard; the service maps its P2002 to 409 `CONFLICT`.

Guards of other writes (S4-2):

| Write | Guard | Lock | Status |
|---|---|---|---|
| Relation save (`supplies_to_warehouse_slugs`, `supplied_from_warehouse_slugs`) | A holder as the receiver, from either side, answers 400 `WAREHOUSE_SUPPLY_INVALID` (BR12): a partner in `supplies_to_warehouse_slugs` that holds a mark, or a non-empty `supplied_from_warehouse_slugs` on a holder. Read `main_kind` of the locked partners in step 5 of the relation save | step 3 of the relation save (sorted `FOR UPDATE` of the edited row and every partner): the same row lock as the move, so the two serialize | implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)) |
| Soft delete, `stock_role` change, type removal of a holder | 409 `WAREHOUSE_MAIN_LOCKED` (BR13); CHECK `warehouses_main_kind_check` as backstop | the existing `FOR UPDATE` of the row | implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)) |
| Create, or `stock_role` change to `QC_INCOMING` | 409 `WAREHOUSE_QC_INCOMING_EXISTS` while another QC_INCOMING row exists (po-qc-items BR35); the partial unique `warehouses_one_qc_incoming_key` maps its P2002 to the same code | the existing row lock; the index decides a parallel create | implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)) |

Cross-module readers (S4-2):

| Reader | Read | Lock | Status |
|---|---|---|---|
| Destination options of Purchase and QC | Live rows with `main_kind` set, at most two | none, read only | implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)) |
| Shipment save, `Penyerahan` submit (po-qc-items BR34) | The holder of one type: `SELECT … WHERE main_kind = $1 AND deleted_at IS NULL FOR SHARE`; an empty result is read once more. Reason: a move that committed during the wait drops the old row, and the first snapshot does not hold the new row. Still empty: 409 `WAREHOUSE_MAIN_NOT_SET` | `FOR SHARE`, so a move (`FOR UPDATE`) waits for the save, or the save waits for the move and then reads the new holder | implemented ([S4-2b](../../../plans/2026-12-15-item-s4-2b-qc-warehouse.md)) |
| `Terima Fisik` destination change (po-qc-items BR13) | The holders that the changed rows name, `FOR SHARE`. A slug that is not the holder of an allowed type answers 422 `QC_DESTINATION_NOT_ALLOWED`. `Terima Fisik` never answers 409 `WAREHOUSE_MAIN_NOT_SET`: it needs the live QC Warehouse only (BR35) | `FOR SHARE`, as above | implemented ([S4-2b](../../../plans/2026-12-15-item-s4-2b-qc-warehouse.md)) |
| Transfer route check | No change: a holder has no "Dipasok dari" row (BR12) | as today | implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md), no change) |

The reader helper lives in `apps/api/src/lib/warehouse-destination.ts` (A08: it imports no module). DRP, the Forecast,
and the outlet replenishment do not read the mark.
