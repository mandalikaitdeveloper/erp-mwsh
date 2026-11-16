# Integration — Stock documents — Data

> Item master (2026-11): a stock document posts to `item_stocks` through the ledger under the item lock. The SKU resolves through `item_sku_registry`; the wire shape is unchanged. The quantity bound is `Decimal(18,2)`, no longer a 32-bit integer ([item master](../../inventory/item-master/README.md): IM8, IM23). Text below that names `fg_stocks` describes the state before the release.

Source of truth after migration: `apps/api/prisma/schema.prisma` and
`apps/api/prisma/migrations/`. This file shows the model and the decisions, not every column
type. Global ERD: `apps/api/docs/DATABASE.md`.

## Model

```mermaid
erDiagram
    INTEGRATION_CLIENT ||--o{ INTEGRATION_STOCK_DOCUMENT : "posts (plan 1)"
    INTEGRATION_STOCK_DOCUMENT ||--o{ STOCK_MOVEMENT : "posting_group_id (plan 1)"
    STOCK_MOVEMENT }o--|| FG_STOCK : "moves balance of"
    INTEGRATION_CLIENT ||--o{ INTEGRATION_STOCK_LOCATION : "writes stock at (plan 2)"
    OUTLET ||--o{ INTEGRATION_STOCK_LOCATION : "one active client at a time (plan 2)"
    INTEGRATION_STOCK_DOCUMENT {
        uuid id PK
        uuid client_id FK
        uuid document_id "unique per client"
        enum kind
        uuid outlet_id "no FK"
        datetime occurred_at
        date period_month "derived, Asia/Jakarta"
        json lines "as sent"
        uuid posting_group_id "unique"
        string request_hash
    }
    INTEGRATION_STOCK_LOCATION {
        uuid id PK
        uuid client_id FK
        uuid outlet_id FK "unique while active"
        string created_by
        datetime created_at
        string removed_by
        datetime removed_at "null = active"
    }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Plan |
|---|---|---|---|---|
| `IntegrationStockDocument` (`integration_stock_documents`) | Header of one applied document: replay, audit, and the sent lines as JSON | `@@unique([client_id, document_id])`; `posting_group_id` unique; FK client `Restrict`; `outlet_id` without FK, like `fg_stocks.location_id`, so outlet clean trash is unchanged in plan 1 | `[outlet_id, occurred_at]`, `[client_id, created_at]`, `[ref_type, ref_id]` | 1 |
| `FGStock` (`fg_stocks`) | Existing balance per FG × location × condition × month | CHECK `fg_stocks_qty_nonnegative_check` becomes `qty >= 0 OR stock_condition = 'GOOD'` (SOP D13 exception) | — | 1 (change) |
| `StockMovement` (`stock_movements`) | Existing ledger | No schema change. A POS line writes `reason` = kind, `posting_group_id` of the document, `idempotency_scope` = `integration:<client id>`, `idempotency_key` = `movement_id`, `created_by` = `integration:<client code>` | existing `[entity_type, entity_id]` serves the FG clean guard (plan 2) | 1 (reused) |
| `IntegrationStockLocation` (`integration_stock_locations`) | Outlets that one client writes stock at, with the history of every change | Partial unique `outlet_id` where `removed_at IS NULL` (one active client per outlet, BR5); FK client and outlet `Restrict` | `[client_id, removed_at]`, `outlet_id` | 2 |

Stored derived value: `period_month` on the header. The posting period is decided once at apply time, so a later rule change never moves a posted document.

The lines stay JSON on the header. ERP reads them only for a replay (`movement_ids` in line order) and for audit. `stock_movements` already holds one row per nonzero line.

## Enums

| Prisma enum | `@erp/shared` export | Values | Plan |
|---|---|---|---|
| `IntegrationStockDocumentKind` | `INTEGRATION_STOCK_DOCUMENT_KIND` in `packages/shared/src/enums.ts` | `sale`, `refund`, `transfer_out`, `transfer_in`, `transfer_cancel`, `receipt`, `adjust`, `count`, `opening`, `write_off` (lowercase, equal to the wire values) | 1 |

`bun run check:parity` fails when the two lists differ.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `IntegrationStockDocument` | `id`; `(client_id, document_id)`; `posting_group_id` | Every column describes the one document. `period_month` is derived on purpose (reason above). `lines`, `source`, `tenders`, `customer_ref` are information that ERP never queries inside | 3NF with one documented derived column |
| `IntegrationStockLocation` | `id`; `outlet_id` while active | `client_id`, `created_*`, `removed_*` depend on the assignment only | BCNF |

## Reference check

The POS handoff (2026-10-21) and its draft `stock-documents.v1.yaml` were the reference (L001).

| Reference element | Decision | Reason |
|---|---|---|
| Table `integration_stock_documents` (handoff §4.3 step 4) | kept | Replay and audit need the header |
| `idempotency_scope = "pos:" + source.brand` | changed: `integration:<client id>` | The API key decides the scope (S11) |
| `stock_movements.location_type` column | not taken | The column does not exist; the header holds the outlet |
| Table `outlet_fg_balances` (handoff §4.4 option A) | not taken | Every reader already reads `fg_stocks` (option B) |
| `lines[]` fields, `tenders`, `customer_ref`, `source`, `part` | kept as JSON or header columns, information only | Audit and later reconciliation |
| `opening` as a delta | kept | With the cutover import of QTY 0, a delta gives the POS live stock (BR10) |
| `location.type = warehouse` | not taken | K4: outlets only; POS holds unmapped warehouse documents |
| FG catalog field `product_slug` (handoff §3.1 K1) | not taken | ERP does not own product grouping (user decision 2026-10-24) |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `IntegrationStockDocument` | never | none | Posted stock record (S13) |
| `IntegrationStockLocation` | status: `removed_at` ends an assignment; rows are never deleted | none (one row per assignment period) | The rows are the complete audit of outlet changes (BR18) |
| `Outlet` with an active assignment (plan 2) | soft delete answers 409; clean trash skips outlets with any assignment row (FK `Restrict`) | — | The client writes there, or did |
| `FinishGood` with an FG stock movement (plan 2) | clean trash skips it | — | K5 |

## Data rules

- `integration_stock_documents (client_id, document_id)` is unique: the idempotency key.
- `stock_movements (idempotency_scope, idempotency_key)` is unique (existing): no reuse of a nonzero line id.
- CHECK `fg_stocks`: `qty >= 0 OR stock_condition = 'GOOD'`. `rm_stocks_qty_nonnegative_check` does not change.
- Partial unique `integration_stock_locations (outlet_id) WHERE removed_at IS NULL`: one active client per outlet. Declare it in `schema.prisma` (L014).
- Quantities are `Decimal(18,2)` after the item master release (IM8). A line for an item with the FG role takes whole values (IM9). Before that release the columns were `Int`.
