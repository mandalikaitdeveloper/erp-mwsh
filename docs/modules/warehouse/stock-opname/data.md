# Warehouse stock opname — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and
`apps/api/prisma/migrations/`. This file shows the model and the decisions, not every column
type. Global ERD: `apps/api/docs/DATABASE.md`. Stock balances and movements stay in the models of
`docs/modules/inventory/rm-stock/` and `apps/api/src/lib/stock-ledger.ts`.

## Model

```mermaid
erDiagram
    WAREHOUSE ||--o{ STOCK_OPNAME : "is counted by"
    ACCOUNT ||--o{ STOCK_OPNAME : "is PJ of"
    STOCK_OPNAME ||--|{ STOCK_OPNAME_ITEM : contains
    STOCK_OPNAME ||--o{ STOCK_OPNAME_DECISION : "is decided by"
    STOCK_OPNAME ||--o{ STOCK_MOVEMENT : "posts (posting_group_id)"
    WAREHOUSE {
        string id PK
        string slug
        decimal opname_tolerance_pct "new, default 0"
    }
    STOCK_OPNAME {
        uuid id PK
        string slug
        string document_number
        string warehouse_id FK
        string status
        date scheduled_on
        date stock_period
        date count_month
        int count_round
        decimal tolerance_pct
        string pic_account_id FK
        uuid posting_group_id
    }
    STOCK_OPNAME_ITEM {
        uuid id PK
        uuid stock_opname_id FK
        string entity_type
        string entity_id
        decimal system_qty
        decimal counted_qty
    }
    STOCK_OPNAME_DECISION {
        uuid id PK
        uuid stock_opname_id FK
        string type
        int round
        string note
        string decided_by_id FK
    }
```

## Models

All models: implemented ([plan](../../../plans/2026-11-22-stock-opname-gudang.md)); migration `20261122160000_stock_opname`.

| Prisma model (table) | Purpose | Key constraints | Indexes |
|---|---|---|---|
| `StockOpname` (`stock_opnames`) | One plan and its count document per Warehouse (BR2) | `slug` unique; `document_number` unique; `posting_group_id` unique (null until posted); `create_idempotency_key` unique; `post_idempotency_key` unique (null until posted); FK `warehouse_id`, `pic_account_id`, actor ids → `Account` (Restrict); partial unique index: one row per `warehouse_id` with status `COUNTING`, `COUNTED`, or `WAITING_APPROVAL` (migration SQL, BR6) | `(warehouse_id, status)`, `(status, updated_at)`, `(stock_period)`, `(pic_account_id)` |
| `StockOpnameItem` (`stock_opname_items`) | One item of the snapshot and its count (BR8, BR11) | `@@unique([stock_opname_id, entity_type, entity_id])`; FK `stock_opname_id` (Restrict); CHECK `system_qty >= 0`, `counted_qty IS NULL OR counted_qty >= 0`, FG rows without decimals (migration SQL) | `(stock_opname_id, counted_qty)` |
| `StockOpnameDecision` (`stock_opname_decisions`) | One approve or return of an opname, with its note and round (BR18, BR19) | FK `stock_opname_id`, `decided_by_id` (Restrict); CHECK `note` not empty for `RETURN` | `(stock_opname_id, decided_at)` |
| `Warehouse` (`warehouses`), changed | New column `opname_tolerance_pct` `Decimal(5,2)`, default 0 (BR24, AC34) | CHECK `opname_tolerance_pct BETWEEN 0 AND 100` | – |

Main columns of `StockOpname` beyond the diagram: `created_by_id`, `started_by_id`,
`started_at`, `finished_at`, `posted_by_id`, `posted_at`, `cancelled_by_id`, `cancelled_at`,
`cancel_reason`, `create_idempotency_key`, `create_request_hash`, `post_idempotency_key`,
`post_request_hash`, `created_at`, `updated_at`. The post key holds the key of the post or the
approve that posted the opname: one opname posts once, so one column pair serves both (S11).
`StockOpnameItem` also has `counted_by_id` and `counted_at`.

`entity_id` of an item has no FK: it points to `finish_goods` or `raw_materials` by
`entity_type`, as `stock_movements.entity_id` does (`apps/api/prisma/schema.prisma:1293-1333`).
The service reads code and name through the type.

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `StockOpnameStatus` | `STOCK_OPNAME_STATUS` in `packages/shared/src/enums.ts` | `PLANNED`, `COUNTING`, `COUNTED`, `WAITING_APPROVAL`, `POSTED`, `CANCELLED` | implemented |
| `StockOpnameDecisionType` | `STOCK_OPNAME_DECISION_TYPE` | `APPROVE`, `RETURN` | implemented |
| `StockDocumentSequenceType` (changed) | none: backend only, as today | adds `SO` | implemented |
| `MovementEntityType` (existing) | `MOVEMENT_ENTITY_TYPE` | `FG`, `RM`: reused for `StockOpnameItem.entity_type` | implemented |

`bun run check:parity` fails when the two lists differ.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `StockOpname` (`stock_opnames`) | `id`, `slug`, `document_number` | Every column depends on the opname. `tolerance_pct` is a copy of the Warehouse value on purpose: the plan keeps it when the setting changes (BR4). `count_month` is stored, not derived from `started_at`: the Asia/Jakarta month is the business fact, and it is set once | BCNF |
| `StockOpnameItem` (`stock_opname_items`) | `id`; (`stock_opname_id`, `entity_type`, `entity_id`) | `system_qty` is a snapshot: the balance moves later, so the value cannot be derived again. `difference`, `difference_pct`, and `within_tolerance` are not stored: the service computes them from `system_qty`, `counted_qty`, and `tolerance_pct` (BR14, BR15). Code and name are not copied: items stay active or get only a soft delete | BCNF |
| `StockOpnameDecision` (`stock_opname_decisions`) | `id` | Every column depends on one decision. A table, not columns on the opname: an opname can be returned more than once, and each return keeps its note (GAO-02-447G) | BCNF |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `StockOpname` | never deleted; ends as `CANCELLED` or `POSTED` | kept with the stock movements | Stock audit trail (ASSUMPTION A6, S13) |
| `StockOpnameItem` | never deleted; replaced only by a new count value while counting | kept with its opname | Snapshot evidence |
| `StockOpnameDecision` | never deleted, never updated | kept with its opname | Approval evidence |

## Data rules

- One active opname per Warehouse: a partial unique index on `stock_opnames (warehouse_id)`
  where status is `COUNTING`, `COUNTED`, or `WAITING_APPROVAL` (BR6). A plan in `PLANNED` is
  not active: a Warehouse may have several plans.
- A posted opname has one `posting_group_id`; every `stock_movements` row of the posting carries
  it, with the reason `Stock Opname <document_number>` (BR20, ASSUMPTION A9).
- `document_number` is `SO-<YYYYMM>-<NNNNN>` from `stock_document_sequences` with the new type
  `SO`, as `RJF` and `RJR` do (`apps/api/src/modules/application/inventory/fg/stock/reject/reject.service.ts:121-136`).
  The number is taken at plan create. The allocator moves to `apps/api/src/lib/` on its second
  use (AGENTS.md coding guideline 3).
- The Warehouse slug `stock-opname` is reserved. Change in this plan: the slug generator
  (`apps/api/src/modules/application/warehouse/warehouse.service.ts:115-124`) treats it as taken
  and goes on to `stock-opname-2`. Today it checks only the slugs in the table. Only create sets a
  slug (`warehouse.service.ts:171`); an update keeps it. No Warehouse has the slug in the
  development data.
- The freeze has no column of its own: an active opname row is the freeze (flow.md → Freeze
  guard). The posting guard reads it after the Warehouse share lock.
- `counted_qty` of an FG item has no decimals; an RM item has at most two (BR12). The shared
  schema checks it first; the migration CHECK is the backstop.

## S7c2: item opname delta (implemented)

Plan: [2026-12-04-item-stock-s7c2](../../../plans/2026-12-04-item-stock-s7c2.md) (approved 2026-12-04, start bundle, mode 1; implemented on `feature/item-stock-s7c2`, tracks merged at `b11b5be3f`).

Status: implemented. One migration writes this delta. It keeps every row. The production database is never reset, so the migration is data-preserving only. The decision record is [ADR 0025](../../../architecture/0025-item-stock-transfer-reservations-and-opname-shortage.md). The stock tables of items are in [item-stock data](../item-stock/data.md).

### Header: `StockOpname` (`stock_opnames`)

| Model (table) | Change | Rule or reason | Status |
|---|---|---|---|
| `StockOpname` | New column `stock_domain` (`StockDomain`), default `LEGACY`. Every existing row becomes `LEGACY` | Every new opname is `ITEM` (BR49) | implemented |
| `StockOpname` | `stock_period` becomes nullable | An ITEM opname has no month key | implemented |
| `StockOpname` | CHECK: `stock_domain` is `LEGACY` exactly when `stock_period` is not null | Keeps the period on LEGACY only | implemented |
| `StockOpname` | `count_month` stays nullable and stays null for an ITEM opname | No month key for ITEM (ADR 0023). The start action sets no month for ITEM | implemented |
| `StockOpname` | New unique key `(id, stock_domain)` | Target of the composite key of each line | implemented |
| `StockOpname` | Partial unique index on `(warehouse_id)` for active statuses is unchanged | One active opname per Warehouse, both domains (BR8 item-stock) | implemented |

### Lines: `StockOpnameItem` (`stock_opname_items`)

| Model (table) | Change | Rule or reason | Status |
|---|---|---|---|
| `StockOpnameItem` | New column `stock_domain`, default `LEGACY`, backfilled from the parent. Composite foreign key `(stock_opname_id, stock_domain)` to `stock_opnames(id, stock_domain)`, `ON DELETE RESTRICT` | Each line has the domain of its header | implemented |
| `StockOpnameItem` | New nullable columns `item_id` (the type of `items.id`) and `item_type` (`ItemType`). Composite foreign key `(item_id, item_type)` to `items(id, type)`, `ON DELETE RESTRICT` | Pins the item type to the item. A null value skips the check | implemented |
| `StockOpnameItem` | `entity_type` and `entity_id` become nullable | LEGACY identity only | implemented |
| `StockOpnameItem` | CHECK of the identity: a LEGACY line has `entity_type` and `entity_id` and no item identity. An ITEM line has `item_id` and `item_type` and no legacy identity | Exactly one identity family per line, matched to the domain | implemented |
| `StockOpnameItem` | Unique `(stock_opname_id, item_id)`. The legacy unique key stays | One line per item per opname. Null values stay distinct | implemented |
| `StockOpnameItem` | New nullable column `initial_counted_qty` `Decimal(18, 2)` | Set once at the first finish (BR59). Never overwritten | implemented |
| `StockOpnameItem` | New nullable columns `add_idempotency_key` (UUID, unique) and `add_request_hash` (`VarChar(64)`) | Replay of add item (S11). ARC decision 2 | implemented |
| `StockOpnameItem` | Quantity CHECKs `stock_opname_items_system_qty_check` and `stock_opname_items_counted_qty_check` are recreated. Each keeps the non-negative rule. The scale rule uses `COALESCE(entity_type::text, item_type::text) = 'RM'` | RM at two decimals and FG whole for both identity families. Null legacy identity does not fail the RM test | implemented |
| `StockOpnameItem` | CHECK on `initial_counted_qty`: not negative, with the same scale rule | Same scale as the count | implemented |

The `counted_by_id` and `counted_at` columns of the line serve ITEM lines without change.

### Corrections (new): `StockOpnameCountCorrection` (`stock_opname_count_corrections`)

| Column group | Content | Rule |
|---|---|---|
| Keys | `id` (UUID); `stock_opname_id` and `stock_opname_item_id` (both foreign keys, `ON DELETE RESTRICT`) | One correction row for each changed line |
| Request | `idempotency_key` (UUID) and `request_hash` (`VarChar(64)`) | One key covers every line of one request |
| Values | `before_qty` and `corrected_qty` (`Decimal(18, 2)`); `reason` (`VarChar(500)`) | `corrected_qty` differs from `before_qty`. Both not negative, with the scale rule of the line |
| Actor | `actor_id` (foreign key to `accounts`, `ON DELETE RESTRICT`), `actor_name` and `actor_email` as snapshots | The name stays when the account changes |
| Time | `created_at` | Server time |

| Index or key | Purpose |
|---|---|
| Unique `(idempotency_key, stock_opname_item_id)` | Replay of a request, and one row per line per request |
| `(stock_opname_id, created_at, id)` | Paged history, newest first |
| `(stock_opname_item_id)` | Line history |

The table has no update and no delete route. It is append-only.

### Movement link: `ItemStockMovement` (`item_stock_movements`)

| Model (table) | Change | Rule or reason | Status |
|---|---|---|---|
| `ItemStockMovement` | New nullable column `stock_opname_id` (UUID), foreign key to `stock_opnames(id)`, `ON DELETE RESTRICT`, indexed | The posting of an ITEM opname links each movement to its opname | implemented |
| `ItemStockMovement` | The two-way CHECK on the document links is replaced by a CHECK that allows at most one of `condition_document_id`, `stock_transfer_id`, and `stock_opname_id` | One document per movement | implemented |

### Enums

| Prisma enum | `@erp/shared` export | Change |
|---|---|---|
| `StockDomain` | `STOCK_DOMAIN` (`packages/shared/src/enums.ts:120`) | Reused. No new value |
| `ItemType` | Existing item enum | Reused for `item_type` |

### Normalization and reference check

| Model | Determinants | Check | Form |
|---|---|---|---|
| `StockOpnameItem` (ITEM line) | `id`; (`stock_opname_id`, `item_id`) | `system_qty` is a snapshot. `initial_counted_qty` is fixed after the first finish. `counted_qty` is the current count. Code and name come from `items` and are not copied | BCNF |
| `StockOpnameCountCorrection` | `id`; (`idempotency_key`, `stock_opname_item_id`) | Before value, corrected value, reason, actor snapshot, and time describe one event. The history is separate from the current count | BCNF |

Difference, difference percent, and tolerance result are not stored, as today (BR14, BR15).

### Delete strategy

| Model | Strategy | Reason |
|---|---|---|
| `StockOpnameCountCorrection` | Never deleted and never updated | Audit trail of the count (BR59) |
| `StockOpnameItem` (ITEM) | Never deleted. An item with any line cannot be hard-deleted or cleaned | Item deletion and cleanup refuse an item with an opname line (item docs) |

### Migration notes

1. Add `stock_domain` with default `LEGACY` to the two tables. Existing rows become `LEGACY`.
2. Backfill `stock_opname_items.stock_domain` from the parent in one statement.
3. Add the composite foreign keys after the backfill. Add the unique keys `(id, stock_domain)` first.
4. Drop NOT NULL on `stock_period`, `entity_type`, and `entity_id`. Every existing row keeps its values, so the new CHECKs pass.
5. Add the identity CHECK, the domain CHECK, and the recreated quantity CHECKs. The quantity CHECKs use `COALESCE`, so a LEGACY row keeps its scale rule.
6. Add the correction table with its keys. The table starts empty.
7. Replace the movement CHECK on document links. The migration test must cover a LEGACY row and an ITEM row.

### Test reset order

`resetDatabase` deletes opname children before the opnames (`apps/api/src/test/setup.ts:162-165`). Add the correction rows first, before the decisions and the lines. Item movements that point to an opname must be deleted before the opnames.

### Data rules

- An ITEM opname has no `stock_period` and no `count_month`.
- An ITEM line has one item identity, and its `item_type` matches the item.
- `initial_counted_qty` is set once. A second finish keeps it.
- A correction row is written only for a changed line whose `initial_counted_qty` is set.
- The freeze has no column. The active opname row is the freeze, for both domains.

### ARC decisions on the draft open points (2026-12-04, ARC)

1. An ITEM opname stores `count_month` as null. The start action branches on `stock_domain`, and the decision service reads `count_month` only for LEGACY.
2. The add-item replay uses the line columns `add_idempotency_key` and `add_request_hash` (S11). The contract lock confirms them.
3. The correction unique key `(idempotency_key, stock_opname_item_id)` is global. A key reused by another actor answers 409 `IDEMPOTENCY_CONFLICT`.
