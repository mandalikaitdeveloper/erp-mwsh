# Database — ERP Flamboyan

> 2026-12-14: the QC handover tables (`qc_handovers`, `qc_handover_items`, `handed_over_qty`, and the handover enums) stay in the schema as dormant objects. No code reads or writes them ([plan](../../../docs/plans/2026-12-14-remove-qc-handover.md)).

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
| `QCIncomingStatus`, `QCIssueType`, `QCHandoverStatus`, and other QC enums | See [QC Incoming](#qc-incoming). |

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

## Timestamps in raw SQL

Prisma maps `DateTime` to `timestamp(3) without time zone` and reads the stored value as UTC.

- Raw SQL writes the current time as `NOW() AT TIME ZONE 'UTC'`. A bare `NOW()`, `CURRENT_TIMESTAMP`, or
  `LOCALTIMESTAMP` returns the time of the database session zone. On a non-UTC session the value is
  wrong by the zone offset (#147). Convention rule R010 rejects these forms in production code.
- Storage stays UTC for every user zone (WIB, WITA, WIT). The web app converts to the browser zone.
- Prisma `create` sends the value of `@default(now())` itself, so Prisma writes are correct on any
  session zone. The column `DEFAULT CURRENT_TIMESTAMP` applies only to a raw `INSERT` that omits the
  column, and that default uses the session zone. A raw `INSERT` therefore lists every timestamp
  column with `NOW() AT TIME ZONE 'UTC'`. R010 cannot see an omitted column; the code review checks it.
- Run manual SQL on production in a UTC session (`SET TIME ZONE 'UTC'`), or use the same form.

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
- `PurchaseReceiptQuantityCorrection` (2026-10-19): immutable supplier coverage correction from a QC count, or its reversal. A QC receipt (`PurchaseReceipt` posted by QC Incoming receive) has `warehouse_id` = the QC warehouse and links one `QCIncoming` and one `QCLot` per receipt item. See [QC Incoming](#qc-incoming).
- `PurchaseChargeCategory` (`purchase_charge_categories`, 2026-10-14): master "Jenis Biaya PO" — `slug`/`name` unique, `treatment` (`PurchaseChargeTreatment`), `billed_by` (`PurchaseChargeBilledBy`), optional defaults, `is_active`, `is_system` (row `legacy-other`). Index `(is_active, name)`.
- `PurchaseOrderCharge`: `category_id` FK `onDelete: Restrict` (index `(category_id)`) plus snapshot `treatment`/`billed_by` copied at write time; `unique(po_id, sort_order)`. `PurchaseOrder.supplier_payable_amount(_idr)` `Decimal(18,2)` = goods + charges billed by the supplier (payment-term basis); `total_amount(_idr)` stays the cash-out total. Migration `20261014090000_purchase_charge_categories` (manual rollback `down.sql`).

Plan 3 Open-by-RM read model uses these relations without adding a table: `RawMaterial -> PurchaseOrderItem -> PurchaseOrder`, `PurchaseOrderItem -> PurchaseReceiptItem`, and `PurchaseOrderItem -> POWorkOrderAllocation -> RMWorkOrder`. The aggregate filters `PurchaseOrder.status IN (ORDERED, PARTIALLY_RECEIVED)` and computes `open_qty = max(ordered_qty - cancelled_qty - net_received_qty - net_missing_qty, 0)` across all PO months for one RM. Since 2026-10-19, `net_received_qty` also adds the net `PurchaseReceiptQuantityCorrection.delta_qty` of the item.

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
- `StockDocumentSequenceType`: `RJF`, `RJR` (internal counter key, not on the wire).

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
        datetime object_purged_at "nullable, set by the purge job"
    }
    StockDocumentSequence {
        StockDocumentSequenceType document_type PK "RJF or RJR"
        string   period_key PK "YYYYMM, UTC"
        int      next_value "CHECK 1..100000"
        datetime updated_at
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
| `fg_stocks` | `fg_stocks_qty_nonnegative_check` | `qty >= 0 OR stock_condition = 'GOOD'`: only an integration stock document may make GOOD negative (`docs/modules/integration/stock-document/data.md`) |
| `integration_stock_documents` | `integration_stock_documents_part_check` | `part_index <= part_count` |
| `fg_stocks` | `fg_stocks_condition_check` | `stock_condition <> 'HOLD'` |
| `stock_movements` | `stock_movements_fg_condition_check` | FG movement is not `HOLD` |
| `warehouses` | `warehouses_qc_incoming_type_check` | `QC_INCOMING` requires `RAW_MATERIAL` in `type` |
| `stock_condition_documents` | `..._version_positive_check`, `..._qty_positive_check` | `version > 0`, `qty > 0` |
| `stock_condition_documents` | `..._conditions_check` | `from_condition <> to_condition` |
| `stock_condition_documents` | `..._fg_condition_check`, `..._fg_qty_integer_check` | FG without `HOLD`, FG `qty` is an integer |
| `stock_condition_documents` | `..._reversal_check` | `operation = 'REVERSAL'` exactly when `reversal_of_id` is set |
| `stock_document_attachments` | `..._size_check` | `size_bytes BETWEEN 1 AND 52428800` |
| `stock_document_sequences` | `..._next_value_check` | `next_value BETWEEN 1 AND 100000` |

Unique keys:

- `stock_condition_documents`: `slug`, `document_number`, `posting_group_id`, `reversal_of_id`, and `(idempotency_scope, idempotency_key)` (`stock_condition_documents_idempotency_key`).
- `stock_document_attachments`: `slug`, `file_key`, `(document_id, idempotency_key)`, `(document_id, delete_idempotency_key)`.

Indexes on `stock_condition_documents`: `(entity_type, entity_id)`, `(location_id, created_at)`, `(status, created_at)`, `(created_at)`, `(source_type, source_id)`, and from `20261016050000`: `(occurred_on)`, `(entity_type, occurred_on)`.
Indexes on `stock_document_attachments`: `(document_id, deleted_at)`, and from `20261026100000`: `(deleted_at, object_purged_at)` for the purge batch.
`stock_document_sequences` (from `20261026090000`) has no FK. It is a counter per document type and UTC month; the migration backfills it from the posted `document_number` values (#135).

### Deploy risk

- `20261026090000_stock_document_sequences`: stop the API and the worker before `migrate deploy`; never run the old and the new reject allocator together (reject README §5).
- The `qty >= 0` CHECK fails the migration when a legacy `rm_stocks` or `fg_stocks` row is negative. Count such rows before deploy.
- The backfill to `GOOD` is correct only when the stock owner confirms that old balances have no `HOLD` or `REJECT` qty. The cutover plan (S10) records this check.

---

## QC Incoming

Migrations:

- `20261019090000_qc_incoming`: adds the QC enums, the QC tables, `purchase_receipt_quantity_corrections`, the indexes, and the CHECK constraints. It does not change existing rows. Two unique indexes on `purchase_order_items (id, po_id, rm_id)` and `purchase_receipt_items (id, po_item_id)` are composite foreign-key targets for the QC tables.
- `20261019110000_qc_list_indexes`: adds `qc_issues (occurred_on)`, `qc_issues (created_at)`, `qc_handovers (occurred_on)`, and `qc_handovers (created_at)` for the list filters and sorts.

Scope docs: [QC Incoming](application/qc/incoming/README.md), [Goods Issue](application/qc/issue/README.md), [handover](application/qc/handover/README.md), [attachment](application/qc/attachment/README.md).

### Enums

| Enum | Values |
|---|---|
| `QCIncomingStatus` | `AWAITING_RECEIPT`, `QUANTITY_CHECK`, `QUALITY_CHECK`, `INSPECTION_COMPLETED`, `CANCELLED` |
| `QCIncomingCorrectionKind` | `RECEIVE`, `COUNT`, `DECISION` |
| `QCIssueType` | `CONSUMPTION`, `LOAN` |
| `QCIssuePurpose` | `SAMPLING`, `CUSTOMS`, `OTHER` |
| `QCIssueStatus` | `POSTED`, `PARTIALLY_RETURNED`, `RETURNED`, `SETTLED`, `REVERSED` |
| `QCIssueCorrectionKind` | `ISSUE`, `RETURN`, `SETTLEMENT` |
| `QCHandoverStatus` | `DRAFT`, `PENDING_QC_APPROVAL`, `PENDING_RM_APPROVAL`, `APPROVED`, `RECEIVED`, `REJECTED`, `CANCELLED`, `REVERSED` |
| `QCApprovalStage` | `QC`, `RM` |
| `QCApprovalDecision` | `APPROVED`, `REJECTED` |
| `QCAttachmentOwnerType` | `INCOMING`, `ISSUE`, `HANDOVER` |
| `QCAuditEventType` | 24 business event types: `INCOMING_*`, `ISSUE_*`, `HANDOVER_*`, `ATTACHMENT_ADDED`, `ATTACHMENT_DELETED` |

### Models

```mermaid
erDiagram
    PurchaseOrder ||--o{ QCIncoming : arrives_as
    Warehouse ||--o{ QCIncoming : qc_warehouse
    Warehouse ||--o{ QCIncoming : destination
    PurchaseReceipt |o--o| QCIncoming : posted_by_receive
    QCIncoming ||--|{ QCIncomingItem : contains
    PurchaseOrderItem ||--o{ QCIncomingItem : allocated_from
    QCIncomingItem ||--o{ QCLot : received_as
    PurchaseReceiptItem ||--o| QCLot : receipt_of
    QCLot ||--o{ QCCount : counted_by
    QCLot ||--o{ QCDecision : decided_by
    QCIncoming ||--o{ QCIncomingCorrection : corrects
    QCCount ||--o| PurchaseReceiptQuantityCorrection : corrects_coverage
    QCIncomingCorrection ||--o| PurchaseReceiptQuantityCorrection : reverses_coverage
    PurchaseReceiptItem ||--o{ PurchaseReceiptQuantityCorrection : corrected_by
    QCIssue ||--|{ QCIssueItem : contains
    QCLot ||--o{ QCIssueItem : issued_from
    QCIssueItem ||--o{ QCReturn : returned_by
    QCIssueItem ||--o{ QCLoanSettlement : settled_by
    QCIssue ||--o{ QCIssueCorrection : corrects
    QCHandover ||--|{ QCHandoverItem : contains
    QCLot ||--o{ QCHandoverItem : handed_over_from
    QCHandover ||--o{ QCApproval : approved_by
    QCIncoming ||--o{ QCAttachment : owns
    QCIssue ||--o{ QCAttachment : owns
    QCHandover ||--o{ QCAttachment : owns
    QCIncoming ||--o{ QCAuditEvent : logs
    QCIssue ||--o{ QCAuditEvent : logs
    QCHandover ||--o{ QCAuditEvent : logs
```

| Model (table) | Content | Keys and indexes |
|---|---|---|
| `QCIncoming` (`qc_incomings`) | One arrival of one PO and one SJ: QC warehouse, RM destination, `sj_number`, `sj_date`, `status`, `version`, `received_on`, `receipt_id`, cancel fields, creator | `slug`, `incoming_number` (`QCI-YYYYMM-NNNNN`), `receipt_id` unique; `(status, created_at)`, `(qc_warehouse_id, created_at)`, `(destination_warehouse_id, created_at)`, `(po_id, created_at)`, `sj_date`; GIN trigram on `incoming_number` and `sj_number` |
| `QCIncomingItem` (`qc_incoming_items`) | One PO item per Incoming: `sj_qty`, active `allocated_qty`, `received_qty`, UOM snapshot | `unique (incoming_id, po_item_id)`; `po_item_id`, `po_id` |
| `QCLot` (`qc_lots`) | One received row: `supplier_batch`, `receipt_item_id`, `received_qty`, `accepted_qty`, `good_qty`, `hold_qty`, `reject_qty`, `allocated_good_qty`, `issued_permanent_qty`, `loan_outstanding_qty`, `handed_over_qty`, `counted_at`, `version` | `slug`, `lot_code` (`LOT-YYYYMM-NNNNN`), `receipt_item_id` unique; `incoming_id`, `incoming_item_id`, `po_item_id`, `supplier_batch`, `(qc_warehouse_id, rm_id)` |
| `QCCount` (`qc_counts`) | Immutable count: `matches_sj`, `expected_qty`, `previous_qty`, `actual_qty`, `delta_qty`, `reason`, `posting_group_id` (null when delta = 0), `occurred_on` | `(lot_id, created_at)`, `(incoming_id, created_at)` |
| `QCDecision` (`qc_decisions`) | Immutable HOLD → GOOD/REJECT decision with reason and notes | `(lot_id, created_at)`, `(incoming_id, created_at)` |
| `QCIncomingCorrection` (`qc_incoming_corrections`) | Reverses one `RECEIVE` (lot), `COUNT`, or `DECISION` source one time; `RECEIVE` links the legacy-shaped `REVERSAL` receipt item | `lot_id`, `count_id`, `decision_id`, `reversal_receipt_item_id` unique |
| `PurchaseReceiptQuantityCorrection` (`purchase_receipt_quantity_corrections`) | Immutable supplier coverage correction from a count (`count_id`) or its reversal (`incoming_correction_id` + `reversal_of_id`): signed `delta_qty`, `over_receipt_reason`, `occurred_on` | `slug`, `count_id`, `incoming_correction_id`, `reversal_of_id` unique; `po_id`, `po_item_id`, `receipt_item_id` |
| `QCIssue` (`qc_issues`) | Goods Issue: `type`, `purpose`, `purpose_detail`, `status`, `version`, QC warehouse, `occurred_on`, recipient, custodian location, `due_date`, reason, reversal fields | `slug`, `issue_number` (`QCG-YYYYMM-NNNNN`) unique; `(type, status, created_at)`, `(status, created_at)`, `(qc_warehouse_id, created_at)`, `recipient_name`, `due_date`, `occurred_on`, `created_at`; GIN trigram on `issue_number` |
| `QCIssueItem` (`qc_issue_items`) | One lot and source condition: `issued_qty`, `returned_qty`, `settled_qty` | `unique (issue_id, lot_id, source_condition)`; `lot_id` |
| `QCReturn` (`qc_returns`), `QCLoanSettlement` (`qc_loan_settlements`) | Loan return into HOLD (with `posting_group_id`), settlement as consumption (no posting) | `issue_item_id`, `(issue_id, created_at)` |
| `QCIssueCorrection` (`qc_issue_corrections`) | Reverses the issue, one return, or one settlement one time | `return_id`, `settlement_id` unique; partial unique `issue_id WHERE kind = 'ISSUE'` |
| `QCHandover` (`qc_handovers`) | QC → RM handover: `status`, `version`, `revision`, source and destination, `occurred_on`, cancel, surrenderer, receiver, and reversal snapshots, posting groups | `slug`, `handover_number` (`QCH-YYYYMM-NNNNN`), both posting groups unique; `(status, created_at)`, `(source_warehouse_id, created_at)`, `(destination_warehouse_id, created_at)`, `occurred_on`, `created_at`; GIN trigram on `handover_number` |
| `QCHandoverItem` (`qc_handover_items`) | GOOD allocation of one lot | `unique (handover_id, lot_id)`; `lot_id` |
| `QCApproval` (`qc_approvals`) | Immutable decision per revision and stage with actor id, email, and name snapshot | `unique (handover_id, revision, stage)`; `(actor_id, created_at)`, `created_at` |
| `QCAttachment` (`qc_attachments`) | Evidence file metadata of one owner; tombstone delete | `slug`, `file_key` unique; `unique (owner_type, idempotency_key)`, `unique (owner_type, delete_idempotency_key)`; `(incoming_id \| issue_id \| handover_id, deleted_at)` |
| `QCAuditEvent` (`qc_audit_events`) | Immutable business event; the primary event of a mutation keeps `idempotency_scope`, `idempotency_key`, `request_hash`, and the first response in `payload.result` | `slug` unique; `unique (idempotency_scope, idempotency_key)`; owner, `lot_id`, `(source_type, source_id)`, `posting_group_id`, `(actor_id, created_at)` |

### Constraints

- All QC foreign keys use `ON DELETE RESTRICT`. Composite foreign keys keep a lot, its Incoming, PO item, RM, receipt item, and warehouses in one chain. Issue and handover items must use the warehouses of their lots.
- `qc_lots`: `good + hold + reject + issued_permanent + loan_outstanding + handed_over = accepted`; `allocated_good_qty ≤ good_qty`; nonnegative quantities; `received_qty > 0`.
- `qc_incomings`: `qc_warehouse_id <> destination_warehouse_id`; `receipt_id` and `received_on` are set together and are required from `QUANTITY_CHECK`; `received_on ≥ sj_date`; `CANCELLED` needs `cancelled_at` and `cancel_reason`.
- `qc_counts`: `matches_sj` needs `actual_qty = expected_qty`, else a `reason`; `posting_group_id` is null exactly when `delta_qty = 0`.
- `purchase_receipt_quantity_corrections`: `delta_qty <> 0`; exactly one of `count_id` and `incoming_correction_id`; `reversal_of_id` is set exactly with `incoming_correction_id`.
- `qc_decisions`: `good_qty + reject_qty > 0`; `reject_qty > 0` needs a `reason`.
- `qc_issues`: `OTHER` needs `purpose_detail`; `CONSUMPTION` has no `due_date`, has a `reason`, and is `POSTED` or `REVERSED`; `due_date ≥ occurred_on`.
- `qc_handovers`: `source_warehouse_id <> destination_warehouse_id`; receive and reverse fields follow the status.
- `qc_attachments`: `size_bytes BETWEEN 1 AND 52428800`; exactly the owner column of `owner_type`.
- `qc_audit_events`: exactly one owner; scope, key, and hash are set together.

### Supplier coverage

`supplier_received = net receipts + net PurchaseReceiptQuantityCorrection.delta_qty`. `open = max(ordered − cancelled − supplier_received − legacy net missing_qty, 0)`.
QC never writes `missing_qty`. Goods Issue, loans, decisions, and handovers do not change the coverage. The reader is `purchase/internal/purchase.coverage.shared.ts`.
