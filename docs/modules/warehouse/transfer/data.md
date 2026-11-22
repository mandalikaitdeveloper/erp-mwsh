# Warehouse transfer — Data

Source of truth after migration: `apps/api/prisma/schema.prisma` and
`apps/api/prisma/migrations/`. This file shows the model and the decisions, not every column
type. Global ERD: `apps/api/docs/DATABASE.md`. Every item below has the status `implemented` (plan `docs/plans/2026-11-21-warehouse-transfer.md`).

## Model

```mermaid
erDiagram
    WAREHOUSE ||--o{ STOCK_TRANSFER : "source, destination"
    STOCK_TRANSFER ||--|{ STOCK_TRANSFER_ITEM : contains
    STOCK_TRANSFER ||--o{ STOCK_TRANSFER_RECEIPT : "is received by"
    STOCK_TRANSFER_RECEIPT ||--|{ STOCK_TRANSFER_RECEIPT_ITEM : contains
    STOCK_TRANSFER_ITEM ||--o{ STOCK_TRANSFER_RECEIPT_ITEM : "is counted in"
    STOCK_TRANSFER_ITEM ||--o{ STOCK_TRANSFER_RESOLUTION : "is closed by"
    STOCK_TRANSFER ||--o{ STOCK_TRANSFER_EVENT : "has history"
    STOCK_TRANSFER_APPROVAL_POLICY ||--o{ STOCK_TRANSFER_APPROVAL_POLICY_CHANGE : "has history"
    STOCK_TRANSFER {
        uuid id PK
        string slug
        string document_number
        string entity_type
        string status
        int version
        bool send_approval_required
    }
    STOCK_TRANSFER_ITEM {
        uuid id PK
        string rm_id
        string fg_id
        string stock_condition
        decimal requested_qty
        decimal prepared_qty
        decimal sent_qty
        decimal received_qty
        decimal returned_qty
        decimal lost_qty
        decimal pending_qty
    }
    STOCK_TRANSFER_RECEIPT {
        uuid id PK
        string status
        bool approval_required
        uuid posting_group_id
    }
    STOCK_TRANSFER_RESOLUTION {
        uuid id PK
        string kind
        string status
        decimal qty
        uuid posting_group_id
    }
```

## Models

| Prisma model (table) | Purpose | Key constraints | Indexes | Status |
|---|---|---|---|---|
| `StockTransfer` (`stock_transfers`) | The document header: Warehouses, entity type, status, version, the send approval flag taken at the request-send, the send posting group, the cancel reason | `document_number` unique; `slug` unique; Warehouse FKs `ON DELETE RESTRICT`; CHECK source differs from destination; the status CHECKs of Data rules | `(source_warehouse_id, created_at)`, `(destination_warehouse_id, created_at)`, `(status, created_at)` | implemented |
| `StockTransferItem` (`stock_transfer_items`) | One line: the item, the condition, and the quantity counters | Exactly one of `rm_id`, `fg_id`; unique `(transfer_id, rm_id, stock_condition)` and `(transfer_id, fg_id, stock_condition)`; the quantity CHECKs of Data rules | `(transfer_id)`, `(rm_id)`, `(fg_id)` | implemented |
| `StockTransferReceipt` (`stock_transfer_receipts`) | One receipt check: checker, status, the receive approval flag taken at save, the decider, the posting group | `(transfer_id, sequence)` unique; at most one waiting receipt per transfer (partial unique); the status and actor CHECKs of Data rules | `(transfer_id, created_at)` | implemented |
| `StockTransferReceiptItem` (`stock_transfer_receipt_items`) | The received quantity of one line in one receipt | `(receipt_id, transfer_item_id)` unique; CHECK quantity > 0 | `(transfer_item_id)` | implemented |
| `StockTransferResolution` (`stock_transfer_resolutions`) | One return or loss of one line: quantity, reason, status, recorder, decider, posting group | CHECK quantity > 0; CHECK reason not empty; the status and actor CHECKs of Data rules | `(transfer_id, status)`, `(transfer_item_id)` | implemented |
| `StockTransferEvent` (`stock_transfer_events`) | Immutable history and idempotency record of every write: action, actor, time, reason, status before and after, `idempotency_scope`, `idempotency_key`, `request_hash`, and `response` (the first response DTO, returned on a replay) (S11, S14, S17) | `(idempotency_scope, idempotency_key)` unique; no update or delete path | `(transfer_id, created_at)` | implemented |
| `StockTransferApprovalPolicy` (`stock_transfer_approval_policies`) | One row with the two switches and a revision. The migration inserts it with both switches on (BR21) | CHECK `id = 1` | – | implemented |
| `StockTransferApprovalPolicyChange` (`stock_transfer_approval_policy_changes`) | History of switch changes: actor, time, old and new values, reason, the idempotency fields, and `response` (the first response DTO) | `(policy_id, revision)` unique; idempotency scope and key unique; CHECK reason not empty | – | implemented |

Changed models:

| Model | Change | Reason | Status |
|---|---|---|---|
| `Warehouse` | One system row with `stock_role` `IN_TRANSIT`, an empty `type`, the slug `dalam-perjalanan`, and the name "Dalam Perjalanan", inserted by the migration. Partial unique: at most one row with `IN_TRANSIT`. CHECK `warehouses_in_transit_type_check`: `IN_TRANSIT` → empty `type` (one-way, because legacy rows may have an empty type; the service requires a type for every other Warehouse) | Holds the stock in transit ([ADR 0009](../../../architecture/0009-in-transit-warehouse.md)) | implemented |
| `StockMovement` | No column change. A transfer posting does not set `ref_type`; `posting_group_id` links the movements to the transfer, the receipt, or the outcome | `ref_type` is legacy (`schema.prisma:1305`), and `postStockEntries` does not write it (`stock-ledger.ts:305-359`) | implemented |

## Enums

| Prisma enum | `@erp/shared` export | Values | Status |
|---|---|---|---|
| `StockTransferStatus` | `StockTransferStatus` in `packages/shared/src/enums.ts` | `DRAFT`, `PACKING_LIST`, `PREPARED`, `PENDING_SEND_APPROVAL`, `READY_TO_SEND`, `IN_TRANSIT`, `COMPLETED`, `CANCELLED` | implemented |
| `StockTransferReceiptStatus` | `StockTransferReceiptStatus` | `PENDING_APPROVAL`, `ACCEPTED`, `REJECTED` | implemented |
| `StockTransferResolutionKind` | `StockTransferResolutionKind` | `RETURN`, `LOSS` | implemented |
| `StockTransferResolutionStatus` | `StockTransferResolutionStatus` | `PENDING`, `DONE`, `REJECTED`, `CANCELLED` | implemented |
| `WarehouseStockRole` (exists) | `WarehouseStockRole` | adds `IN_TRANSIT` | implemented |
| `StockDocumentSequenceType` (exists) | – | adds `TRF` | implemented |

`bun run check:parity` fails when the two lists differ.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `StockTransfer` | `id`, `slug`, `document_number` | Every column depends on the transfer only | BCNF |
| `StockTransferItem` | `id`; `(transfer_id, item, stock_condition)` | `requested_qty` and `prepared_qty` are inputs. `sent_qty`, `received_qty`, `returned_qty`, `lost_qty`, and `pending_qty` are stored sums of the send, the accepted receipts, and the outcomes. Reason: the CHECK of Data rules needs them in one row (D13), and the lists read the open difference without a join | 3NF with stored derived counters |
| `StockTransferReceipt`, `StockTransferReceiptItem` | `id`; `(receipt_id, transfer_item_id)` | Depend on the receipt and the line only | BCNF |
| `StockTransferResolution` | `id` | Depends on the outcome only | BCNF |
| `StockTransferEvent` | `id` | Depends on the event only; the actor name is a snapshot, because history must not change with an account rename | 3NF with a snapshot |
| `StockTransferApprovalPolicy`, `…Change` | `id`; `(policy_id, revision)` | Same shape as `PurchaseOrderApprovalPolicy` (`schema.prisma:1438-1465`) | BCNF |

## Reference check

| Reference element | Decision | Reason |
|---|---|---|
| `QCHandover` two approval stages and `QCApproval` (`schema.prisma:2849-2944`) | not taken | The transfer has one approval per step, switched by a setting; the event table records each decision |
| `QCHandover.version` optimistic check | kept | Every write checks `expected_version` (D12) |
| `QCHandover` lot allocation at create (`handover.service.ts:426`) | not taken | A transfer has no lots, and the user chose no reservation (A6) |
| `QCHandover` reverse (`handover.service.ts:770-832`) | not taken | The user chose a new transfer in the opposite direction (R3-Q4) |
| `PurchaseOrderApprovalPolicy` and its change table (`schema.prisma:1438-1465`) | kept (own tables) | Same pattern; a shared table would join two modules |
| `StockDocumentSequence` (`schema.prisma:1878-1888`) | kept | The document number uses it with the new type `TRF`; the transfer has its own issuer in its service, because the `inventory` module does not change in release 1 (`flow.md` → Jobs) |
| `StockDocumentAttachment` (`schema.prisma:1380-1409`) | not taken | No attachment in release 1 (A10) |

## Delete strategy (D11)

| Model | Strategy | Archive / retention | Reason |
|---|---|---|---|
| `StockTransfer` and its children | never | kept | Posted stock documents are never deleted (S13). A draft is cancelled, not deleted |
| `StockTransferEvent`, policy change rows | never | kept | Domain history (S17) |
| `Warehouse` system row `IN_TRANSIT` | never | kept | The service refuses its update, delete, and restore |

## Data rules

- Per line: `requested_qty` > 0; `prepared_qty` ≤ `requested_qty`; `sent_qty` ≤ `prepared_qty`;
  `received_qty` + `returned_qty` + `lost_qty` + `pending_qty` ≤ `sent_qty`; every other counter
  ≥ 0. Named CHECKs in the migration (D13). This closes AB3 at the database.
- `pending_qty` holds the quantity of a receipt check that waits for its approval, and of return
  and loss outcomes that wait. It rises when the entry is saved. It falls when the entry is
  accepted, rejected, or cancelled; an accepted entry raises its own counter by the same
  quantity in the same statement (`flow.md` → Counters).
- Status CHECKs (pattern of `apps/api/prisma/migrations/20261019090000_qc_incoming/migration.sql:931-948`):
  a transfer in `IN_TRANSIT` or `COMPLETED` has its send posting group, sender, and send time;
  a `CANCELLED` transfer has its cancel reason and actor; an `ACCEPTED` receipt has its posting
  group; a `DONE` outcome has its posting group and decider; a rejected receipt or outcome has
  its reason.
- Actor CHECKs: the decider of a receipt differs from its checker; the decider of a loss
  differs from its recorder. The rule about preparers and other receipt checkers (BR6,
  BR17) needs other rows, so the service enforces it under the transfer row lock.
- The stock tables keep their rule: a balance never falls below 0 (`rm_stocks_qty_nonnegative_check`).
  For the system Warehouse this means the total in transit of one item never falls below 0.
- HOLD is refused by a CHECK on `stock_transfer_items.stock_condition`.
- Quantities: `Decimal(18, 2)`; an FG line holds whole numbers only, checked in the service and
  by the ledger (`apps/api/src/lib/stock-ledger.ts:120-129`).
- A Warehouse cannot be archived, change its `stock_role`, or lose a `type` that a transfer
  needs, while it is the source or the destination of a transfer that is not `COMPLETED` or
  `CANCELLED` (A9). The trash clean refuses a Warehouse that any transfer names; the foreign keys
  are `ON DELETE RESTRICT`.
- Decider CHECKs (whole-branch review r1): a receipt without an approval is `ACCEPTED`; an approved or rejected receipt names its decider; only a `LOSS` can be rejected, and it names its decider; `sequence` > 0; a cancel reason is not blank (`20261122040000_stock_transfer_decider_checks`).
- The month carry (BR27) inserts balance rows of the system Warehouse only, under the item
  parent lock of the ledger (`flow.md` → Jobs). It writes no `stock_movements` row.
- Before the migration adds a CHECK or the system row, the plan greps `stock_role`, `warehouses`
  inserts, and `resetDatabase()` in scripts, seeds, and test fixtures (L137).
