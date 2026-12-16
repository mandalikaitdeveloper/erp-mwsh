# PO and QC on items — Data

Source of truth after the migration: `apps/api/prisma/schema.prisma` and `apps/api/prisma/migrations/`.
Pattern: [ADR 0029](../../../architecture/0029-item-key-on-legacy-tables.md); precedent: [S3b data](../../forecast/rm-items/data.md).

Status: S4-1 implemented (plan [2026-12-11-item-s4-1-po](../../../plans/2026-12-11-item-s4-1-po.md)); S4-2a, S4-2b, and S4-2c implemented (S4-2 complete) (plans [S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md), [S4-2b](../../../plans/2026-12-15-item-s4-2b-qc-warehouse.md), [S4-2c](../../../plans/2026-12-15-item-s4-2c-qc-warehouse-reject.md)). Migrations:

- **S4-1** `20261214140000_po_qc_item_key` (implemented): the item key and the line unit on the PO line, the item key on the QC chain, and the
  removal of the integration purchase order scopes from stored API keys. Additive for the key chain: no table is
  created, renamed, or dropped, and no PO or QC row is inserted, updated, or deleted.
- **S4-1** `20261214140100_po_line_sku_snapshot_length` (implemented): `rm_code_snapshot` VARCHAR(50) → VARCHAR(100)
  (plan N10, Field meaning below).
- **S4-2 M1** `warehouse_main_mark_qc_guard` (implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)), phase P1): the main mark `warehouses.main_kind` and the
  one QC Warehouse guard. Owned by [warehouse supply data](../../warehouse/supply/data.md#main-mark-s4-2); the QC guard
  is in [One QC Warehouse](#one-qc-warehouse-s4-2) below. No row is updated.
- **S4-2 M2** `qc_item_flow_penyerahan` (implemented ([S4-2b](../../../plans/2026-12-15-item-s4-2b-qc-warehouse.md)), phase P2): the receipt link to an item stock movement, the
  `Penyerahan` tables, the per-row posting columns of the goods issue, and the new QC audit event kinds. Replaces the
  name `purchase_receipt_item_stock_link` of the S4-1 plan (N5). No row is updated.
- **S4-2 M2b** `20261215110000_qc_return_posting_nullable` (implemented ([S4-2b](../../../plans/2026-12-15-item-s4-2b-qc-warehouse.md)), phase P2, plan N3): `qc_returns.posting_group_id` drops NOT NULL, because an item LOAN return posts no stock (BR33). One `ALTER COLUMN ... DROP NOT NULL`; old rows keep their value.
- **S4-2 M3** `qc_warehouse_reject_flows` (implemented ([S4-2c](../../../plans/2026-12-15-item-s4-2c-qc-warehouse-reject.md)), phase P4): the REJECT release table, `released_qty` on the
  goods issue lines, and the disposal changes for RM items at the QC Warehouse. Existing rows get the column defaults
  only.

The plan renames M1–M3 after the newest `staging` migration before each PR (L138). `raw_materials`,
`supplier_materials`, `rm_stocks`, `fg_stocks`, `stock_movements`, and every `po_item_id`-only table do not change.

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
| `PurchaseReceiptItem` (`purchase_receipt_items`) | `item_stock_movement_id INT NULL UNIQUE` (FK `item_stock_movements`, Restrict) | CHECK `purchase_receipt_items_movement_one_check`: `num_nonnulls(stock_movement_id, item_stock_movement_id) <= 1`. UNIQUE holds because each receipt row has its own posting group with one movement (see [Posting shape](#posting-shape-s4-2-br32)) | implemented ([S4-2b](../../../plans/2026-12-15-item-s4-2b-qc-warehouse.md), M2) |

## Field meaning

| Field | Meaning |
|---|---|
| `purchase_order_items.unit_id` | The line unit: the item unit, or a unit of the item's conversion at save time (BR6) |
| `purchase_order_items.item_unit_ratio_n`, `item_unit_ratio_d` | The exact item-unit quantity of 1 line unit as a reduced fraction n/d (`Ratio` of `packages/shared/src/lib/unit-ratio.ts`), computed by unit conversion BR5 from the levels as entered (BR2). Written at line insert and at an amend or draft save that changes the line unit; never recomputed otherwise, also not when an editor later changes the conversion (unit conversion BR9 applies to new lines only; design Q2). 1/1 when the line unit is the item unit. Called "the line factor" in the other files |
| `ordered_qty`, `cancelled_qty`, `manual_qty`, `unit_price`, `line_total` | In the line unit (BR6) |
| Item-unit quantity | `qty × n / d`, computed exactly with `Ratio`, not stored. It must be whole for FG items and have at most 2 decimals for RM items (BR15); no rounding step exists. Example: `5000 KG = 150 PACK` gives 100/3 KG per PACK; 1 PACK = 33.333… KG is refused; 3 PACK = 100 KG passes |
| `rm_code_snapshot`, `rm_name_snapshot`, `rm_uom_snapshot` | Column names stay (T5). An item line stores the SKU, the item name, and the line unit name. `rm_code_snapshot` widens from VARCHAR(50) to VARCHAR(100), the length of `items.sku` (migration `20261214140100_po_line_sku_snapshot_length`, 2026-12-14, implemented) |
| QC quantities (`qc_incoming_items`, `qc_lots`, receipt rows, counts, corrections, issue rows) | In the line unit of their PO line (BR9). Postings multiply by the line ratio |
| `qc_incoming_items.destination_kind` | S4-2: the destination type of the item line, `RM` (main RM) or `FG` (main FG). An RM item line is always `RM`; an FG item line is `RM` or `FG` (BR13). `Penyerahan` resolves the type to the current holder of the main mark (BR44) |
| `qc_incoming_items.destination_warehouse_id`, `qc_lots.destination_warehouse_id` | S4-2: history only. The main Warehouse of the type at the shipment save or at `Terima Fisik`. No posting reads it (BR44) |
| `qc_incomings.qc_warehouse_id`, `qc_lots.qc_warehouse_id` | S4-2: the one QC Warehouse (BR35), where `Terima Fisik`, count, decision, goods issue, and the release post (BR14, BR33) |
| `qc_incoming_items.uom_snapshot` | S4-2 item rows: the line unit name at the shipment save (display only). BR16 reads the units by id |
| `qc_lots.good_qty` | S4-2 item lots: the remaining GOOD of BR39. Decision GOOD adds, goods issue and `Penyerahan` subtract, a release adds, and each reversal undoes its event |
| `qc_lots.handed_over_qty` | S4-2 item lots: the quantity of posted `Penyerahan` lines, net of reversals. The column was dormant (`qc.shared.ts:321-327`); `qc_lots_balance_check` already counts it. Old lots keep their value |
| `qc_lots.reject_qty` | S4-2 item lots: decision REJECT plus LOAN returns that are not released. A release moves the quantity to `good_qty` (BR33, BR48) |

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
| S4-2 invariants | See [Invariants (S4-2)](#invariants-s4-2) |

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

## S4-2 model

Status of this section and the sections below: P1 implemented ([S4-2a](../../../plans/2026-12-15-item-s4-2a-warehouse-main.md)); P2 implemented ([S4-2b](../../../plans/2026-12-15-item-s4-2b-qc-warehouse.md)); P4 implemented ([S4-2c](../../../plans/2026-12-15-item-s4-2c-qc-warehouse-reject.md)). Phase per item: P1, P2, or P4 ([flow.md → Delivery](flow.md#delivery-s4-2)).

```mermaid
erDiagram
    WAREHOUSES ||--o{ QC_INCOMINGS : "qc_warehouse_id (the one QC Warehouse, BR35)"
    QC_INCOMINGS ||--o{ QC_PENYERAHAN : "(incoming_id, qc_warehouse_id)"
    QC_PENYERAHAN ||--o{ QC_PENYERAHAN_LINES : "(penyerahan_id, qc_warehouse_id)"
    QC_LOTS ||--o{ QC_PENYERAHAN_LINES : "(lot_id, qc_warehouse_id)"
    WAREHOUSES ||--o{ QC_PENYERAHAN : "destination_warehouse_id (set at submit, BR44)"
    QC_ISSUE_ITEMS ||--o{ QC_ISSUE_RELEASES : "(issue_item_id, issue_id), P4"
    PURCHASE_RECEIPT_ITEMS }o--o| ITEM_STOCK_MOVEMENTS : "item_stock_movement_id"
    QC_PENYERAHAN {
        uuid id PK
        string penyerahan_number "null in DRAFT"
        enum status "DRAFT, POSTED, REVERSED"
        enum destination_kind "RM or FG"
        string destination_warehouse_id "null in DRAFT"
        int version
    }
    QC_PENYERAHAN_LINES {
        uuid id PK
        uuid lot_id
        decimal qty "line unit, null in DRAFT"
        uuid posting_group_id "null in DRAFT"
        uuid reverse_posting_group_id
    }
```

## Penyerahan tables (S4-2)

Decision: new tables `qc_penyerahan` and `qc_penyerahan_lines`; the dormant `qc_handovers` and `qc_handover_items` stay
untouched. Reasons, from the dormant schema (`schema.prisma:3946-4019`, `20261019090000_qc_incoming/migration.sql:931-944`):

| Point | Reuse `qc_handovers` | New tables (chosen) |
|---|---|---|
| States | `QCHandoverStatus` has 8 values for the removed two-step flow; POSTED does not exist. CHECK `qc_handovers_receive_check` needs `received_by_id` and `surrendered_by_id` | `QCPenyerahanStatus` = DRAFT, POSTED, REVERSED (BR40, BR42) |
| Lines | `qc_handover_items` has `fg_id` (Kertas Tester pair) and a required `qty`; no posting group per line | One posting group per line (BR32); `qty` NULL while DRAFT |
| Old rows | Production may hold old RM handovers; every reader needs an extra filter (BR3) | No old row exists |
| Plan of record | The removal plan drops the dormant tables later (`docs/plans/2026-12-14-remove-qc-handover.md` BR7) | That drop stays possible |
| Names | `handover` names mix with the removed keys and screens (AB16) | One term, `penyerahan`, in tables, routes, and keys |

| Prisma model (table) | Columns (not types) | Keys and constraints | Phase |
|---|---|---|---|
| `QCPenyerahan` (`qc_penyerahan`) | `id`, `slug`, `penyerahan_number` (NULL in DRAFT, prefix `QCP`, set at submit), `status` (`QCPenyerahanStatus`), `version`, `incoming_id`, `qc_warehouse_id`, `destination_kind` (`QCDestinationKind`), `destination_warehouse_id` (NULL in DRAFT), `submitted_by`, `submitted_by_id`, `submitted_at`, `reversed_by`, `reversed_by_id`, `reversed_at`, `reverse_reason`, `created_at`, `updated_at` | FK `(incoming_id, qc_warehouse_id)` → `qc_incomings (id, qc_warehouse_id)` (the source is the QC Warehouse of the incoming); FK `destination_warehouse_id` → `warehouses` (Restrict). Unique `penyerahan_number`; unique `(id, qc_warehouse_id)` (target of the line FK). Partial unique `qc_penyerahan_one_draft_key` on `(incoming_id, destination_kind) WHERE status = 'DRAFT'` (BR40). CHECKs: `qc_penyerahan_draft_check` — `(status = 'DRAFT') = (penyerahan_number IS NULL AND destination_warehouse_id IS NULL AND submitted_at IS NULL)`; `qc_penyerahan_submit_check` — `status = 'DRAFT' OR (submitted_by_id IS NOT NULL AND submitted_by IS NOT NULL)`; `qc_penyerahan_reversal_check` — `(status = 'REVERSED') = (reversed_at IS NOT NULL AND reverse_reason IS NOT NULL AND reversed_by_id IS NOT NULL)`; `qc_penyerahan_warehouses_check` — `destination_warehouse_id IS NULL OR destination_warehouse_id <> qc_warehouse_id`; `qc_penyerahan_version_check` — `version > 0`. Indexes: `(status, created_at)`, `(incoming_id)`, `(destination_warehouse_id, created_at)`, `(created_at)`, GIN trigram on `penyerahan_number` | P2 (M2) |
| `QCPenyerahanLine` (`qc_penyerahan_lines`) | `id`, `slug`, `penyerahan_id`, `lot_id`, `qc_warehouse_id`, `qty` (line unit, NULL in DRAFT), `posting_group_id` (NULL in DRAFT), `reverse_posting_group_id`, `created_at`, `updated_at` | FK `(penyerahan_id, qc_warehouse_id)` → `qc_penyerahan (id, qc_warehouse_id)`, `ON DELETE CASCADE` (a DRAFT line is hard-deleted with its DRAFT); FK `(lot_id, qc_warehouse_id)` → `qc_lots (id, qc_warehouse_id)` (Restrict, existing unique). Unique `(penyerahan_id, lot_id)`; unique `posting_group_id`; unique `reverse_posting_group_id`. CHECKs: `qc_penyerahan_lines_qty_check` — `qty IS NULL OR qty > 0`; `qc_penyerahan_lines_posting_check` — `(qty IS NULL) = (posting_group_id IS NULL)`; `qc_penyerahan_lines_reverse_check` — `reverse_posting_group_id IS NULL OR posting_group_id IS NOT NULL`. The line state against its header: deferred constraint trigger `qc_penyerahan_state_guard` ([State guard](#penyerahan-state-guard-s4-2)). Index `(lot_id)` | P2 (M2) |

The line stores no item, unit, or item-unit quantity: the lot carries the item, the PO line carries the unit and the
frozen ratio (BR8). The item-unit quantity is `qty × n / d` at read (rule 1, one fact one place). The DRAFT row stores
the destination type, not a Warehouse; the submit stores the Warehouse it posted to (BR44). A DRAFT has no number, so a
deleted empty DRAFT leaves no gap in the `QCP` numbers.

### Penyerahan state guard (S4-2)

A row CHECK reads one row, so it cannot compare a line with its header or count the lines of a header. The state of
each line must match the state of its header, so M2 adds one deferred constraint trigger. Precedent:
`qc_sampling_standards_default_exists` (`20261210090100_qc_sampling_standard_simplify/migration.sql:284-322`).
Decision: lines keep their own posting columns (one posting group per line, BR32), and the trigger checks them
against the header. Header-owned posting fields do not fit: two lots of one item in one document post at the same
Warehouses and condition, so they cannot share one posting group (the ledger key, Posting shape below).

| Header `status` | Rule that the trigger checks at COMMIT |
|---|---|
| DRAFT | No line has `qty`, `posting_group_id`, or `reverse_posting_group_id` |
| POSTED | At least one line. Every line has `qty` and `posting_group_id`, and no `reverse_posting_group_id` |
| REVERSED | At least one line. Every line has `posting_group_id` and `reverse_posting_group_id` |

- Function `qc_penyerahan_state_check(penyerahan_id)`: it refuses an isolation level other than read committed (L460).
  It takes `pg_advisory_xact_lock(hashtext('qc_penyerahan_state:' || penyerahan_id))` before it reads (L321). Then it
  reads the header and its lines and raises SQLSTATE 23514 with `CONSTRAINT = 'qc_penyerahan_state_guard'` for a
  broken rule. A missing header returns at once (a DRAFT and its lines deleted in one transaction). It waits on no
  row lock while it holds the advisory lock (L460).
- Trigger on `qc_penyerahan`: `AFTER INSERT OR UPDATE OF status`, `DEFERRABLE INITIALLY DEFERRED`, `FOR EACH ROW`;
  `WHEN` the status changed, or the row is new (L236).
- Trigger on `qc_penyerahan_lines`: `AFTER INSERT OR DELETE OR UPDATE OF qty, posting_group_id,
  reverse_posting_group_id`, deferred, `FOR EACH ROW`; it checks the header of `NEW` or `OLD`.
- Delete guard `qc_penyerahan_delete_guard`: a `BEFORE DELETE` row trigger on `qc_penyerahan` refuses a row whose
  status is not DRAFT (D11 below), so the line cascade never removes posted lines.
- Race: a DRAFT line insert by the DRAFT sync and a submit of the same header both queue a check. The advisory lock
  makes the second check wait until the first commits; read committed then shows it the committed state, and it fails.
- Service check first (the trigger is the backstop): the submit (flow.md → Submit, step 7) and the reverse write every
  line and the header in one transaction under the incoming row lock. The DRAFT sync changes only DRAFT documents.
- Tests: the M2 migration test commits each broken state and expects 23514 `qc_penyerahan_state_guard`: a POSTED header
  with a line without `qty`, a POSTED header without lines, a DRAFT header with a posted line, a REVERSED header with a
  line without `reverse_posting_group_id`, and a delete of a POSTED header. A service test runs the DRAFT sync and a
  submit of the same DRAFT in parallel (held-lock race) and expects one of them to fail with no partial write.

### Normalization (S4-2)

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `QCPenyerahan` | `id`; `penyerahan_number`; `(incoming_id, destination_kind)` while DRAFT | The source Warehouse is a FK pair with the incoming; the item, unit, and ratio come from the lot and the PO line; names come from `warehouses` | BCNF |
| `QCPenyerahanLine` | `id`; `(penyerahan_id, lot_id)`; `posting_group_id` | Holds the lot link, the posted quantity, and its posting groups; the item-unit quantity is derived, not stored | BCNF |
| `QCIssueRelease` | `id`; `posting_group_id` | Holds one event of one issue line and its one reversal | BCNF |

### Reference check (S4-2)

| Reference element | Decision | Reason |
|---|---|---|
| `QCHandover` number, `version`, reverse fields (`schema.prisma:3946-3986`) | kept as a pattern | Same document number shape, optimistic version, reversal with reason |
| `QCHandover.revision`, `QCApproval`, `received_*`, `surrendered_*`, `cancel_*` | not taken | One step, no approval, no cancel (BR40) |
| `QCHandoverItem.fg_id` | not taken | An item has no Kertas Tester pair |
| `QCHandoverItem` FK `(lot_id, source_warehouse_id)` → `qc_lots (id, qc_warehouse_id)` | kept | The line source is the lot QC Warehouse |
| `QCLot.allocated_good_qty` (GOOD reserved by an active handover) | not taken | A DRAFT reserves nothing; the submit checks the remaining GOOD under the lot lock (BR39) |
| `ItemStockOutletReturn` reversal fields on the row (S7e) | kept for `QCIssueRelease` | One reversal, whole, with no correction table change |

## Goods issue, release, and audit columns (S4-2)

| Table | Change | Reason | Phase |
|---|---|---|---|
| `qc_issue_items` | `posting_group_id UUID NULL UNIQUE`, `reverse_posting_group_id UUID NULL UNIQUE` | One posting group per issue line (BR32): two lots of one item in one goods issue post GOOD→REJECT at Q twice. Old rows keep NULL; their group stays on the audit event | P2 (M2) |
| `qc_loan_settlements` | `posting_group_id UUID NULL UNIQUE` | An item settlement removes REJECT at Q (BR33). Old rows keep NULL (no stock, QC-13) | P2 (M2) |
| `qc_returns` | `posting_group_id` becomes NULL-able | An item LOAN return posts no stock (BR33). Old rows keep their value | P2 (M2b, `20261215110000_qc_return_posting_nullable`, N3; implemented) |
| `QCAuditEventType` | New values `PENYERAHAN_POSTED`, `PENYERAHAN_REVERSED` (M2); `ISSUE_RELEASED`, `ISSUE_RELEASE_REVERSED` (M3) | BR43. The old `HANDOVER_*` values stay for old rows. Owner of a `Penyerahan` event: `incoming_id`, with `source_type = 'QC_PENYERAHAN'`, `source_id`, and `lot_id`; `qc_audit_events_owner_check` does not change | P2, P4 |
| `qc_issue_items` | `released_qty DECIMAL(18,2) NOT NULL DEFAULT 0`; CHECK `qc_issue_items_release_check` — `released_qty >= 0 AND released_qty <= returned_qty` | BR48 limit: the returned quantity not released yet. The CHECK also refuses a return reversal below the released quantity | P4 (M3) |
| `qc_issue_releases` (new, `QCIssueRelease`) | `id`, `slug`, `issue_id`, `issue_item_id`, `qty`, `reason`, `posting_group_id` (UNIQUE), `occurred_on`, `created_by`, `created_by_id`, `created_at`, `reversed_by`, `reversed_by_id`, `reversed_at`, `reverse_reason`, `reverse_posting_group_id` (UNIQUE) | FK `(issue_item_id, issue_id)` → `qc_issue_items (id, issue_id)` (Restrict). CHECKs: `qty > 0`; `length(btrim(reason)) > 0`; reversal fields all NULL or all set. The reversal sits on the row (one reversal, whole, BR48), as `item_stock_outlet_returns` does; `QCIssueCorrectionKind` and `qc_issue_corrections_source_check` do not change | P4 (M3) |

Decision for BR48: the release "Lepas ke Good" is a goods issue event of the QC module, not an
`item_stock_condition_documents` row. The invariant it guards (returned quantity not released, the lot remaining GOOD)
lives in `qc_issue_items` and `qc_lots`, so the write stays with their owner (D12, A02). Therefore
`item_stock_cd_item_type_check` (FG only) and `item_stock_cd_direction_check` do not change, and REJECT→GOOD stays
refused at STANDARD Warehouses by construction (BR48 last sentence).

## Posting shape (S4-2, BR32)

Decision: **one posting group per QC row.** Each receipt row, count, decision row, correction, goods issue line,
settlement, release, and `Penyerahan` line posts in its own posting group. Within one row, the entries never share a
key of `item_stock_movements_posting_group_id_item_id_warehouse_id_stock_condition_key`
(`schema.prisma:4673`): a receipt row posts one GOOD entry at Q; a decision row posts GOOD−/REJECT+ (two conditions);
a `Penyerahan` line posts GOOD− at Q and GOOD+ at the main Warehouse (two Warehouses). So no action collides, and the stock
history shows one movement per row (BR32, AC39).

| Option | Result | Why not |
|---|---|---|
| One group per action, merged entries per key | One movement for two rows | Breaks BR32 (per-row audit) and the UNIQUE receipt link |
| Widen the ledger key with a row reference | Changes `item_stock_movements` for every module and its replay logic (`item-stock-ledger.ts:741-777`) | Large blast radius for a QC need |
| **One group per row (chosen)** | Many `postItemStockEntries` calls in one transaction, one per row; the QC idempotency stays on the audit event (no ledger idempotency) | – |

Where each group is stored: `purchase_receipt_items.item_stock_movement_id` (receipt and receive-correction rows),
`qc_counts.posting_group_id`, `qc_decisions.posting_group_id` (one value per row, no longer shared),
`qc_incoming_corrections.posting_group_id`, `qc_issue_items.posting_group_id` and `reverse_posting_group_id`,
`qc_loan_settlements.posting_group_id`, `qc_issue_corrections.posting_group_id` (return and settlement reversals),
`qc_issue_releases.posting_group_id` and `reverse_posting_group_id`, `qc_penyerahan_lines.posting_group_id` and
`reverse_posting_group_id`. The audit event of each row keeps the group too.

## Lot buckets on item lots (S4-2)

`qc_lots_balance_check` (`good + hold + reject + issued_permanent + loan_outstanding + handed_over = accepted`) does not
change. The item flow moves the buckets as below; the stock column shows the item ledger entries at Q (BR14, BR33).

| Event | Lot buckets | Item stock at Q |
|---|---|---|
| `Terima Fisik` | `hold` = received | GOOD + |
| Count delta | `hold` ± | GOOD ± |
| Decision | `hold` − (g + r), `good` + g, `reject` + r | GOOD − r, REJECT + r |
| Goods issue (CONSUMPTION / LOAN) | `good` −, `issued_permanent` + / `loan_outstanding` + | GOOD −, REJECT + |
| LOAN return | `loan_outstanding` −, `reject` + | none |
| LOAN settlement | `loan_outstanding` −, `issued_permanent` + | REJECT − |
| Release (P4) | `reject` −, `good` +; issue line `released_qty` + | REJECT −, GOOD + |
| `Penyerahan` submit | `good` −, `handed_over` + | GOOD − at Q, GOOD + at the main Warehouse |
| Each reversal | the opposite of its event | the opposite entries |

An opname, a disposal, or a REJECT movement at Q changes the item balance, never a lot (BR49, weak point 14).

## One QC Warehouse (S4-2)

| Item | Decision | Phase |
|---|---|---|
| Constraint | Partial unique `warehouses_one_qc_incoming_key` on `(stock_role) WHERE stock_role = 'QC_INCOMING'`, live and trashed rows (BR35), after `warehouses_one_in_transit_key` (`schema.prisma:932`). The service maps its P2002 to 409 `WAREHOUSE_QC_INCOMING_EXISTS` | P1 (M1) |
| Pre-check in M1 | A `DO` block counts the QC_INCOMING rows before the index. More than one: `RAISE EXCEPTION` with the slugs, and the migration stops. It never changes a role or a row | P1 (M1) |
| Production-data risk | Production may hold two QC Warehouses, or one live and one in Trash (README weak point 16). Then M1 stops. The owner decides which row leaves the role; a row with stock history cannot change its role, so the fix can need an S12 data step. Check before the deploy: `SELECT slug, deleted_at FROM warehouses WHERE stock_role = 'QC_INCOMING'` returns at most one row | rollout ([flow.md → Rollout](flow.md#rollout-s4-2)) |
| CHECK `warehouses_qc_incoming_type_check` | Unchanged (BR36) | – |
| Arrival | `resolveArrivalQcWarehouse` (`incoming-arrival.shared.ts:125-142`) reads the one QC_INCOMING row without the name order; a missing or trashed row refuses the shipment save with 404 `QC_DOCUMENT_NOT_FOUND` "Gudang QC tidak ditemukan" (existing text). At `Terima Fisik`, the item ledger refuses a trashed Q with 400 `STOCK_LOCATION_INVALID` (`item-stock-ledger.ts:497-500`) | P2 |

## Disposal of RM items at the QC Warehouse (S4-2, P4)

Grep result (L261): `item_stock_dpl_item_type_check` (`item_type = 'FG'`), `item_stock_dpl_qty_check`
(`qty > 0 AND qty = trunc(qty)`), and `item_stock_dpl_reserved_check` (whole `reserved_qty`)
(`20261205100100_item_stock_s7e_documents/migration.sql:276-278`).

| Change (M3) | New rule |
|---|---|
| `item_stock_disposals.item_type ItemType NOT NULL DEFAULT 'FG'` | The type of the document; existing rows are FG. Unique `(id, item_type)` as an FK target |
| FK of `item_stock_disposal_lines` | `(disposal_id, item_type)` → `item_stock_disposals (id, item_type)`, `ON DELETE CASCADE`, replaces the FK on `disposal_id`. Validate the composite relation in a scratch Prisma schema first (L394) |
| Drop `item_stock_dpl_item_type_check` | The composite FK pins the line type to the document type |
| Replace `item_stock_dpl_qty_check` | `qty > 0 AND (item_type = 'RM' OR qty = trunc(qty))` (the column scale keeps RM at 2 decimals) |
| Replace `item_stock_dpl_reserved_check` | `reserved_qty >= 0 AND reserved_qty <= qty AND (item_type = 'RM' OR reserved_qty = trunc(reserved_qty))` |
| Service rule (no CHECK can read the Warehouse role) | An RM disposal needs the QC Warehouse; an FG disposal takes a STANDARD or the QC Warehouse (BR47, item-stock Follow-up 7) |
| Ledger rule | `assertLiveTargets` and `changeItemStockReservations` (`item-stock-ledger.ts:476-520`) accept a REJECT reservation at a QC_INCOMING Warehouse. Any GOOD reservation there stays refused, so a transfer still cannot book Q (BR50) |

The condition document CHECKs do not change (decision above). The opname tables do not change: BR49 is a service rule
(plan and count accept QC_INCOMING; the count snapshot at Q lists items with a non-zero balance in any condition).

## Prisma relations of the QC chain (S4-2, P2)

`QCIncomingItem.po_item` and `QCLot.incoming_item` follow the RM key, so they are null on item rows
(`schema.prisma:3555-3557,3611-3613`). Decision: rename the relation fields in `schema.prisma` only. No SQL changes:
the relation names and the FK map names stay. Implemented by plan S4-2b T39 (commit `0043712ed`): the items take the short names, and the RM key takes the `*_rm` names.

| Model | Today | After |
|---|---|---|
| `QCIncomingItem` | `po_item` (RM key), `po_item_by_item` (item key) | `po_item_rm`, `po_item` |
| `QCLot` | `incoming_item` (RM key), `incoming_item_by_item` (item key) | `incoming_item_rm`, `incoming_item` |
| `PurchaseOrderItem`, `QCIncomingItem` back relations | `…_by_item` | renamed to match |

Every reader of the old field names then fails the type check, so each one moves to the item path or to an explicit
legacy name (`incoming.service.ts:226-235,690`, `qc.shared.ts:415-419`, `tracking.service.ts:168,1353`,
`tracking.shared.ts:409,461`).

## Invariants (S4-2)

| Invariant | Enforced by | Phase |
|---|---|---|
| At most one QC Warehouse (BR35) | Partial unique `warehouses_one_qc_incoming_key` | P1 |
| One main Warehouse per type, one type per Warehouse, holder live STANDARD with the type (supply BR9, BR13) | `warehouses_one_main_per_kind_key`, CHECK `warehouses_main_kind_check` ([supply data](../../warehouse/supply/data.md#main-mark-s4-2)) | P1 |
| One open DRAFT per QC incoming and destination type (BR40) | Partial unique `qc_penyerahan_one_draft_key` | P2 |
| A `Penyerahan` source is the QC Warehouse of its incoming and of each lot | FKs `(incoming_id, qc_warehouse_id)`, `(penyerahan_id, qc_warehouse_id)`, `(lot_id, qc_warehouse_id)` | P2 |
| A DRAFT header has no number, Warehouse, or submitter; a line has a quantity exactly when it has a posting group | CHECKs `qc_penyerahan_draft_check`, `qc_penyerahan_submit_check`, `qc_penyerahan_lines_posting_check`, `qc_penyerahan_lines_reverse_check` | P2 |
| Each line state matches its header (DRAFT: no posting; POSTED: posted, not reversed; REVERSED: posted and reversed); a POSTED or REVERSED header has at least one line | Deferred constraint trigger `qc_penyerahan_state_guard` ([State guard](#penyerahan-state-guard-s4-2)); the submit and reverse write the header and all lines in one transaction under the incoming lock | P2 |
| A POSTED or REVERSED `Penyerahan` is never deleted (D11) | Trigger `qc_penyerahan_delete_guard` | P2 |
| A `Penyerahan` and a release reverse once, whole (BR42, BR48) | Status CHECK + one `reverse_posting_group_id` per line or row; the service checks status under the incoming lock | P2, P4 |
| A line takes at most the remaining GOOD of its lot (BR39) | `qc_lots_quantity_check` (`good_qty >= 0`) after the bucket update under the lot lock | P2 |
| One posting group per row (BR32) | UNIQUE `posting_group_id` columns above; the ledger key | P2 |
| A release takes at most the returned quantity not released (BR48) | CHECK `qc_issue_items_release_check` | P4 |
| Item stock never negative; a REJECT reservation at Q only for a disposal | `postItemStockEntries`, `changeItemStockReservations` | P2, P4 |

The flag that scopes each new invariant to new rows (L223): `item_id IS NOT NULL` on the lot. The new tables hold item
rows only (the service refuses a lot without `item_id`); the new columns on old tables are NULL or 0 on old rows.

## Delete strategy (S4-2, D11)

| Model | Strategy | Reason |
|---|---|---|
| `QCPenyerahan` DRAFT | Hard delete by the system when its last line goes (remaining GOOD 0); lines cascade | A DRAFT posts nothing and has no number |
| `QCPenyerahan` POSTED, REVERSED | Never deleted (trigger `qc_penyerahan_delete_guard`); reversed once by status (BR42) | Posted stock record (S13) |
| `QCPenyerahanLine` of a DRAFT | Hard delete when its lot has no remaining GOOD, or when the submit leaves it out (the next DRAFT gets the lot again) | Not posted |
| `QCIssueRelease` | Never deleted; reversed by its row fields | Posted stock record |
| `ItemStockDisposal` | Unchanged (S7e) | – |

## Migration notes (S4-2)

- L137 grep: 58 test fixtures in 15 files create QC_INCOMING Warehouses; several create two in one test
  (`warehouse.service.test.ts` 10, `warehouse.supply.service.test.ts` 4, `incoming.direct-destination.test.ts` 4,
  `inventory/rm/stock/stock.service.test.ts` 4). M1 breaks them. The plan adds one fixture helper that reuses the QC
  Warehouse. No seed or script creates one (`apps/api/prisma/seed*`, `apps/api/scripts`, `scripts`: no hit).
- L290 grep: `resetDatabase()` (`apps/api/src/test/setup.ts:33-34,169-199`) must delete `qc_penyerahan_lines`,
  `qc_penyerahan`, and `qc_issue_releases` before `qc_lots`, `qc_issues`, `qc_incomings`, and `warehouses`, and clear
  `purchase_receipt_items.item_stock_movement_id` rows before `item_stock_movements`.
- Rollout note (plan S4-2b T32): the QC result responses now require the item fields. A QC idempotent replay of a result stored before the deploy fails the new response parse. Old rows are 404 by BR3, and the keys live per dialog open, so no user meets this case. No data fix is needed.
- L238: the item ledger has no month (ADR 0023), so the QC Warehouse and the main Warehouses need no monthly balance row.
- M1 and M2 add columns, tables, and constraints only. M3 adds `item_stock_disposals.item_type` with a default (no
  `UPDATE` statement) and swaps three CHECKs. Rehearse each on a clone of the development database (memory: production
  database never reset).
- Migration tests: M1 refuses a second QC_INCOMING row and leaves every Warehouse column unchanged (supply AC24); M2
  keeps every receipt, QC, and issue row, and refuses the broken `Penyerahan` states of the state guard above; M3 keeps
  every disposal as FG.
