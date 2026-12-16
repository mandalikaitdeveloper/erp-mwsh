# Warehouse supply — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and
`apps/api/prisma/migrations/`. Every item below is implemented
(plan `docs/plans/2026-11-22-warehouse-transfer-scope-supply.md`), except the section
[Main mark (S4-2)](#main-mark-s4-2), which is implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)).

## Model

```mermaid
erDiagram
    WAREHOUSE ||--o{ WAREHOUSE_SUPPLY : "is supplied (warehouse_id)"
    WAREHOUSE ||--o{ WAREHOUSE_SUPPLY : "supplies (supplier_warehouse_id)"
    WAREHOUSE ||--o{ OUTLET_WAREHOUSE : "supplies outlets (exists)"
    WAREHOUSE_SUPPLY {
        string warehouse_id PK
        string supplier_warehouse_id PK
        datetime created_at
    }
```

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `WarehouseSupply` (`warehouse_supplies`) | One row per pair: `warehouse_id` (the receiving Warehouse, B) is supplied from `supplier_warehouse_id` (A) | Primary key `(warehouse_id, supplier_warehouse_id)`; CHECK `warehouse_id <> supplier_warehouse_id`; both foreign keys to `warehouses(id)` `ON DELETE RESTRICT` | `(supplier_warehouse_id)` for "Gudang yang Dipasok" and the destination options | implemented |

Changed models:

| Model | Change | Reason | Status |
|---|---|---|---|
| `Warehouse` | Two back relations: the rows where it is supplied, and the rows where it supplies | Detail Gudang reads both sides | implemented |

`OutletWarehouse` does not change (README BR7).

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `WarehouseSupply` | `(warehouse_id, supplier_warehouse_id)` | The row holds the pair and its creation time only; the names come from `warehouses` | BCNF |

## Reference check

| Reference element | Decision | Reason |
|---|---|---|
| `OutletWarehouse` composite primary key (`schema.prisma:874-886`) | kept | Same shape: one row per pair, the receiving side first |
| `OutletWarehouse.priority` | not taken | No order is needed (README A3) |
| `OutletWarehouse` `ON DELETE CASCADE` on the Outlet side | not taken | Both sides are Warehouses with a trash; a relation must be removed before the trash (BR5), so `RESTRICT` on both sides |
| Odoo "Resupply From" on the receiving warehouse | kept | The row is keyed by the receiving Warehouse |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `WarehouseSupply` | hard delete, by a save that replaces one side | the activity log of the Warehouse update keeps the request | A link, not a document; same as `outlet_warehouses` |
| `Warehouse` with a relation | soft delete refused (409 `WAREHOUSE_HAS_SUPPLY`) | – | BR5 |
| `Warehouse` restore | brings back no relation | – | The relations were removed before the trash |
| `Warehouse` trash clean | refused while a row names the Warehouse (409); the foreign key is the backstop | – | BR5; same as the Outlet check of `clean` |

## Data rules

- A row never names the same Warehouse twice (CHECK) and never names the system Warehouse, a
  `QC_INCOMING` Warehouse, or a trashed Warehouse (service, BR2). The CHECK cannot read another
  row, so the role and trash rules stay in the service.
- Because a Warehouse with a relation cannot go to the trash or leave `STANDARD`, every row links
  two live `STANDARD` Warehouses (BR5, BR6).
- The two Warehouses of a row share a type when the row is saved (BR2, A1), and a later type change
  cannot remove the last shared type (BR8). A transfer of a type that only one side holds still
  fails BR3 of the transfer.
- `resetDatabase()` deletes `warehouse_supplies` before `warehouses` (`apps/api/src/test/setup.ts`,
  L144).

## Main mark (S4-2)

Status: implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)), phase P1, migration M1 `warehouse_main_mark_qc_guard`
([po-qc-items data.md](../../purchase/po-qc-items/data.md)). README BR9–BR13.

Decision: one nullable column `warehouses.main_kind WarehouseType`, not two flags.

| Option | Holds "one mark per Warehouse" (BR9) | Holds "one holder per mark" | Move |
|---|---|---|---|
| **`main_kind WarehouseType?` + partial unique (chosen)** | Yes, by the shape: one column has one value | Partial unique on `main_kind` | Clear the old holder, set the new one |
| `is_main_rm`, `is_main_fg` booleans | Needs a CHECK `NOT (is_main_rm AND is_main_fg)` | Two partial uniques | Same, on two columns |

Reason: the user said a Warehouse is main for one type only ("not both"). One column makes the second mark impossible
without an extra CHECK, and the type list `WarehouseType` already names the two marks.

| Model (table) | Change | Constraint | Status |
|---|---|---|---|
| `Warehouse` (`warehouses`) | `main_kind WarehouseType NULL` (no default; M1 writes no value, BR11) | Partial unique `warehouses_one_main_per_kind_key` on `(main_kind) WHERE main_kind IS NOT NULL` (Prisma `@@unique([main_kind], where: raw(...))`, as `warehouses_one_in_transit_key`, `schema.prisma:932`). CHECK `warehouses_main_kind_check`: `main_kind IS NULL OR (stock_role = 'STANDARD' AND deleted_at IS NULL AND main_kind = ANY("type"))` | implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)) |

The CHECK is the backstop of BR9 and BR13: a soft delete, a role change, or a type removal of a holder fails with
SQLSTATE 23514 when the service check is missed. The service answers first with 409 `WAREHOUSE_MAIN_LOCKED`
([api.md](api.md#main-mark-s4-2)).

Data rules (S4-2):

- At most one Warehouse holds each mark, and a Warehouse holds at most one mark (partial unique, column shape).
- A holder is live, `STANDARD`, and has the type of its mark (CHECK).
- A holder is never the receiving side of a `warehouse_supplies` row (BR12). A CHECK cannot read another table, so the
  service checks it under the row locks of both writes ([flow.md](flow.md#main-mark-move-s4-2)).
- After the first set, a mark has a holder at all times: no endpoint clears a mark without a new holder (BR10).
- L137 grep: no seed, script, or fixture writes `main_kind` (new column). Test fixtures that need a main Warehouse set
  it through one helper.
- `resetDatabase()` deletes Warehouses after their references (`apps/api/src/test/setup.ts:195-199`); the new column
  needs no new step.

Delete strategy (D11, S4-2): a holder cannot go to the trash (BR13, 409 `WAREHOUSE_MAIN_LOCKED`). A restore brings
back no mark: M1 allows no mark on a trashed row, so a trashed row has none.
