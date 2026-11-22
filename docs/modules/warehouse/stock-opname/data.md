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
        string pj_account_id FK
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

All models: implemented ([plan](../../../plans/2026-11-22-stock-opname-gudang.md)); migration `20261122150000_stock_opname`.

| Prisma model (table) | Purpose | Key constraints | Indexes |
|---|---|---|---|
| `StockOpname` (`stock_opnames`) | One plan and its count document per Warehouse (BR2) | `slug` unique; `document_number` unique; `posting_group_id` unique (null until posted); `create_idempotency_key` unique; `post_idempotency_key` unique (null until posted); FK `warehouse_id`, `pj_account_id`, actor ids → `Account` (Restrict); partial unique index: one row per `warehouse_id` with status `COUNTING`, `COUNTED`, or `WAITING_APPROVAL` (migration SQL, BR6) | `(warehouse_id, status)`, `(status, updated_at)`, `(stock_period)`, `(pj_account_id)` |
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
