# Integration — Stock documents — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and
`apps/api/prisma/migrations/`. This file shows the model and the decisions, not every column
type. Global ERD: `apps/api/docs/DATABASE.md`.

## Model

```mermaid
erDiagram
    INTEGRATION_CLIENT ||--o{ INTEGRATION_STOCK_LOCATION : "writes stock at"
    OUTLET ||--o{ INTEGRATION_STOCK_LOCATION : "at most one active"
    INTEGRATION_CLIENT ||--o{ INTEGRATION_STOCK_DOCUMENT : posts
    OUTLET ||--o{ INTEGRATION_STOCK_DOCUMENT : "location of"
    INTEGRATION_STOCK_DOCUMENT ||--|{ INTEGRATION_STOCK_DOCUMENT_LINE : contains
    FINISH_GOOD ||--o{ INTEGRATION_STOCK_DOCUMENT_LINE : "item of"
    INTEGRATION_STOCK_DOCUMENT_LINE |o--o| STOCK_MOVEMENT : "posted as (nonzero delta)"
    INTEGRATION_STOCK_DOCUMENT ||--o{ STOCK_MOVEMENT : "posting_group_id"
    STOCK_MOVEMENT }o--|| FG_STOCK : "moves balance of"
    INTEGRATION_STOCK_LOCATION {
        uuid id PK
        uuid client_id FK
        uuid outlet_id FK "unique while active"
        string created_by
        datetime created_at
        string removed_by
        datetime removed_at "null = active"
    }
    INTEGRATION_STOCK_DOCUMENT {
        uuid id PK
        uuid client_id FK
        uuid document_id "unique per client"
        enum kind
        uuid outlet_id FK
        datetime occurred_at
        date period_month "derived, Asia/Jakarta"
        uuid posting_group_id "unique"
        string request_hash
    }
    INTEGRATION_STOCK_DOCUMENT_LINE {
        uuid id PK
        uuid document_id FK
        int line_no
        uuid movement_id "unique per client"
        uuid fg_id FK
        date period_month "copy of header"
        int qty "as sent"
        int applied_delta "posted by ERP"
        int stock_movement_id FK "null when delta is 0"
    }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `IntegrationStockLocation` (`integration_stock_locations`) | Outlets that one client writes stock at, with history | Partial unique `outlet_id` where `removed_at IS NULL` (one active client per outlet, BR5); FK client and outlet `Restrict` | `[client_id, removed_at]`, `outlet_id` | planned |
| `IntegrationStockDocument` (`integration_stock_documents`) | Header of one applied document; replay and audit record | `@@unique([client_id, document_id])`; `posting_group_id` unique; FK client and outlet `Restrict`; CHECK `part_index <= part_count` when present | `[outlet_id, occurred_at]`, `[client_id, created_at]`, `[ref_type, ref_id]` | planned |
| `IntegrationStockDocumentLine` (`integration_stock_document_lines`) | One line per sent line, also when the delta is 0 | `@@unique([client_id, movement_id])` (BR8); `@@unique([document_id, line_no])`; partial unique `[outlet_id, fg_id]` where `kind = 'opening'` (BR10); `stock_movement_id` unique; FK document, FG `Restrict` | `fg_id`, `[outlet_id, fg_id, period_month]` (opening sum, BR10) | planned |
| `FGStock` (`fg_stocks`) | Existing balance per FG × location × condition × month | CHECK `fg_stocks_qty_nonnegative_check` is replaced by a trigger: `qty < 0` only when `stock_condition = 'GOOD'` and `integration_stock_locations` has a row (active or removed) for `location_id` (BR11) | — | planned (change) |
| `StockMovement` (`stock_movements`) | Existing ledger | No schema change. A POS line writes `reason` = kind, `posting_group_id` of the document, `idempotency_scope` = `integration:<client id>`, `idempotency_key` = `movement_id`, `created_by` = `integration:<client code>` | existing `[entity_type, entity_id]` serves the FG clean guard (BR17) | implemented (reused) |

Stored derived values and their reason:
- `period_month` on the header and the line: the posting period is decided once at apply time. A later rule change must not move a posted document. The line copy feeds the opening sum (BR10).
- `client_id`, `kind`, and `outlet_id` on the line: copies of the header, set once at insert. The database needs them for the unique keys of BR8 and BR10 (D13).
- `applied_delta` on the line: what ERP posted. For `opening` it differs from `qty`; the opening sum reads it.

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `IntegrationStockDocumentKind` | `INTEGRATION_STOCK_DOCUMENT_KIND` in `packages/shared/src/enums.ts` | `sale`, `refund`, `transfer_out`, `transfer_in`, `transfer_cancel`, `receipt`, `adjust`, `count`, `opening`, `write_off` (lowercase, equal to the wire values) | planned |

`bun run check:parity` fails when the two lists differ.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `IntegrationStockLocation` | `id`; `outlet_id` while active | `client_id`, `created_*`, `removed_*` depend on the assignment only | BCNF |
| `IntegrationStockDocument` | `id`; `(client_id, document_id)`; `posting_group_id` | Every column describes the one document. `period_month` is derived and stored on purpose (reason above). `source`, `tenders`, and `customer_ref` are information only, stored as JSON because ERP never queries inside them | 3NF with one documented derived column |
| `IntegrationStockDocumentLine` | `id`; `(client_id, movement_id)`; `(document_id, line_no)` | `client_id`, `kind`, `outlet_id`, `period_month` repeat the header on purpose for the unique keys and the opening sum (reason above). Other columns describe the line | 3NF with documented copies |

## Reference check

The POS handoff (2026-10-21) and its draft `stock-documents.v1.yaml` were the reference. Each element was tested against what this feature reads (L001).

| Reference element | Decision | Reason |
|---|---|---|
| Table `integration_stock_documents` (handoff §4.3 step 4) | kept | Replay and audit need the header |
| `idempotency_scope = "pos:" + source.brand` | changed: `integration:<client id>` | The API key decides the scope (S11) |
| `stock_movements.location_type` column (handoff §4.3 step 2) | not taken | The column does not exist; the header holds the outlet |
| Table `outlet_fg_balances` (handoff §4.4 option A) | not taken | Every reader already reads `fg_stocks` (option B) |
| `lines[].qty_before`, `qty_after`, `unit_price`, `discount`, `flags`, `refund_of_movement_id`, `expected_qty` | kept as line columns, information only | Reconciliation reads them later; `qty_after` is the target of `opening` |
| `tenders`, `customer_ref`, `source` | kept as JSON on the header, information only | No ERP rule reads them in phase 1 |
| `part.index`, `part.count` | kept on the header | Audit of split documents |
| `location.type = warehouse` | not taken in phase 1 | K4: outlets only |
| FG catalog field `product_slug` (handoff §3.1 K1) | not taken | ERP does not own product grouping (user decision 2026-10-24); the POS groups FG and matches each line to an FG by SKU = `fg_code` |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `IntegrationStockDocument`, `IntegrationStockDocumentLine` | never | none | Posted stock records (S13) |
| `IntegrationStockLocation` | status: `removed_at` ends an assignment; rows are never deleted | none (one row per assignment period) | The trigger and the clean guards read the history |
| `FinishGood` with an FG stock movement or a document line | clean trash skips it (BR17) | — | The ledger keeps its item (K5) |
| `Outlet` with an assignment row or a document | clean trash skips it (FK `Restrict`, BR17); soft delete answers 409 while an assignment is active | — | The ledger keeps its location |

## Data rules

- Partial unique `integration_stock_locations (outlet_id) WHERE removed_at IS NULL`: one active client per outlet.
- `integration_stock_documents (client_id, document_id)` is unique: the idempotency key.
- `integration_stock_document_lines (client_id, movement_id)` is unique: no line id reuse.
- Partial unique `integration_stock_document_lines (outlet_id, fg_id) WHERE kind = 'opening'`: one opening per outlet and FG.
- Declare both partial unique indexes in `schema.prisma` (L014).
- Trigger on `fg_stocks` before insert and update: a negative `qty` needs `stock_condition = 'GOOD'` and an assignment row (active or removed) for `location_id`. It replaces `fg_stocks_qty_nonnegative_check`. `rm_stocks_qty_nonnegative_check` does not change.
- Quantities are whole numbers (`Int`), like FG stock (D07).
