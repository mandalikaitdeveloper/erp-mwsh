# Item stock live balance — Data

Status: implemented on branch `feature/live-stock` (records 2026-12-01; designed by ARC 2026-12-01). Plan: [2026-12-01-item-stock-live](../../../plans/2026-12-01-item-stock-live.md) (approved 2026-12-01). This file is the delta of the parent
[item stock data.md](../item-stock/data.md). A model, rule, or column that this file does not name keeps the parent.

Source of truth after migration: `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/`.

## Model

```mermaid
erDiagram
    ITEM ||--o{ ITEM_STOCK_BALANCE : "holds (Restrict)"
    ITEM ||--o{ ITEM_STOCK_MOVEMENT : "moves (Restrict)"
    WAREHOUSE ||--o{ ITEM_STOCK_BALANCE : "stores (Restrict)"
    WAREHOUSE ||--o{ ITEM_STOCK_MOVEMENT : "stores (Restrict)"
    ITEM_STOCK_BALANCE {
        int id PK
        string item_id FK
        string item_type
        string warehouse_id FK
        string stock_condition
        decimal qty
    }
    ITEM_STOCK_MOVEMENT {
        int id PK
        string item_id FK
        string item_type
        string warehouse_id FK
        string stock_condition
        string movement_type
        decimal qty
        decimal qty_before
        decimal qty_after
        uuid posting_group_id
        datetime created_at
    }
```

## Models

| Prisma model (table) | Change | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `ItemStockBalance` (`item_stock_balances`) | One live balance per item, Warehouse, and condition (README BR1). The column `period_month` is dropped | `@@unique([item_id, warehouse_id, stock_condition])` replaces the key with `period_month`. FKs unchanged (Restrict) | drop `(period_month, item_id)` and `(warehouse_id, period_month)`; add `(warehouse_id)` for the tab and the guards. The unique key serves the reads by item | planned |
| `ItemStockMovement` (`item_stock_movements`) | The column `period_month` is dropped. `created_at` is the posting time and the time of the history (README BR4, BR6) | unchanged | add `(item_id, warehouse_id, stock_condition, created_at, id)` for the as-of read and the Kartu Stok. The other indexes stay | planned |

No new table and no new enum. No snapshot table (README BR6; ADR 0023 → Snapshot).

Columns that are not obvious:

- `ItemStockMovement.created_at` gets the default `clock_timestamp() AT TIME ZONE 'UTC'` in place of `now()`.
  `now()` is the start time of the transaction. A posting that waited for the balance lock would then carry a time
  before the posting that it waited for, and the history order would not match the balance chain. `clock_timestamp()`
  is the time of the insert, which runs after the balance lock (`flow.md` → Ledger, step 3). Per key, the order of
  `(created_at, id)` is then the order of the postings. The schema uses `@default(dbgenerated(...))`; the ledger sends
  no value for the column.
- `qty_before` and `qty_after` stay. For a new movement they hold the live balance before and after the posting. For a
  movement written under the month model, they hold the balance of its own month. The history read does not use them
  (Data rules 3).

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `ItemStockBalance` | `id`; and the key `(item_id, warehouse_id, stock_condition)` | `qty` depends on the whole key. It is the stored sum of the signed movements of the key, kept in the same transaction as each movement (Data rules 2). `item_type` stays the pinned copy of the parent | 3NF with one pinned copy and one stored aggregate |
| `ItemStockMovement` | unchanged | unchanged | unchanged |

The balance is a stored aggregate of the ledger on purpose: every write reads and locks one row, and the Daftar reads
one row per key (Odoo `stock.quant`, ERPNext `Bin`; README → Practice). The ledger stays the source of the history.

## Reference check

| Reference element | Decision | Reason |
|---|---|---|
| Parent `item_stock_balances` with `period_month` | changed | README BR1 (user, round 1) |
| Parent BR6 month opening and later-month propagation | removed | a live row has no month to open |
| Odoo `stock.quant` (one row per product and location, `quantity`, `reserved_quantity`) | kept (the shape), no reserved column yet | README BR10 (user, round 1, Q3) |
| ERPNext Closing Stock Balance (stored opening for speed) | not now | README BR6; ADR 0023 → Snapshot |
| The old `fg_stocks`, `rm_stocks` | unchanged | README BR14 |

## Delete strategy (D11)

Unchanged: balances and movements are never deleted (parent data.md). One exception, once: the migration deletes the
older month rows of each key on staging (Data rules 4). Production holds no item stock rows when it runs (the S7a
migration is not on `main`, checked 2026-12-01: `git log origin/main -- apps/api/prisma/migrations/20261130215634_item_stock_s7a` is empty).

## Data rules

1. **One row per key** (README BR1): the unique key `(item_id, warehouse_id, stock_condition)`. A parallel first posting
   of a key that hits the unique key answers `STOCK_POSTING_CONFLICT` (the parent behavior; the item lock makes it a
   backstop, D14).
2. **Balance equals the ledger** (README BR2): every change of `qty` writes one movement in the same transaction, and no
   other writer exists (`item-stock-writer.arch.test.ts`). For every key, `qty` = the sum of `+qty` of the IN movements
   and `−qty` of the OUT movements. The migration checks it (rule 4); a test checks it after the postings of the suite.
3. **History from the ledger** (README BR6): the balance of a key at a time T is the sum of the signed movements of the
   key with `created_at < T`. This equals the `qty_after` of the last such movement for every movement written after
   the migration. The sum also holds for the movements of the month model, where `qty_after` belongs to the month of the
   movement (README → ASSUMPTION A1).
4. **Migration** (README BR8), one file, hand-written SQL (`--create-only`), in this order:
   1. For every key, compare the row of the latest month with the sum of the signed movements of the key. Any
      difference raises an exception with the key, and the migration changes nothing (AC13).
   2. Delete every balance row that is not the latest month of its key.
   3. Drop the unique key and the two indexes with `period_month`, then the column. Add the new unique key and index.
   4. Drop `item_stock_movements.period_month`. Add the index of the Models table. Set the `created_at` default.
   The CHECKs of the parent stay: `qty >= 0`, FG whole numbers, movement arithmetic, idempotency all-or-none.
5. **No negative balance** (README BR3): the parent CHECK `item_stock_balances_qty_check` stays. The service checks the
   one live row under its lock first.
6. **No back-dated posting** (README BR4, BR19): no column takes a business date from a request. A future flow that
   needs one adds a period lock first (ADR 0023).
