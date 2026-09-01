# Purchase PO Open V1 Design

**Date:** 2026-08-11  
**Branch:** `feature/purchase-po-open`  
**Status:** Approved for planning  
**Scope:** Purchase Order, Open PO, Forecast Work Order allocation, receipt, receipt reversal, RM stock posting, and Forecast RM integration

## 1. Executive Summary

Purchase PO Open V1 adds the first backend-backed Purchase module to ERP Flamboyan. It turns an approved Forecast RM Work Order, or a buyer-entered manual requirement, into a supplier Purchase Order and tracks that commitment until it is received or cancelled.

The module deliberately separates three authorities:

- **Forecast RM** owns demand planning and `RMWorkOrder`.
- **Purchase** owns supplier commitments, PO lifecycle, Work Order allocation, and Open PO balances.
- **Inventory RM** owns stock balances and stock movements. Purchase receipt posting updates both atomically.

The legacy `recomendation-v2` module is a behavior reference, not a contract to copy. Its useful drill-down and outstanding-quantity behavior are retained, while its mixed domain ownership, direct `ORDERED` creation disguised as draft, heuristic Work Order-to-PO association, inconsistent formulas, and weak authorization are rejected.

## 2. Problem Statement

Forecast RM already calculates and displays:

- Total Need;
- Net Stock;
- `open_po_quantity`;
- Available Stock; and
- Recommendation Quantity.

However, `open_po_quantity` is currently hardcoded to zero because the repository has no persisted PO or receipt domain. Forecast RM also has `RMWorkOrder DRAFT/APPROVED`, but approval is only a planning decision. It does not identify a supplier, commit a price, create a PO, receive stock, or provide an auditable outstanding balance.

This causes three operational gaps:

1. Buyers cannot turn approved RM plans into traceable supplier commitments.
2. Warehouse receipts cannot reduce outstanding PO and increase RM stock through one atomic operation.
3. Forecast RM cannot distinguish an uncovered recommendation from supply that has already been ordered.

## 3. Product Goals and Success Criteria

### 3.1 Goals

1. Create a standalone Purchase module with a real PO lifecycle.
2. Create PO drafts from approved Forecast Work Orders or manual buyer input.
3. Support one supplier and currency per PO with multiple RM lines.
4. Allocate one Work Order across multiple PO lines without losing source traceability.
5. Publish a draft using a separately authorized `ORDERED` action.
6. Track ordered, received, cancelled, and outstanding quantities per line.
7. Post partial/full receipts and RM stock changes atomically.
8. Correct a posted receipt through an immutable linked reversal.
9. Feed authoritative Open PO aggregates and source-line drill-down into Forecast RM.
10. Preserve actor, reason, timestamps, and before/after state for sensitive changes.

### 3.2 V1 Success Criteria

V1 is complete only when this flow passes end-to-end with real PostgreSQL data:

```text
Forecast recommendation
  -> RMWorkOrder DRAFT
  -> RMWorkOrder APPROVED
  -> PO DRAFT from Forecast Work Order or manual input
  -> PO ORDERED with official number
  -> partial/full receipt or receipt reversal
  -> RMStock + StockMovement remain consistent
  -> Open PO and Forecast RM recommendation recalculate consistently
```

The same flow must enforce RBAC, validation, concurrency protection, activity logging, and domain audit history.

## 4. Scope Decisions

| Decision | V1 choice | Consequence |
|---|---|---|
| Module boundary | PO through receipt | Purchase owns commitments and receiving workflow; Inventory remains stock authority |
| PO sources | Forecast Work Order and manual | A line may have Work Order allocations or be purely manual |
| Work Order ownership | Forecast RM | `GET /forecast/rm/workorders`; Purchase never creates or mutates Work Orders |
| Lifecycle | `DRAFT -> ORDERED -> PARTIALLY_RECEIVED -> RECEIVED`; `CANCELLED` terminal branch | No multi-step submitted/approved workflow in V1 |
| Order authorization | Separate permission | Draft editors cannot publish without `purchase:po:order` |
| Open PO statuses | `ORDERED`, `PARTIALLY_RECEIVED` | Drafts do not reduce Forecast recommendation |
| Open PO time scope | All active outstanding PO | Old but still-open commitments remain visible and reduce recommendation |
| Month bucket | PO date | UI explicitly calls it **Bulan PO**, not ETA month |
| PO composition | One supplier/currency, multiple RM items | Prevents mixed vendor/currency documents |
| Work Order allocation | Split allowed | One Work Order can feed multiple PO lines; coverage is explicit |
| Buyer override | Supplier/quantity/price may change with reason | Override is auditable and source linkage remains intact |
| Price default | `SupplierMaterial.unit_price` | PO line stores a snapshot; buyer may override with reason |
| Currency | Supplier currency plus exchange-rate snapshot | No automatic FX provider in V1 |
| Official number | Generated on `ORDERED` as `PO-YYYYMM-NNNN` | Deleted drafts do not consume official numbers |
| Ordered edit | Direct amend with domain history | No separate revision entity in V1 |
| Cancellation | Cancel outstanding remainder with reason | No hard deletion after ordering |
| Receipt effect | Receipt and RM stock update in one transaction | No delayed inventory synchronization |
| Over-receipt | Allowed only with reason | Explicit exception, never silent |
| Receipt correction | Full reversal per receipt line, then optional new receipt | Each reversal creates a new immutable reversal document |
| Stock period | Receipt uses `receipt_date`; reversal uses current active stock period | Original receipt date remains audit metadata; locked historical balances are not rewritten |
| Concurrency | PO version plus receipt idempotency key | Stale writes return 409; receipt retries return the original result |
| Main UI | PO document list plus RM drill-down | No Purchase mega-matrix in V1 |
| Legacy data | Fresh start | No migration or dual-read from `erp-v0.1.1` |

## 5. Out of Scope

- RFQ and quotation comparison.
- Accounts Payable, invoice matching, and payment status.
- Tax, discount, freight, and landed-cost engines.
- Automatic exchange-rate integration.
- Multi-stage PO approval (`SUBMITTED`/`APPROVED`).
- Vendor portal, email, or external PO delivery acknowledgement.
- Quality-control quarantine and stock release.
- Import, CSV export, print/PDF, or bulk file pipeline.
- Legacy PO migration or coexistence.
- Vendor return.
- Arbitrary partial reversal of a single receipt line. V1 reverses a receipt line in full.
- A second Purchase-owned Work Order model.

## 6. Domain Ownership and Architecture

```mermaid
flowchart LR
    subgraph Forecast[Forecast RM]
        REC[Recommendation]
        WO[RMWorkOrder\nDRAFT / APPROVED]
        REC --> WO
    end

    subgraph Purchase[Purchase]
        DQ[Approved Work Order read]
        PO[PurchaseOrder aggregate]
        ALLOC[POWorkOrderAllocation]
        OPEN[Open PO read model]
        DQ --> PO
        ALLOC --> PO
        PO --> OPEN
    end

    subgraph Inventory[Inventory RM]
        RECEIPT[PurchaseReceipt / reversal]
        STOCK[RMStock]
        MOVEMENT[StockMovement]
        RECEIPT --> STOCK
        RECEIPT --> MOVEMENT
    end

    WO -->|validated source| ALLOC
    PO --> RECEIPT
    OPEN -->|aggregate + drill-down| REC
```

### 6.1 Dependency Rules

- Purchase services may query `RMWorkOrder`, `RawMaterial`, `Supplier`, `SupplierMaterial`, `Warehouse`, and stock tables through Prisma because they are database relations, but they do not import another feature's service.
- Forecast services may query the Purchase Open PO read model/tables directly through Prisma; they do not import `purchase/po.service.ts`.
- Frontend features may reuse another feature's query options or picker component where allowed, but never import another feature's `.service.ts`.
- Derived values are server-owned. The client never submits authoritative PO status, totals, Open PO quantity, Work Order coverage, or stock deltas.

## 7. Product Flow

### 7.1 Forecast Work Order to PO Draft

1. Forecast RM displays and manages `RMWorkOrder` as it does today.
2. `GET /forecast/rm/workorders` lists Work Orders with filters for status, period, RM, and coverage state.
3. Each approved row shows:
   - approved quantity;
   - quantity reserved in active PO drafts;
   - quantity ordered through non-cancelled PO lines;
   - remaining quantity available for allocation.
4. The buyer opens **Buat PO -> Dari Forecast Work Order** and selects one or more approved rows.
5. The UI groups candidates by supplier currency and defaults each RM to its preferred active supplier.
6. A single PO can contain only one supplier and one currency. Rows resolving to another supplier/currency become another draft.
7. Buyer may change supplier, quantity, or price. A valid split is not an override. A non-empty override reason is required when supplier differs from the preferred supplier, price differs from current `SupplierMaterial.unit_price`, or item quantity differs from allocation quantity plus explicitly entered manual quantity.
8. Purchase creates the draft and allocation rows in one transaction.
9. Active draft allocations reserve Work Order quantity to prevent concurrent over-allocation, but the Work Order is only **covered** by ordered, non-cancelled allocations.
10. Forecast Work Order reset returns 409 whenever any Purchase allocation exists, including a DRAFT allocation; the response identifies blocking PO draft/number references. Forecast never cascades or silently releases Purchase allocations.

### 7.2 Manual PO Draft

1. Buyer selects **Buat PO -> Manual**.
2. Buyer selects one active supplier and its currency.
3. Buyer adds active RMs that have an active `SupplierMaterial` relation to that supplier.
4. Price and MOQ context default from `SupplierMaterial`; quantity below MOQ is shown as a warning, not blocked in V1.
5. Manual lines have no `POWorkOrderAllocation`.
6. The draft is editable and removable until ordered.

### 7.3 Publish PO

1. User with `purchase:po:order` invokes `PATCH /purchase/po/:slug/order`.
2. Request includes `expected_version`; service locks the PO, its lines, referenced Work Orders, and monthly number sequence. A stale version returns 409.
3. It revalidates supplier/RM activity, positive quantities/prices, currency/rate rules, and Work Order reservation limits.
4. It atomically assigns `PO-YYYYMM-NNNN`, records `ordered_by/ordered_at`, and changes status to `ORDERED`.
5. An activity log and `PurchaseOrderChange(ORDERED)` record are written.
6. The PO now contributes to Open PO.

### 7.4 Amend Ordered PO

1. User with `purchase:po:order` submits `expected_version`, a non-empty reason, and changed fields.
2. Supplier and currency may change only while no net receipt exists on any line.
3. RM identity on an existing received line is immutable.
4. After publication, amend may increase ordered quantity but cannot reduce it. Every reduction of outstanding commitment uses the cancel endpoint and its explicit allocation/manual cancellation deltas.
5. Allocation changes cannot exceed an approved Work Order's available quantity.
6. The service locks affected PO, line, allocation, and Work Order rows, applies changes, recalculates totals/status, and writes a before/after `PurchaseOrderChange`.

### 7.5 Cancel Outstanding Remainder

1. Cancellation is a state change, not a hard delete.
2. User provides `expected_version`, a reason, and chooses the entire PO or specific line remainders.
3. `cancelled_qty` can increase only up to `ordered_qty - net_received_qty`.
4. Cancellation is monotonic in V1. For each changed item, the request explicitly supplies each allocation cancellation delta plus an optional manual cancellation delta. Their sum must equal the item cancellation delta; the server never distributes cancellation implicitly.
5. Cancelled allocation quantity releases Work Order coverage/reservation.
6. If every line has zero effective quantity and there is no net receipt, the PO becomes `CANCELLED`.
7. If receipts plus cancellation satisfy every effective line, the PO becomes `RECEIVED`.
8. Otherwise status remains `ORDERED` or `PARTIALLY_RECEIVED` according to net receipt.

### 7.6 Receipt Posting

1. User with `purchase:receipt:create` opens an `ORDERED` or `PARTIALLY_RECEIVED` PO.
2. User chooses an active warehouse supporting `RAW_MATERIAL`, enters `receipt_date`, a client-generated idempotency key, the current `expected_version`, and one or more positive line quantities. The receipt month must pass the existing Inventory RM `assertWithinCorrectionWindow` rule (current month through six months back, never a future month); otherwise return 400.
3. Over-receipt is allowed only when the affected line has a non-empty over-receipt reason.
4. A receipt may post only against a line whose effective ordered quantity still exceeds net received quantity. Over-receipt may exceed that positive remainder with a reason, but a fully cancelled line cannot be received.
5. The service transaction:
   - locks the PO and a stable existing warehouse key plus sorted RM IDs before resolving balances; it does not rely on locking a possibly absent `RMStock` row;
   - validates current balances and lifecycle;
   - creates receipt header and immutable receipt items;
   - applies atomic stock deltas and upserts `RMStock` for the first day of the receipt month;
   - creates linked `StockMovement` rows;
   - recalculates PO status.
6. The unique idempotency key is scoped to the PO. A retry returns the original receipt response without a second stock movement.
7. Any failure rolls back receipt and inventory writes together.

### 7.7 Receipt Reversal

1. User with `purchase:receipt:reverse` chooses exactly one receipt line and supplies `expected_version`, a client idempotency key, and a reason.
2. V1 reverses the complete original receipt-line quantity; it does not edit or partially reverse that line.
3. A line can be reversed only once and cannot reverse another reversal.
4. The service checks that reversing will not make the period/location stock negative.
5. Each reversal creates a new immutable `PurchaseReceipt(type=REVERSAL)` with its own `RCV-YYYYMM-NNNN` number and exactly one `PurchaseReceiptItem(type=REVERSAL, reversal_of_item_id=...)`. The original receipt/header/item remain unchanged.
6. The compensating stock movement posts in the current active stock period for the original warehouse and RM. The reversal stores the original receipt date/period as audit metadata but does not rewrite locked historical `RMStock` rows.
7. PO status is recalculated and may move from `RECEIVED` back to `PARTIALLY_RECEIVED` or `ORDERED`.

## 8. Lifecycle and Quantity Invariants

### 8.1 Status Enum

```text
DRAFT
ORDERED
PARTIALLY_RECEIVED
RECEIVED
CANCELLED
```

There is no `CLOSED` status in V1.

### 8.2 Line Quantities

For each PO line:

```text
net_received_qty = sum(normal receipt qty) - sum(reversed receipt qty)
open_qty = max(ordered_qty - cancelled_qty - net_received_qty - net_missing_qty, 0)
```

`net_missing_qty` is an internal receipt-history aggregation: `RECEIPT missing_qty`
minus `REVERSAL missing_qty`. It participates in the server-side Open PO calculation
but is not a separately public response field.

Rules:

- `ordered_qty > 0`.
- `0 <= cancelled_qty <= ordered_qty`.
- `sum(allocation.allocated_qty) <= ordered_qty`; the unallocated difference is the explicit manual quantity.
- For every allocation, `0 <= allocation.cancelled_qty <= allocation.allocated_qty`.
- A normal receipt quantity is positive.
- A reversal references one normal receipt line and contributes its full quantity as a negative receipt effect.
- `net_received_qty > effective_ordered_qty` is valid only when the over-receipt reason was recorded at posting time.
- Open PO aggregate never becomes negative.

### 8.3 Derived PO Status

After an ordered PO mutation:

```text
if total_net_received = 0 and every line effective_ordered_qty = 0:
    CANCELLED
else if every line open_qty = 0:
    RECEIVED
else if total_net_received > 0:
    PARTIALLY_RECEIVED
else:
    ORDERED
```

`DRAFT` is explicit before publication. All post-publication statuses are recalculated by the server.

### 8.4 Work Order Allocation

For each `RMWorkOrder APPROVED`:

```text
reserved_qty = active allocation qty on DRAFT + ordered allocation qty not cancelled
ordered_covered_qty = allocation qty on ORDERED/PARTIALLY_RECEIVED/RECEIVED,
                      less allocation cancellation
remaining_qty = max(approved_qty - reserved_qty, 0)
```

- Total active reservation must never exceed approved Work Order quantity.
- A Work Order is **covered for Purchase** when `ordered_covered_qty >= approved_qty`.
- Purchase coverage does not alter the Forecast-owned `RMWorkOrder.status`.
- Deleting a draft or cancelling an allocated remainder releases its reservation.
- Item cancellation carries explicit per-allocation and manual deltas; no proportional or implicit distribution is allowed.

## 9. Data Model and ERD

```mermaid
erDiagram
    RMWorkOrder ||--o{ POWorkOrderAllocation : allocated_to
    Supplier ||--o{ PurchaseOrder : supplies
    PurchaseOrder ||--|{ PurchaseOrderItem : contains
    RawMaterial ||--o{ PurchaseOrderItem : ordered_as
    PurchaseOrderItem ||--o{ POWorkOrderAllocation : covers
    PurchaseOrder ||--o{ PurchaseOrderChange : records
    PurchaseOrder ||--o{ PurchaseReceipt : receives
    Warehouse ||--o{ PurchaseReceipt : receives_at
    PurchaseReceipt ||--|{ PurchaseReceiptItem : contains
    PurchaseOrderItem ||--o{ PurchaseReceiptItem : received_for
    PurchaseReceiptItem o|--o| PurchaseReceiptItem : reversed_by
    PurchaseReceiptItem ||--|| StockMovement : posts
    RawMaterial ||--o{ RMStock : balances
```

### 9.1 New Enums

- `PurchaseOrderStatus`: `DRAFT`, `ORDERED`, `PARTIALLY_RECEIVED`, `RECEIVED`, `CANCELLED`.
- `PurchaseOrderSource`: `FORECAST_WORK_ORDER`, `MANUAL`, `MIXED`.
- `PurchaseOrderChangeType`: `ORDERED`, `AMENDED`, `REMAINDER_CANCELLED`.
- `PurchaseReceiptType`: `RECEIPT`, `REVERSAL`.
- `PurchaseDocumentType`: `PO`, `RECEIPT` for monthly document sequence rows.

### 9.2 `PurchaseOrder`

Core fields:

- UUID `id`, unique public `slug`.
- Nullable unique `po_number`, assigned only on `ORDERED`.
- `supplier_id` FK with `Restrict`.
- server-derived `source`, `status`, currency snapshot, `exchange_rate Decimal(18,6)`, and nullable `exchange_rate_date @db.Date`.
- integer `version` starting at 1 and incremented by every lifecycle/commercial/receipt mutation.
- `po_date @db.Date`, optional `expected_delivery_date @db.Date`, optional notes.
- `total_amount Decimal(18,2)` and `total_amount_idr Decimal(18,2)`, recalculated server-side in every line-changing transaction.
- `created_by`, `updated_by`, `ordered_by`, `ordered_at`, `cancelled_by`, `cancelled_at`, timestamps.

Indexes:

- unique `po_number` and `slug`;
- `(status, po_date)` for default Open PO filtering;
- `(supplier_id, po_date)` for supplier/month filters;
- `(created_at)` for stable pagination.

Currency is copied from the selected Supplier. For IDR, the server fixes `exchange_rate=1` and `exchange_rate_date=null`. For non-IDR, the buyer supplies a positive exchange rate and required rate date. Currency/rate cannot change after any net receipt exists. `PurchaseOrder.source` is recalculated after every line/allocation mutation: `FORECAST_WORK_ORDER` when all ordered quantity is allocated, `MANUAL` when none is allocated, and `MIXED` otherwise; the client never submits it authoritatively.

Contract bounds are explicit: quantity and unit price are each `0.01..1,000,000,000.00`; non-IDR exchange rate is `0.000001..1,000,000.000000`; original-currency and IDR document totals must each be `<=90,000,000,000,000.00`. Service calculations use Prisma Decimal and reject 422 before persistence if any line/intermediate/document total exceeds its column or JSON safe-integer-cent ceiling. Values are never silently clamped.

### 9.3 `PurchaseOrderItem`

Core fields:

- UUID `id`, unique public `slug`.
- `po_id` FK `Restrict`; DRAFT deletion explicitly deletes allocations, items, then header in one transaction.
- `rm_id` FK `Restrict`.
- immutable snapshots: RM code/barcode, name, UOM.
- `ordered_qty`, `cancelled_qty`, `unit_price`, optional expected delivery and line notes.
- explicit `manual_qty` derived/validated as `ordered_qty - sum(allocation.allocated_qty)` and optional override reason captured when source defaults change.
- timestamps.

Indexes:

- `(po_id)`;
- `(rm_id, po_id)`;
- `(rm_id)` to aggregate Open PO by RM.

### 9.4 `POWorkOrderAllocation`

Core fields:

- UUID `id`.
- `work_order_id` FK `Restrict`.
- `po_item_id` FK `Restrict`; DRAFT deletion removes allocations explicitly before items.
- `allocated_qty Decimal(18,2)` and `cancelled_qty Decimal(18,2)`.
- actor/timestamps.
- unique `(work_order_id, po_item_id)`.

Indexes:

- `(work_order_id)` for coverage reads and locking;
- `(po_item_id)` for PO detail.

### 9.5 `PurchaseReceipt`

Core fields:

- UUID `id`, unique public `slug`, unique generated `receipt_number` using `RCV-YYYYMM-NNNN`.
- `po_id` FK `Restrict`.
- `warehouse_id` FK `Restrict`.
- `type`, `receipt_date @db.Date`, optional original receipt date/period audit metadata for reversal, PO-scoped `idempotency_key`, notes, `created_by`, timestamps.
- Receipt headers are immutable after posting.

Indexes:

- `(po_id, receipt_date)`;
- `(warehouse_id, receipt_date)`.
- unique `(po_id, idempotency_key)`.

### 9.6 `PurchaseReceiptItem`

Core fields:

- UUID `id`, unique public `slug`.
- `receipt_id`, `po_item_id`.
- `type`, positive `qty`, optional over-receipt reason.
- nullable unique `reversal_of_item_id` self-reference.
- optional reversal reason for reversal rows.
- `stock_movement_id` unique relation to the resulting movement.
- actor/timestamps.

Indexes:

- `(po_item_id)` for net receipt aggregation;
- `(receipt_id)`;
- unique `reversal_of_item_id` prevents double reversal.

### 9.7 `PurchaseOrderChange`

Core fields:

- UUID `id`, `po_id`, optional `po_item_id`.
- change type, required reason for amend/cancel.
- Prisma `Json` before/after snapshots written from concrete internal types.
- actor/timestamp.

The wire response does not expose arbitrary JSON. The service maps changes into a typed discriminated timeline response. `PurchaseOrderChange` is written atomically in the same transaction for `ORDERED`, `AMENDED`, and `REMAINDER_CANCELLED`. Header `cancelled_by/cancelled_at` are populated only when derived status becomes `CANCELLED`; partial remainder cancellations exist only as line quantities and change records. Draft edits retain current state plus controller activity log; immutable receipt/reversal/movement rows are their domain audit.

Indexes:

- `(po_id, created_at)`;
- `(po_item_id, created_at)`.

### 9.8 `PurchaseDocumentSequence`

- composite primary key `(document_type, period_key)` where `period_key = YYYYMM`.
- `next_value` starts at 1 and is atomically incremented inside the publish/receipt transaction.
- Produces `PO-YYYYMM-NNNN` and `RCV-YYYYMM-NNNN`.
- PO sequence period comes from `po_date`; receipt/reversal sequence period comes from the document `receipt_date`.
- Sequence exhaustion above 9999 returns 409.

### 9.9 Existing Model Relations

Add relation fields only to `Supplier`, `RawMaterial`, `RMWorkOrder`, `Warehouse`, and `StockMovement` as required by Prisma. Existing IDs and public slugs remain unchanged.

`RMStock.location_id` continues using the selected `Warehouse.id`; receipt validation requires the warehouse `type` array to contain `RAW_MATERIAL`.

In V1, an active supplier means `Supplier.deleted_at IS NULL`. An active supplier-material relation means the relation exists and both Supplier and Raw Material have `deleted_at IS NULL`; no status/deleted column is added to `SupplierMaterial`.

Normal receipt creates `StockMovement.type=IN`. Reversal creates `StockMovement.type=CORRECTION` with `correction_of_id` referencing the original IN movement. `PurchaseReceiptItem.stock_movement_id` is the authoritative one-to-one relation; existing integer `StockMovement.ref_id` is not used for receipt-item UUIDs. A reversal document's `receipt_date` is the server execution date. Its sequence month and stock period use `currentPeriodMonth()` at execution; original receipt date/period is stored separately as audit metadata.

## 10. API Contract

All endpoint paths below are app-relative; public URLs are prefixed by `/api/app`. All wire schemas originate under `packages/shared/src/purchase/` except the Forecast-owned Work Order extension, which remains in the canonical Forecast RM schema family. Backend schema files only re-export them. Public identifiers are slugs; internal integer/UUID IDs do not cross the boundary except the existing numeric `RMWorkOrder.id`, which is represented as `work_order_id` in allocation requests and responses.

### 10.1 Forecast-owned Work Order Read

| Method | Path | Permission | Success | Purpose |
|---|---|---|---|---|
| GET | `/forecast/rm/workorders` | `forecast:rm:read` | 200 | Paginated Work Order list with approved, draft-reserved, ordered-covered, and remaining quantities |

Query supports `page`, `take`, `search`, `status`, `month`, `year`, and `coverage` (`OPEN`, `RESERVED`, `COVERED`).

This endpoint extends the existing canonical `Request/Response/Query/ParamForecastRmSchema` family. It does not create a fifth schema family or a Purchase-owned duplicate Work Order schema.

### 10.2 Purchase Order Endpoints

| Method | Path | Permission | Success | Purpose |
|---|---|---|---|---|
| GET | `/purchase/po` | `purchase:po:read` | 200 | Paginated PO documents; `open_only=true` defaults Purchase landing page to ORDERED/PARTIAL |
| POST | `/purchase/po` | `purchase:po:create` | 201 | Create a draft from Forecast Work Orders and/or manual lines |
| GET | `/purchase/po/:slug` | `purchase:po:read` | 200 | Full PO detail, allocation, receipts, and typed timeline |
| PUT | `/purchase/po/:slug` | `purchase:po:create` | 200 | Replace editable draft fields/lines using `expected_version` in one transaction |
| DELETE | `/purchase/po/:slug` | `purchase:po:create` | 200 | Delete DRAFT using `expected_version`, release reservations, return deleted slug/final matched version |
| PATCH | `/purchase/po/:slug/order` | `purchase:po:order` | 200 | Publish, assign official number, lock commercial snapshot |
| PATCH | `/purchase/po/:slug/amend` | `purchase:po:order` | 200 | Audited post-order edit with required reason |
| PATCH | `/purchase/po/:slug/cancel` | `purchase:po:order` | 200 | Cancel selected/all outstanding remainder with required reason |
| GET | `/purchase/po/open/by-rm/:rm_slug` | `purchase:po:read` | 200 | Aggregate and source-line breakdown for Forecast RM drill-down |

`GET /purchase/po` filters include `search`, `status`, `supplier_slug`, `rm_slug`, `po_month`, `po_year`, `open_only`, `page`, `take`, `sort_by`, and `sort_order`.

### 10.3 Receipt Endpoints

| Method | Path | Permission | Success | Purpose |
|---|---|---|---|---|
| POST | `/purchase/po/:slug/receipts` | `purchase:receipt:create` | 201 | Post one immutable receipt and RM stock movements |
| POST | `/purchase/po/receipts/:receipt_slug/reverse` | `purchase:receipt:reverse` | 201 | Reverse exactly one selected receipt line in full with reason |

The reversal request identifies exactly one `receipt_item_slug`; `receipt_slug` identifies its immutable parent and is validated against the item.

### 10.4 Shared Schema Families

The plan must define exactly the canonical four pairs for each public feature schema:

- PO: `RequestPurchaseOrderSchema/DTO`, `ResponsePurchaseOrderSchema/DTO`, `QueryPurchaseOrderSchema/DTO`, `ParamPurchaseOrderSchema/DTO`.
- Receipt: `RequestPurchaseReceiptSchema/DTO`, `ResponsePurchaseReceiptSchema/DTO`, `QueryPurchaseReceiptSchema/DTO`, `ParamPurchaseReceiptSchema/DTO`.

Action endpoints derive request validation at the consumer using `.pick()`, `.omit()`, `.partial()`, or a discriminated action field inside the canonical request. They do not export `RequestCreate*`, `RequestAmend*`, or other derived DTO names.

### 10.5 Response Shape Principles

- Boundary casing stays `snake_case`.
- Dates serialize as ISO 8601 strings; date-only business fields normalize to UTC midnight.
- Decimal values serialize as finite JSON numbers after safe server conversion.
- List response uses the project pagination envelope.
- PO response includes computed `ordered_qty`, `net_received_qty`, `cancelled_qty`, `open_qty`, original-currency totals, and IDR totals.
- Timeline response is a typed discriminated union, not raw `Json`.
- Every mutation except successful DELETE returns the new PO `version`; draft PUT/DELETE and order/amend/cancel/receipt/reversal requests include `expected_version`. DELETE returns deleted slug and final matched version.
- Receipt/reversal requests include a client-generated UUID `idempotency_key`.
- Receipt/reversal resolves idempotency before version validation. An exact retry returns the original response even when `expected_version` is now stale; reusing a key with a different canonical request payload returns 409.

Canonical shared response ownership is explicit:

- `ResponsePurchaseOrderSchema` owns PO list rows, detail, computed balances, allocations, typed timeline, and Open-by-RM breakdown through named nested schemas.
- `ResponsePurchaseReceiptSchema` owns receipt and reversal documents/items.
- `ResponseForecastRmSchema` owns Forecast Work Order list rows through named nested schemas in the same Forecast RM contract.
- Real serialized pagination envelopes and every nested response above must pass the named shared schema before the BE/FE fork.

## 11. Open PO and Forecast RM Integration

### 11.1 Authoritative Aggregate

For each RM:

```text
open_po_quantity = SUM(line.open_qty)
WHERE PO.status IN (ORDERED, PARTIALLY_RECEIVED)
```

The aggregate includes all active outstanding PO dates, not only the current Forecast horizon.

Forecast RM continues to own:

```text
available_stock = net_stock + open_po_quantity
recommendation_quantity = max(0, total_need - available_stock)
```

Purchase supplies only `open_po_quantity` and its source-line breakdown. It does not calculate Forecast recommendation.

### 11.2 Forecast Read Path

- Extend the existing batched Forecast RM read path with one aggregate query for the page's RM IDs.
- No Prisma call inside an RM loop.
- Include `PurchaseOrderItem`, non-reversed receipt sums, and cancelled quantity in the aggregate.
- The existing `ResponseForecastRmSchema.open_po_quantity` field remains the contract; no duplicate field is added.
- Existing mapper tests that assume zero Open PO are updated with zero and non-zero cases.

### 11.3 Drill-down

Clicking the Forecast RM Open PO value opens a drawer/dialog that calls `/purchase/po/open/by-rm/:rm_slug` and displays:

- Bulan PO;
- PO number and status;
- supplier;
- ordered, received, cancelled, and open quantities;
- UOM; and
- link to Purchase PO detail.

The endpoint's top-level quantity totals aggregate every eligible open line. Its returned
`lines` detail remains capped at 500 operational rows, so those totals are not limited to
the displayed detail rows.

The aggregate remains visible to users with `forecast:rm:read`. Source-line drill-down requires `purchase:po:read`; without it, Forecast renders the value as non-interactive. The Purchase endpoint never accepts Forecast permission as a substitute.

## 12. Frontend Information Architecture

### 12.1 Routes

```text
apps/web/src/app/(application)/purchase/po/index.tsx
apps/web/src/app/(application)/purchase/po/create.tsx
apps/web/src/app/(application)/purchase/po/$slug/index.tsx
apps/web/src/app/(application)/purchase/po/$slug/edit.tsx
```

Routes remain thin and use shared query options for loader prefetch and component queries.

### 12.2 Feature Structure

```text
apps/web/src/features/purchase/po/
  po.service.ts
  po.queries.ts
  use.po.ts
  components/
  receipt/
    receipt.service.ts
    receipt.queries.ts
    use.receipt.ts
    components/
```

No local schema mirror is created. A local `*.form.schema.ts` is allowed only if a UI-only field extends the shared request schema.

### 12.3 Main PO List

- One row per PO document.
- Default filter: Open PO (`ORDERED`, `PARTIALLY_RECEIVED`).
- Filters: search number/RM, supplier, status, Bulan PO.
- Columns: PO number/draft reference, supplier, PO date, status, item count, ordered, received, open, total/currency, actions.
- Explicit loading, error, and empty states.
- Server-side pagination, sorting, and filtering.
- Desktop table; mobile compact cards with overflow actions.

### 12.4 Create/Edit Flow

- Entry choices: **Dari Forecast Work Order** and **Manual**.
- Forecast-based creation additionally requires `forecast:rm:read` and reuses the Forecast Work Order query options.
- Manual supplier/RM selection reuses existing Supplier and Inventory RM query options and their existing read permissions; Purchase adds no duplicate selector endpoints.
- Receipt warehouse selection reuses the existing Warehouse query options and read permission.
- Multi-item editor constrained to one supplier/currency.
- Displays Work Order approved/reserved/remaining quantities.
- Displays supplier price, MOQ, lead time, and override reason controls.
- Draft save is distinct from Order action.
- Order action is hidden/disabled without `purchase:po:order`.
- Forms send `expected_version`; a 409 stale response blocks overwrite, refreshes current PO data, and asks the user to reapply intentional changes.

### 12.5 PO Detail

- Header commercial snapshot and status.
- Per-line ordered/received/cancelled/open balances.
- Work Order allocation source and coverage.
- Receipt history with reversal links.
- Typed audit timeline.
- Contextual actions: edit draft, order, amend, receive, cancel remainder, reverse receipt.

### 12.6 Forecast RM Extension

- Preserve the existing planning table and backend-owned formula.
- Make the current Open PO value interactive when greater than zero.
- Use Purchase query options, not Purchase service imports, from the Forecast UI.
- Invalidate both `purchase-po` and `forecast-rm` query namespaces after order, amend, cancel, receipt, or reversal.

## 13. RBAC and Navigation

Add the following shared permission keys:

| Permission | Purpose |
|---|---|
| `purchase:po:read` | List/detail/Open PO drill-down |
| `purchase:po:create` | Create, edit, and delete drafts |
| `purchase:po:order` | Publish, amend, and cancel ordered commitments |
| `purchase:receipt:create` | Post receipts and RM stock movements |
| `purchase:receipt:reverse` | Reverse posted receipt lines |

Enforcement layers:

1. Backend `requirePerm` on every endpoint.
2. Frontend route guard for Purchase routes.
3. `<Can>` or equivalent action visibility on buttons/dialogs.
4. Sidebar visibility based on `purchase:po:read`.

Frontend route permission matrix:

- Purchase PO index/detail: `purchase:po:read`.
- Create/edit draft: `purchase:po:create` (detail data still requires read).
- Order/amend/cancel actions: `purchase:po:order`.
- Receipt action: `purchase:receipt:create`.
- Reversal action: `purchase:receipt:reverse`.
- Forecast Open PO aggregate: `forecast:rm:read`; drill-down additionally requires `purchase:po:read`.
- Forecast-based create: `purchase:po:create` plus `forecast:rm:read`.
- Manual create and receipt render only when the user also has the existing source-picker read permissions for Supplier, Inventory RM, and Warehouse respectively.

Adding catalog keys does not grant production roles automatically. The implementation plan must include an explicit role/position permission backfill decision and tests proving non-system users receive 403 until granted.

## 14. Error Handling

| HTTP | Error condition |
|---|---|
| 400 | Invalid request/query, duplicate business input, invalid currency/rate combination |
| 401 | Missing/invalid authentication |
| 403 | Missing action permission |
| 404 | PO, receipt, Work Order, RM, supplier, supplier-material relation, or warehouse not found |
| 409 | Stale lifecycle, duplicate official number, concurrent Work Order reservation, concurrent stock mutation, FK restrict conflict |
| 422 | Invalid transition, inactive source, mixed supplier/currency, missing override/cancel/reversal/over-receipt reason, quantity invariant violation, reversal would make stock negative |

Controllers never manufacture 500 responses. Prisma errors are mapped through project helpers; unexpected failures reach the global handler.

## 15. Transactions, Concurrency, and Data Integrity

### 15.1 Required Transactions

- Draft create/update/delete: header, lines, allocations, total recalculation.
- Publish: PO lock, Work Order/allocation lock, monthly sequence, official number, status, audit.
- Amend/cancel: PO/line/allocation locks, changes, totals/status, audit.
- Receipt: PO/line lock, receipt/items, RMStock upsert, StockMovement, status.
- Reversal: receipt lock, reversal item, stock compensation, status.

### 15.2 Race Prevention

- Use row-level locking or atomic guarded updates for Work Order reservations and stock rows.
- A stable existing Warehouse row is locked before sorted RM stock mutations so first-time stock rows are serialized; possibly absent `RMStock` rows are never the only lock target.
- Catch unique conflicts for official/document numbers and active reversal uniqueness.
- Do not use read-then-write TOCTOU without a lock/constraint.
- Guard lifecycle writes with `WHERE version = expected_version`; zero updated rows return 409.
- Scope receipt/reversal idempotency keys to PO and return the original persisted response on retry.
- Keep transactions bounded and use explicit timeout where the operation spans multiple rows.
- No `await` Prisma call inside candidate/item loops; pre-read and persist in batches.

### 15.3 Deletion Rules

- DRAFT PO may be hard-deleted with its lines/allocations.
- Published PO, receipt, receipt item, change history, and stock movement are never hard-deleted through V1 endpoints.
- Supplier, RM, Warehouse, and Work Order FKs use `Restrict` where historical documents require preservation.

## 16. Testing Strategy

### 16.1 Shared Contract

- Request/response/query/param valid and invalid parse cases.
- Status, positive quantity, reason, currency/rate, date, pagination, and action derivation.
- Real serialized backend PO, receipt, Work Order list, and Open PO responses pass the same shared response schemas used by FE.

### 16.2 Backend Service

- Manual and Work Order draft creation.
- One Work Order split across multiple PO lines.
- Concurrent draft reservations cannot exceed approved quantity.
- Draft deletion releases reservation.
- Official monthly numbering and collision/concurrency.
- Publish authorization and lifecycle guard.
- Amend supplier/quantity/price constraints and before/after history.
- Partial/full remainder cancellation and allocation release.
- Partial, full, and over-receipt with mandatory reason.
- Receipt transaction updates `RMStock` and exactly one linked movement per receipt line.
- Stale `expected_version` rejection for draft PUT/DELETE, order, amend, cancel, receipt, and reversal.
- Exact idempotent receipt/reversal retry, plus same-key/different-payload 409.
- Concurrent first receipt with no existing `RMStock` row accumulates both deltas and preserves movement before/after order.
- Rollback leaves no receipt or stock partial write.
- Full line reversal, double-reversal rejection, negative-stock rejection, and PO status reopening.
- Open PO excludes DRAFT/RECEIVED/CANCELLED and includes ORDERED/PARTIAL only.
- Open PO uses all active periods and returns Bulan PO breakdown.

### 16.3 Backend Routes

- 401 unauthenticated and `is_system=false` 403 for every endpoint, not only one test per permission key.
- Validation middleware and explicit 200/201 statuses.
- Mutation activity log assertions.
- Not-found, conflict, and unprocessable-domain responses.
- Route ordering keeps static/action paths before `/:slug` collisions.

### 16.4 Frontend

- Service URL, body, and shared response parsing.
- Query option reuse between route loaders and hooks.
- Explicit mutation generics and cache invalidation for Purchase and Forecast.
- PO list loading/error/empty/data states and filters.
- Forecast Work Order versus manual create labels and flow.
- Override reason validation.
- Permission-hidden create/order/receipt/reversal actions.
- Source-query permission behavior for Forecast Work Order, Supplier/RM, and Warehouse selectors.
- PO detail balances, history, and reversal marker.
- Forecast RM Open PO drill-down and detail link.
- 409 stale-version refresh/reapply UX and idempotent receipt retry behavior.
- Mobile card and desktop table accessibility: labels, keyboard actions, focus return, dialog descriptions.

## 17. Monorepo Development Flow

The feature is executed as three reviewable plans after one shared contract gate:

1. Purchase schema/RBAC plus PO/allocation lifecycle.
2. Receipt/reversal plus RM stock posting.
3. Forecast Open PO integration plus Purchase/Forecast frontend.

The shared contract is the only BE/FE fork point inside each applicable plan:

```text
@erp/shared Purchase and Forecast Work Order contract committed
  -> Backend track: Prisma migration -> service -> controller/routes -> integration tests
  -> Frontend track: service/query/hooks -> routes/UI -> frontend tests
```

After the shared schemas are committed, backend and frontend proceed in parallel. Frontend does not wait for migration, Prisma generation, backend route completion, or a running backend; it compiles against `@erp/shared` and may use schema-valid fixtures.

## 18. Documentation Deliverables

Because this is a new BE/FE module, implementation planning includes:

- update `apps/api/docs/DATABASE.md` with the Purchase ERD;
- add `apps/api/docs/application/purchase/po/README.md`;
- add `apps/api/docs/application/purchase/po/frontend-integration.md`;
- update the single Postman collection by upserting a Purchase/PO folder;
- cross-reference existing `CONVENTIONS.md`, `ERROR_HANDLING.md`, and `AUTH.md` instead of duplicating global rules.

## 19. SOP Compliance - Backend

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Schema in `@erp/shared` only - BE re-exports (R005 / CS1) | Yes | PO and receipt wire schemas originate in `packages/shared/src/purchase/**`; BE schema files only re-export them |
| Schema 4-pair + Iron Law (R005) | Yes | Each public feature exports only Request/Response/Query/Param pairs; action schemas are derived at consumers, with no `RequestCreate*`/`RequestUpdate*` exports |
| Mutation handler logActivity (R002) | Yes | Create, update, delete draft, order, amend, cancel, receipt, and reversal handlers log after service success |
| >=2 mutations -> $transaction (R003) | Yes | Every multi-table PO/allocation/receipt/stock operation is one transaction |
| Single mutation try/catch (R007) | Yes | Any remaining single update/delete maps P2025/P2002 through project Prisma error helpers |
| ApiResponse not c.json (R004) | Yes | Controllers use named `sendSuccess`/project response helper with explicit status |
| Route default export (R006) | Yes | Purchase and nested route Hono instances default-export |
| DB-isolation - only service touches prisma (D1) | Yes | Only Purchase/Forecast service/read helpers import Prisma; controllers/routes remain thin |
| Layer direction / naming / cycles (L1-L3, N1/N2, B1, C1, C2, S1) | Yes | Canonical schema/service/controller/route files, no repository layer, no cross-feature service import; nested receipt files use leaf-prefix names |
| Index design (backend-database) | Yes | §9 names indexes for status/date, supplier/date, RM, Work Order, receipt, reversal, history, and sequence lookup; migration creates them |
| Raw SQL safety (backend-service §B) | Yes | Locks/aggregates use parameterized `Prisma.sql`/typed `$queryRaw`; identifiers are static; multi-write SQL remains inside transaction |
| HTTP status codes (backend-controller-routes) | Yes | 200 reads/actions, 201 draft/receipt/reversal creates, and explicit 400/403/404/409/422 catalog in §14 |
| Type safety - no any, Record<string, any>, bare Function (R001) | Yes | Prisma payloads, transaction client, raw rows, change snapshots, and exported returns use concrete types; no lazy `unknown` or forced double casts |
| Testing - unit + integration (backend-testing) | Yes | §16 includes service rules/races and full `app.request()` route/auth tests against real PostgreSQL/Redis |
| Import pipeline (backend-import-pipeline) | N/A | No file import in V1 |
| Export CSV (backend-export-csv) | N/A | No export endpoint in V1 |
| Security and concurrency gate | Yes | Every endpoint has an explicit permission; non-system 401/403 tests, `expected_version`, receipt idempotency, stable stock locks, typed audit mapping, and `backend-security-review` are mandatory before completion |

## 20. SOP Compliance - Frontend

| Rule (ID) | Applies? | How the design satisfies it |
|---|---|---|
| Type safety - no any, as any, Record<string, any>, bare Function (F001) | Yes | Components/services/hooks consume concrete shared DTOs and `ApiClientError`; no unchecked casts |
| Return type `unknown` - use specific DTO (F006) | Yes | Every exported service/query/helper has a specific PO, receipt, Work Order, or pagination DTO return |
| Mutation-hook naming (F002) | Yes | Draft mutations use `useFormPurchaseOrder`; lifecycle/receipt commands use `useActionPurchaseOrder` / `useActionPurchaseReceipt` |
| Component <=400 lines (F003, advisory) | Yes, advisory | List, editor, line table, balances, receipt dialog, and timeline are separate focused components; any file approaching 400 lines is split before review |
| useMutation explicit generic (F004) | Yes | Every mutation declares `<ResponseDTO, ApiClientError, RequestDTO>` explicitly |
| No schema mirror - import from @erp/shared (F005, BLOCKING) | Yes | FE imports Purchase schemas/DTOs directly; only UI-only `.extend()` form schemas are allowed |
| No cross-feature .service.ts import (FS1) | Yes | Forecast may import Purchase query options for drill-down, never `po.service.ts`; Purchase reuses allowed query/picker components |
| Layer direction (FL1-FL3) | Yes | Shared schema -> service -> query options -> hooks -> components/routes; route files stay thin |
| Leaf-prefix naming (FN1) | Yes | `features/purchase/po/po.*`, `use.po.ts`, and nested `receipt/receipt.*`, `use.receipt.ts` use leaf-prefix naming |
| Frontend security/integration gate | Yes | Route/action permission matrix, non-interactive Forecast drill-down without Purchase read, stale-version UX, `ApiClientError` form mapping, shared query-option ownership, and `frontend-security-review` are mandatory |

## 21. Deliberate Simplifications

- No event-sourcing ledger. `PurchaseOrderChange` plus immutable receipt/reversal records provide the required audit ceiling for V1. Add event sourcing only if multiple external consumers need replayable domain events.
- No materialized Open PO table. Compute a batched indexed aggregate from PO lines, cancellation, and receipt rows. Add a maintained projection only when measured query latency requires it.
- No PO revision entity. Ordered changes are in-place transactional amendments with typed before/after history. Add formal revisions only when vendor acknowledgement or document-version printing is required.
- No automatic MOQ rounding. MOQ is visible and warned; enforce or auto-round only after Purchase policy is confirmed.
