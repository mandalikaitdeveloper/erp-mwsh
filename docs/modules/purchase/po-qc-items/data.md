# PO and QC on items — Data

Source of truth after the migration: `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/`.
Pattern: [ADR 0029](../../../architecture/0029-item-key-on-legacy-tables.md); precedent: [S3b data](../../forecast/rm-items/data.md).

Status: S4-1 implemented (plan [2026-12-11-item-s4-1-po](../../../plans/2026-12-11-item-s4-1-po.md)); S4-2 planned (plan after S4-1 merges). Migrations:

- **S4-1** `20261214140000_po_qc_item_key` (implemented): the item key and the line unit on the PO line, the item key on the QC chain, and the
  removal of the integration purchase order scopes from stored API keys. Additive for the key chain: no table is
  created, renamed, or dropped, and no PO or QC row is inserted, updated, or deleted.
- **S4-1** `20261214140100_po_line_sku_snapshot_length` (implemented): `rm_code_snapshot` VARCHAR(50) → VARCHAR(100)
  (plan N10, Field meaning below).
- **S4-2** `purchase_receipt_item_stock_link` (planned): the link from a receipt row to an item stock movement.

`raw_materials`, `supplier_materials`, `rm_stocks`, `fg_stocks`, `stock_movements`, and every `po_item_id`-only
table do not change.

## Model

```mermaid
erDiagram
    ITEMS ||--o{ PURCHASE_ORDER_ITEMS : "item_id, item_type (new)"
    UNITS ||--o{ PURCHASE_ORDER_ITEMS : "unit_id (new, line unit)"
    RAW_MATERIALS ||--o{ PURCHASE_ORDER_ITEMS : "rm_id (old rows)"
    PURCHASE_ORDER_ITEMS ||--o{ QC_INCOMING_ITEMS : "(po_item_id, po_id, item_id) new FK"
    QC_INCOMING_ITEMS ||--o{ QC_LOTS : "(incoming_item_id, incoming_id, po_item_id, item_id) new FK"
    PURCHASE_ORDER_ITEMS ||--o{ PO_WORK_ORDER_ALLOCATIONS : "po_item_id (unchanged)"
    RM_WORK_ORDERS ||--o{ PO_WORK_ORDER_ALLOCATIONS : "work_order_id (unchanged)"
    PURCHASE_RECEIPT_ITEMS }o--o| ITEM_STOCK_MOVEMENTS : "item_stock_movement_id (new, S4-2)"
    PURCHASE_ORDER_ITEMS {
        string id PK
        string rm_id "now nullable"
        string item_id "new, nullable"
        string item_type "new, FG or RM"
        int unit_id "new, line unit"
        numeric item_unit_ratio_n "new, frozen"
        numeric item_unit_ratio_d "new, frozen"
        decimal ordered_qty "line unit"
    }
```

## Models

Every re-keyed table gets `item_id VARCHAR(36) NULL`, `item_type "ItemType" NULL`, a composite FK `(item_id, item_type)`
→ `items (id, type)` `ON DELETE RESTRICT ON UPDATE RESTRICT` (history), and two hand-written CHECKs (D13):
`<t>_owner_check` `num_nonnulls(rm_id, item_id) = 1` and `<t>_item_pair_check` `(item_id IS NULL) = (item_type IS NULL)`.
`rm_id` becomes nullable. Existing CHECKs stay. No item type CHECK: the eligibility of BR1 depends on a flag that
can change (`plan_purchase`), so the service owns it.

| Prisma model (table) | New columns | Keys and constraints | Status |
|---|---|---|---|
| `PurchaseOrderItem` (`purchase_order_items`) | `item_id`, `item_type`, `unit_id INT NULL` (FK `units`, Restrict), `item_unit_ratio_n NUMERIC NULL`, `item_unit_ratio_d NUMERIC NULL` (whole numbers, no scale) | CHECK `purchase_order_items_item_unit_check`: `(item_id IS NULL) = (unit_id IS NULL) AND (item_id IS NULL) = (item_unit_ratio_n IS NULL) AND (item_id IS NULL) = (item_unit_ratio_d IS NULL)`; CHECK `purchase_order_items_item_unit_ratio_check`: both NULL, or both > 0 and whole (`= trunc(...)`). New unique `(po_id, item_id, unit_id)` (BR7). On an item row the unit CHECK makes all three columns non-null, so the unique key always applies; an old row has a NULL `item_id` and a NULL `unit_id`, so it never takes part (PostgreSQL treats NULLs as distinct). The request schema refuses a duplicate item and unit in one save with 400 (AC9); the service maps P2002 for a concurrent save. New unique `(id, po_id, item_id)` (FK target of the QC chain). New index `(item_id, po_id)`. The old unique `(po_id, rm_id)` and `(id, po_id, rm_id)` stay for old rows | implemented ([S4-1](../../../plans/2026-12-11-item-s4-1-po.md)) |
| `QCIncomingItem` (`qc_incoming_items`) | `item_id`, `item_type` | New FK `qc_incoming_items_po_item_item_fkey` `(po_item_id, po_id, item_id)` → `purchase_order_items (id, po_id, item_id)` (MATCH SIMPLE: old rows with a NULL `item_id` skip it). New unique `(id, incoming_id, po_item_id, item_id)` (FK target of the lot). The old FK on `rm_id` stays | implemented ([S4-1](../../../plans/2026-12-11-item-s4-1-po.md)) |
| `QCLot` (`qc_lots`) | `item_id`, `item_type` | New FK `qc_lots_incoming_item_item_fkey` `(incoming_item_id, incoming_id, po_item_id, item_id)` → `qc_incoming_items`. New index `(qc_warehouse_id, item_id)`. The old FK on `rm_id` stays | implemented ([S4-1](../../../plans/2026-12-11-item-s4-1-po.md)) |
| `IntegrationClient` (`integration_clients`) | – | Data step: `array_remove` of the three `integration:purchase-order:*:read` scopes from `scopes` (BR19). The only row update of the migration | implemented ([S4-1](../../../plans/2026-12-11-item-s4-1-po.md)) |
| `PurchaseReceiptItem` (`purchase_receipt_items`) | `item_stock_movement_id INT NULL UNIQUE` (FK `item_stock_movements`, Restrict) | CHECK `purchase_receipt_items_movement_one_check`: `num_nonnulls(stock_movement_id, item_stock_movement_id) <= 1` | planned (S4-2) |

## Field meaning

| Field | Meaning |
|---|---|
| `purchase_order_items.unit_id` | The line unit: the item unit, or a unit of the item's conversion at save time (BR6) |
| `purchase_order_items.item_unit_ratio_n`, `item_unit_ratio_d` | The exact item-unit quantity of 1 line unit as a reduced fraction n/d (`Ratio` of `packages/shared/src/lib/unit-ratio.ts`), computed by unit conversion BR5 from the levels as entered (BR2). Written at line insert and at an amend or draft save that changes the line unit; never recomputed otherwise, also not when an editor later changes the conversion (unit conversion BR9 applies to new lines only; design Q2). 1/1 when the line unit is the item unit. Called "the line factor" in the other files |
| `ordered_qty`, `cancelled_qty`, `manual_qty`, `unit_price`, `line_total` | In the line unit (BR6) |
| Item-unit quantity | `qty × n / d`, computed exactly with `Ratio`, not stored. It must be whole for FG items and have at most 2 decimals for RM items (BR15); no rounding step exists. Example: `5000 KG = 150 PACK` gives 100/3 KG per PACK; 1 PACK = 33.333… KG is refused; 3 PACK = 100 KG passes |
| `rm_code_snapshot`, `rm_name_snapshot`, `rm_uom_snapshot` | Column names stay (T5). An item line stores the SKU, the item name, and the line unit name. `rm_code_snapshot` widens from VARCHAR(50) to VARCHAR(100), the length of `items.sku` (migration `20261214140100_po_line_sku_snapshot_length`, 2026-12-14, implemented) |
| QC quantities (`qc_incoming_items`, `qc_lots`, receipt rows, counts, corrections, issue rows) | In the line unit of their PO line (BR9). Postings multiply by the line ratio |
| `qc_incoming_items.destination_kind` | Unchanged meaning: the kind of the destination Warehouse. An FG item line may have `FG` (BR13); an RM item line always `RM` |

## Invariants

| Invariant | Enforced by |
|---|---|
| A PO line, QC incoming item, and QC lot have exactly one owner key | CHECK `<t>_owner_check` |
| A QC incoming item and its lot carry the item of their PO line | Composite FKs of the chain |
| One line per item and unit per PO (BR7) | Unique `(po_id, item_id, unit_id)` |
| Item lines have a unit and a positive whole-number ratio | CHECKs `purchase_order_items_item_unit_check`, `_item_unit_ratio_check` |
| One active PO per item per month (BR11) | Service, under the existing PO domain lock (as for `rm_id`) |
| The line unit changes only without a shipment or receipt (BR24) | Service, under the PO row lock of amend |
| Item stock never negative; FG whole, RM 2 decimals | `postItemStockEntries` (`lib/item-stock-ledger.ts`) |
| A receipt row links at most one movement (old or item) | CHECK `purchase_receipt_items_movement_one_check` |

## Delete strategy

Unchanged: PO lines, QC rows, and receipts are never deleted after posting (S13). A draft line delete stays a hard
delete of the line (as today). The item FK is Restrict. The item permanent delete (`item-trash.service.ts:188-199`)
gets one more check: an item with PO lines answers 409 `ITEM_HAS_PURCHASE` before the FK fails.

## Migration notes

- Rehearse both migrations on a clone of the development database; production is never reset.
- Old rows keep every value; the migration test compares row counts and values before and after (AC3).
- Grep test deletes of `purchase_order_items`, `qc_incoming_items`, and `qc_lots` and the item fixtures for the new
  Restrict FK (L290). Grep `scripts/` and seeds for inserts into these tables (L137).
- The S12 migration script fills `item_id`, `item_type`, `unit_id` (the item unit), and the ratio 1/1 on old
  rows by the map RM barcode = SKU.
