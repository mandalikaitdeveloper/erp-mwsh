# Database — ERP Flamboyan

Sumber kebenaran tunggal untuk ER diagram dan struktur tabel. Diperbarui setiap ada model baru / migrasi skema besar.

**Prisma schema:** `api/prisma/schema.prisma`

---

## Enums

| Enum | Nilai |
|---|---|
| `STATUS` | `PENDING`, `ACTIVE`, `SUSPENDED` |
| `GENDER` | `WOMEN`, `MEN`, `UNISEX` |
| `FGStatus` | `PENDING`, `ACTIVE`, `FAVOURITE` |
| `LogActivities` | `CREATE`, `UPDATE`, `DELETE`, `CLEAN`, `LOGIN`, `LOGOUT` |
| `SupplierSource` | `LOCAL`, `IMPORT` — *(direncanakan: Task 1 implementation plan)* |
| `SupplierCurrency` | `IDR`, `USD`, `CNY`, `EUR` — *(direncanakan)* |
| `MovementEntityType` | `FG`, `RM` — *(direncanakan: `docs/superpowers/plans/2026-07-16-fg-rm-stock-monitoring.md`)* |
| `MovementType` | `IN`, `OUT`, `CORRECTION` — *(direncanakan, `CORRECTION` reserved untuk fase movement-history)* |
| `StockCondition` | `GOOD`, `HOLD`, `REJECT` — FG rows never use `HOLD` (CHECK). See [Stock Condition](#stock-condition). |
| `WarehouseStockRole` | `STANDARD`, `QC_INCOMING` |
| `MovementLocationType` | `WAREHOUSE`, `OUTLET` |
| `ConditionDocumentStatus` | `POSTED`, `REVERSED` |
| `ConditionDocumentOperation` | `RECLASSIFY`, `REVERSAL` |

---

## ER Diagram

```mermaid
erDiagram
    Division {
        uuid   id PK
        string name
        string slug UK
        uuid   parent_id FK "nullable, tree Division"
        datetime deleted_at "nullable"
        datetime created_at
        datetime updated_at
    }
    Position {
        uuid     id PK
        string   name
        string   slug UK
        int      rank "nullable, null untuk Position system"
        bool     is_cross_division
        bool     is_system
        datetime created_at
        datetime updated_at
    }
    Role {
        uuid     id PK
        string   slug UK
        uuid     division_id FK
        uuid     position_id FK "unik bersama division_id"
        string[] permissions "array of perm keys"
        datetime created_at
        datetime updated_at
    }
    Account {
        uuid     id PK
        string   email UK
        string   password
        STATUS   status
        uuid     role_id FK
        datetime deleted_at "nullable"
        datetime created_at
        datetime updated_at
    }
    User {
        uuid     id PK
        uuid     account_id UK
        string   first_name
        string   last_name "nullable"
        string   photo "nullable"
        string   phone "nullable"
        string   whatsapp "nullable"
        datetime deleted_at "nullable"
        datetime created_at
        datetime updated_at
    }
    Address {
        uuid     id PK
        uuid     user_id FK
        string   label
        string   address
        datetime created_at
        datetime updated_at
    }
    RefreshToken {
        uuid     id PK
        uuid     account_id FK
        string   token_hash UK
        string   family_id
        bool     is_used
        datetime expires_at
        datetime created_at
    }
    SuspiciousActivity {
        int      id PK
        uuid     account_id FK
        string   reason
        datetime created_at
    }
    LoggingActivity {
        int          id PK
        uuid         account_id FK "nullable"
        LogActivities activity
        string       description
        datetime     created_at
    }
    ExchangeRateHistory {
        uuid    id PK
        decimal usd_sell
        decimal cny_sell
        decimal eur_sell
        datetime fetched_at
        datetime created_at
    }
    Unit {
        uuid   id PK
        string slug UK
        string name
    }
    FinishGoodSize {
        uuid id PK
        int  size UK
    }
    FinishGoodCategory {
        uuid   id PK
        string slug UK
        string name
    }
    FinishGood {
        uuid       id PK
        string     code UK
        string     slug UK
        string     name
        GENDER     gender
        FGStatus   status
        uuid       category_id FK "nullable"
        uuid       size_id FK "nullable"
        uuid       unit_id FK "nullable"
        string     description "nullable"
        string     updated_by "nullable, email aktor"
        datetime   deleted_at "nullable"
        datetime   created_at
        datetime   updated_at
    }
    FinishGoodForecastParam {
        uuid    fg_id PK
        decimal z_value
        int     lead_time
        decimal distribution_percentage
        decimal safety_percentage
        datetime created_at
        datetime updated_at
    }
    FGSheetSyncFailure {
        int      id PK
        string   fg_id
        string   action
        string   error_message
        int      attempt_count
        datetime last_attempted_at
        datetime resolved_at "nullable"
        datetime created_at
    }
    FGStock {
        int      id PK
        uuid     fg_id FK
        string   location_id "Warehouse.id or Outlet.id — no FK constraint"
        int      qty
        int      qty_before
        string   updated_by "nullable, email aktor"
        datetime updated_at
    }
    RMStock {
        int      id PK
        uuid     rm_id FK
        string   location_id "Warehouse.id — no FK constraint, RAW_MATERIAL only"
        decimal  qty
        decimal  qty_before
        string   updated_by "nullable, email aktor"
        datetime updated_at
    }
    StockMovement {
        int                 id PK
        MovementEntityType  entity_type "FG or RM"
        string              entity_id "FinishGood.id or RawMaterial.id — no FK"
        string              location_id "no FK"
        MovementType        type
        decimal             qty
        decimal             qty_before
        decimal             qty_after
        string              reason
        int                 correction_of_id "nullable, self-FK"
        string              ref_type "nullable, future: WAREHOUSE_COUNT, FG_TRANSFER"
        int                 ref_id "nullable, future"
        string              created_by
        datetime            created_at
    }
    Supplier {
        int              id PK "tidak di-expose via API"
        string           name
        string           slug UK "public identifier"
        string           addresses
        string           country "nullable"
        string           phone UK "nullable"
        SupplierSource   source
        SupplierCurrency currency
        string           updated_by "nullable, email aktor"
        datetime         deleted_at "nullable, soft-delete"
        datetime         created_at
        datetime         updated_at
    }

    Division |o--o{ Division : "parent of"
    Division ||--o{ Role : "has many"
    Position ||--o{ Role : "has many"
    Role     ||--o{ Account : "has many"
    Account  ||--o| User    : "has one"
    User     ||--o{ Address : "has many"
    Account  ||--o{ RefreshToken : "has many"
    Account  ||--o{ SuspiciousActivity : "has many"

    FinishGoodCategory ||--o{ FinishGood : "has many"
    FinishGoodSize     ||--o{ FinishGood : "has many"
    Unit               ||--o{ FinishGood : "has many"
    FinishGood         ||--o| FinishGoodForecastParam : "has one"
    FinishGood         ||--o{ FGStock : "has many"
    StockMovement       ||--o{ StockMovement : "correction_of (self)"
```

> **Supplier** ditambahkan pada implementasi plan `docs/superpowers/plans/2026-06-27-suppliers.md` (Task 1). Tidak ada FK ke modul lain — consuming module (RM, Accounting, dll) yang membuat tabel junction ke `suppliers.id`.

> **FGStock / RMStock / StockMovement** ditambahkan pada implementasi plan `docs/superpowers/plans/2026-07-16-fg-rm-stock-monitoring.md` (Task 0). `RMStock ||--o{ RawMaterial` tidak digambar di diagram di atas (di luar cluster FG) — relasinya identik `FGStock ||--o{ FinishGood`, substitusi `rm_id`/`RawMaterial`. `location_id` di ketiga model **bukan FK** — divalidasi di service layer terhadap `Warehouse`/`Outlet` (`deleted_at IS NULL` + type guard). Lihat [`apps/api/docs/application/inventory/fg/stock/README.md`](application/inventory/fg/stock/README.md) §5 untuk detail model + index.

---

## Soft-Delete Convention

Model dengan `deleted_at DateTime?`:
- `Division`, `Account`, `User`, `FinishGood`, `Supplier` *(direncanakan)*

Soft-delete berarti: `deleted_at = null` = aktif; `deleted_at = not null` = di trash.

---

## Currency Link (Conceptual, Bukan FK)

`Supplier.currency` (`SupplierCurrency` enum) bukan FK ke `ExchangeRateHistory`. Consuming module lookup kurs dari `ExchangeRateHistory` terbaru berdasarkan `Supplier.currency`:

| SupplierCurrency | ExchangeRateHistory field |
|---|---|
| IDR | basis (1:1, tidak perlu lookup) |
| USD | `usd_sell` |
| CNY | `cny_sell` |
| EUR | `eur_sell` |

---

## Index Design Notes

- Setiap kolom dalam `where`/`orderBy`/`join` wajib punya index
- ILIKE fulltext search → GIN trigram (`pg_trgm`) via raw SQL migration
- Soft-delete filter `where: { deleted_at: null }` → `@@index([deleted_at])` wajib ada
- Composite index untuk query `status + updated_at`: `@@index([status, updated_at])`

---

## Cross-references

- [`docs/CONVENTIONS.md`](CONVENTIONS.md) — response casing, pagination, null rules
- [`docs/ERROR_HANDLING.md`](ERROR_HANDLING.md) — error shape
- [`docs/AUTH.md`](AUTH.md) — auth model (`Account`, `Role`, `permissions`)

---

## Purchase Order (PO Open)

Module: `purchase/po`. Source schema: `apps/api/src/modules/application/purchase/po/`.

### Enums

- `PurchaseOrderStatus`: `DRAFT`, `ORDERED`, `PARTIALLY_RECEIVED`, `RECEIVED`, `CANCELLED`.
- `PurchaseOrderSource`: `FORECAST_WORK_ORDER`, `MANUAL`, `MIXED`.
- `PurchaseOrderChangeType`: includes `ORDERED` for immutable historical audit rows; new draft submissions write `SUBMITTED`.
- `PurchaseReceiptType`: `RECEIPT`, `REVERSAL`.
- `PurchaseDocumentType`: `PO`, `RECEIPT`.

### Models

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
    PurchaseOrder ||--o{ PurchaseOrderCharge : charges
    PurchaseChargeCategory ||--o{ PurchaseOrderCharge : classifies
```

- `PurchaseOrder`: monthly `po_number PO-YYYYMM-NNNN` unique (assigned on ORDERED), `version` optimistic lock, `source`/`status`, currency + `exchange_rate Decimal(18,6)`, totals `Decimal(18,2)`. Indexes: `(status, po_date)`, `(supplier_id, po_date)`, `(created_at)`.
- `PurchaseOrderItem`: RM snapshots, `ordered_qty`/`cancelled_qty`/`manual_qty` `Decimal(18,2)`, `unit_price`/`unit_price_idr` `Decimal(20,4)` (2026-10-15, 16 integer digits kept; `line_total(_idr)` stay `Decimal(18,2)`), `override_reason`. Indexes: `(po_id)`, `(rm_id, po_id)`, `(rm_id)`.
- `POWorkOrderAllocation`: split allocation, `unique(work_order_id, po_item_id)`, indexes on both FKs. Both FKs `onDelete: Restrict`.
- `PurchaseOrderChange`: typed audit (`before`/`after` JSON), indexes `(po_id, created_at)`, `(po_item_id, created_at)`.
- `PurchaseReceipt`: `receipt_number RCV-YYYYMM-NNNN`, `idempotency_key`, `request_hash`, persisted `po_version`, named unique `purchase_receipt_po_idempotency_unique`. Indexes `(po_id, receipt_date)`, `(warehouse_id, receipt_date)`.
- `PurchaseReceiptItem`: `type`, `qty`, `reversal_of_item_id @unique`, internal `stock_movement_id @unique` (1:1 with `StockMovement`). Public DTOs never expose `stock_movement_id`.
- `PurchaseDocumentSequence`: composite PK `(document_type, period_key)` for atomic monthly numbering.
- `PurchaseChargeCategory` (`purchase_charge_categories`, 2026-10-14): master "Jenis Biaya PO" — `slug`/`name` unique, `treatment` (`PurchaseChargeTreatment`), `billed_by` (`PurchaseChargeBilledBy`), optional defaults, `is_active`, `is_system` (row `legacy-other`). Index `(is_active, name)`.
- `PurchaseOrderCharge`: `category_id` FK `onDelete: Restrict` (index `(category_id)`) plus snapshot `treatment`/`billed_by` copied at write time; `unique(po_id, sort_order)`. `PurchaseOrder.supplier_payable_amount(_idr)` `Decimal(18,2)` = goods + charges billed by the supplier (payment-term basis); `total_amount(_idr)` stays the cash-out total. Migration `20261014090000_purchase_charge_categories` (manual rollback `down.sql`).

Plan 3 Open-by-RM read model uses these relations without adding a table: `RawMaterial -> PurchaseOrderItem -> PurchaseOrder`, `PurchaseOrderItem -> PurchaseReceiptItem`, and `PurchaseOrderItem -> POWorkOrderAllocation -> RMWorkOrder`. The aggregate filters `PurchaseOrder.status IN (ORDERED, PARTIALLY_RECEIVED)` and computes `open_qty = max(ordered_qty - cancelled_qty - net_received_qty - net_missing_qty, 0)` across all PO months for one RM.

### Deletion rules

- DRAFT PO deletion is allocation → item → header inside one transaction.
- Published PO, receipts, changes, and stock movements are never hard-deleted.
- `RMWorkOrder.rm` FK is `onDelete: Restrict` so historical Purchase allocations block Work Order reset (404/409 in service).

### Receiver / stock posting

```mermaid
erDiagram
    PurchaseOrder ||--o{ PurchaseReceipt : receives
    Warehouse ||--o{ PurchaseReceipt : receives_at
    PurchaseReceipt ||--|{ PurchaseReceiptItem : contains
    PurchaseOrderItem ||--o{ PurchaseReceiptItem : received_for
    PurchaseReceiptItem o|--o| PurchaseReceiptItem : reversed_by
    PurchaseReceiptItem ||--|| StockMovement : posts
    StockMovement o|--o{ StockMovement : corrected_by
    RawMaterial ||--o{ RMStock : balances
    PurchaseOrder ||--o{ PurchaseOrderCharge : charges
    PurchaseChargeCategory ||--o{ PurchaseOrderCharge : classifies
```

Normal receipt posts `StockMovement(type=IN)` and upserts `RMStock` for the receipt month atomically; a backdated receipt propagates the same delta through every later existing snapshot. A reversal posts only in the current active month as a linked `CORRECTION` movement and always stores the original receipt date/period as audit metadata.

Integrity constraints:

- `unique (PurchaseReceipt.po_id, PurchaseReceipt.idempotency_key)`
- `unique PurchaseReceiptItem.reversal_of_item_id`
- `unique PurchaseReceiptItem.stock_movement_id`
- `PurchaseReceipt.request_hash` is server-internal and never serialized
- `PurchaseReceipt.po_version` persists the version produced by that receipt/reversal for exact retries

Open-by-RM / Forecast integration index coverage:

- `PurchaseOrder @@index([status, po_date])` supports status filtering and PO-month ordering.
- `PurchaseOrderItem @@index([rm_id, po_id])` and `@@index([rm_id])` support one-RM Open PO aggregation.
- `PurchaseReceiptItem @@index([po_item_id])` supports net received aggregation and reversal subtraction.
- `POWorkOrderAllocation @@index([work_order_id])`, `@@index([po_item_id])`, and `@@unique([work_order_id, po_item_id])` support Work Order OPEN/RESERVED/COVERED semantics.
- `RMWorkOrder @@unique([rm_id, month, year])` and `@@index([year, month])` support Forecast-owned Work Order list filters.

---

## Stock Condition

Migrations: `20261016043000_inventory_stock_condition` and `20261016050000_stock_condition_indexes`.
Scope documents: [stock condition](application/inventory/stock-condition/README.md) and [FG reject](application/inventory/fg/stock/reject/README.md).

Each RM and FG balance row has a condition. A condition document records one move of qty between two conditions at one location.
The migration backfills every legacy `rm_stocks`, `fg_stocks`, and `stock_movements` row as `GOOD`.

### Enums

- `StockCondition`: `GOOD`, `HOLD`, `REJECT`. One database enum for RM and FG.
- `WarehouseStockRole`: `STANDARD` (default), `QC_INCOMING`.
- `MovementLocationType`: `WAREHOUSE`, `OUTLET`.
- `ConditionDocumentStatus`: `POSTED` (default), `REVERSED`.
- `ConditionDocumentOperation`: `RECLASSIFY`, `REVERSAL`.

### Models

```mermaid
erDiagram
    StockConditionDocument {
        uuid     id PK
        string   slug UK
        string   document_number UK "VARCHAR(30)"
        int      version "default 1, CHECK > 0"
        ConditionDocumentStatus    status
        ConditionDocumentOperation operation
        MovementEntityType         entity_type "RM or FG"
        string   entity_id "RawMaterial.id or FinishGood.id, no FK"
        MovementLocationType       location_type
        string   location_id "Warehouse.id or Outlet.id, no FK"
        StockCondition from_condition
        StockCondition to_condition
        decimal  qty "Decimal(18,2), CHECK > 0"
        date     occurred_on
        string   reason "VARCHAR(500)"
        string   notes "nullable, VARCHAR(2000)"
        uuid     posting_group_id UK
        string   source_type "nullable"
        uuid     source_id "nullable"
        string   idempotency_scope
        uuid     idempotency_key
        string   request_hash
        uuid     reversal_of_id UK "nullable, self-FK"
        string   created_by
        datetime created_at
        datetime updated_at
    }
    StockDocumentAttachment {
        uuid     id PK
        string   slug UK
        uuid     document_id FK
        string   title "VARCHAR(120)"
        string   file_key UK
        string   original_name
        string   mime_type
        int      size_bytes "CHECK 1..52428800"
        string   uploaded_by
        uuid     idempotency_key
        string   request_hash
        datetime created_at
        datetime deleted_at "nullable, tombstone"
        string   deleted_by "nullable"
        string   delete_reason "nullable"
        uuid     delete_idempotency_key "nullable"
        string   delete_request_hash "nullable"
    }
    StockConditionDocument o|--o| StockConditionDocument : "reversal_of"
    StockConditionDocument ||--o{ StockDocumentAttachment : "has"
    StockConditionDocument ||--o{ StockMovement : "condition_document_id"
```

Changed models:

| Model | New columns | Key and index changes |
| --- | --- | --- |
| `RMStock` (`rm_stocks`) | `stock_condition` (default `GOOD`) | Unique `rm_stock_period_unique (rm_id, location_id, stock_condition, period_month)` replaces `(rm_id, location_id, period_month)`. Index `(period_month, location_id, stock_condition, rm_id)` replaces `(period_month, location_id, rm_id)`. New index `(location_id)`. |
| `FGStock` (`fg_stocks`) | `stock_condition` (default `GOOD`) | Unique `fg_stock_period_unique (fg_id, location_id, stock_condition, period_month)`. Index `(period_month, location_id, stock_condition, fg_id)`. New index `(location_id)`. |
| `StockMovement` (`stock_movements`) | `stock_condition` (default `GOOD`), `posting_group_id`, `condition_document_id` (FK, `onDelete: Restrict`), `idempotency_scope`, `idempotency_key`, `request_hash` | Unique `(idempotency_scope, idempotency_key)`. Indexes `(posting_group_id)`, `(condition_document_id)`. |
| `Warehouse` (`warehouses`) | `stock_role` (default `STANDARD`) | Index `(stock_role)` |

`location_id` and `entity_id` stay polymorphic without an FK. The services check them against `Warehouse`, `Outlet`, `RawMaterial`, and `FinishGood`.

### Constraints

| Table | Constraint | Rule |
| --- | --- | --- |
| `rm_stocks` | `rm_stocks_qty_nonnegative_check` | `qty >= 0` |
| `fg_stocks` | `fg_stocks_qty_nonnegative_check` | `qty >= 0` |
| `fg_stocks` | `fg_stocks_condition_check` | `stock_condition <> 'HOLD'` |
| `stock_movements` | `stock_movements_fg_condition_check` | FG movement is not `HOLD` |
| `warehouses` | `warehouses_qc_incoming_type_check` | `QC_INCOMING` requires `RAW_MATERIAL` in `type` |
| `stock_condition_documents` | `..._version_positive_check`, `..._qty_positive_check` | `version > 0`, `qty > 0` |
| `stock_condition_documents` | `..._conditions_check` | `from_condition <> to_condition` |
| `stock_condition_documents` | `..._fg_condition_check`, `..._fg_qty_integer_check` | FG without `HOLD`, FG `qty` is an integer |
| `stock_condition_documents` | `..._reversal_check` | `operation = 'REVERSAL'` exactly when `reversal_of_id` is set |
| `stock_document_attachments` | `..._size_check` | `size_bytes BETWEEN 1 AND 52428800` |

Unique keys:

- `stock_condition_documents`: `slug`, `document_number`, `posting_group_id`, `reversal_of_id`, and `(idempotency_scope, idempotency_key)` (`stock_condition_documents_idempotency_key`).
- `stock_document_attachments`: `slug`, `file_key`, `(document_id, idempotency_key)`, `(document_id, delete_idempotency_key)`.

Indexes on `stock_condition_documents`: `(entity_type, entity_id)`, `(location_id, created_at)`, `(status, created_at)`, `(created_at)`, `(source_type, source_id)`, and from `20261016050000`: `(occurred_on)`, `(entity_type, occurred_on)`.
Index on `stock_document_attachments`: `(document_id, deleted_at)`.

### Deploy risk

- The `qty >= 0` CHECK fails the migration when a legacy `rm_stocks` or `fg_stocks` row is negative. Count such rows before deploy.
- The backfill to `GOOD` is correct only when the stock owner confirms that old balances have no `HOLD` or `REJECT` qty. The cutover plan (S10) records this check.
