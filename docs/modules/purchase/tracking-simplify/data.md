# Purchase — PO Tracking simplify (PU4) — Data

Status: designed (DESIGN review pending). Rules: [README](README.md). Existing records:
[tracking data](../tracking/data.md), [shipment-arrival data](../shipment-arrival/data.md).

## Relations

```mermaid
erDiagram
  PurchaseOrder ||--o| PurchaseTrackingPoEta : "first and latest PO ETA (new)"
  PurchaseOrder ||--o{ PurchaseTrackingChange : "journal (target PO_ETA added)"
  PurchaseOrder ||--o{ PurchaseOrderChange : "AMENDED rows (read only)"
  PurchaseOrder ||--o{ PurchaseTrackingShipment : ships
  PurchaseTrackingShipment ||--o| QCIncoming : "arrival (read only)"
  QCIncoming ||--o{ QCAttachment : "Packing List files (read only)"
  PurchaseOrderItem ||--o{ QCLot : "lots (read only)"
  PurchaseOrder ||--o{ PurchaseRejectFollowup : "follow-ups (read only)"
```

## Approach

Design choice D2 (README → Clarifications). Where the first ETA (BR7, BR19) and the PO ETA revision
(BR8, BR22) live:

| Option | Cost | Risk | Reversible |
|---|---|---|---|
| A. New table `purchase_tracking_po_etas`, one row per PO, owned by tracking. A helper in `purchase/internal/` creates the row in the transaction of the first PO ETA: the `ORDERED` transition, the first amend ETA, or the first tracking set. The amend and the tracking revision update `eta_date` through the same helper. | One table, one helper, two call sites outside tracking (approval, amend), one backfill | Low: the amend and approval call one helper in their own transaction; a missing call leaves no row, and the read falls back to the PO ETA | Yes: drop the table and the target value |
| B. Column `initial_expected_delivery_date` on `purchase_orders` set at `ORDERED`, plus a tracking table for revisions. | Two places for one concept; the PO table changes | The first set after a null PO ETA needs a second writer of the PO column (L216) | Partly |
| C. No storage: derive the first and latest ETA from the journals on each read. | No migration | The list reads journals for every row; BR19 says "stores" | Yes |

Recommendation: A. It keeps one writer per field: the amend writes `expected_delivery_date` (BR20),
the helper writes the ETA row, the tracking command writes only the ETA row.

## Records

| Record | Owns | Invariants and DB constraints |
|---|---|---|
| `PurchaseTrackingPoEta` (`purchase_tracking_po_etas`, new) | `po_id` (PK, FK `purchase_orders.id` `ON DELETE RESTRICT`), `initial_eta_date` date NOT NULL, `eta_date` date NOT NULL (latest PO ETA), `version` int NOT NULL default 1, `updated_by` varchar(100), `created_at`, `updated_at` | CHECK `purchase_tracking_po_etas_version_check` (`version >= 1`). Trigger `purchase_tracking_po_etas_initial_frozen` (BEFORE UPDATE): refuses a change of `initial_eta_date` (BR7, AB1). One row per PO by the PK. |
| `PurchaseTrackingChange` (existing) | Journal row of each `PUT /:poSlug/eta` | Target `PO_ETA` (new value), operation `SET` (first set) or `UPDATE`; `target_id` = the PO id; `before` `{ eta_date }` or null, `after` `{ eta_date }`, `reason`. Append only (D11, S17). Unique `(po_id, actor_id, idempotency_key)` (existing). |
| `PurchaseTrackingShipment` (existing) | `reference` = `No. Referensi / BL` | No schema change. varchar(100), optional (BR13). The `eta_date = shipped_on + transit_days` CHECK stays (termin-tracking BR26). |
| `QCLot`, `QCAttachment`, `QCIncoming`, `PurchaseRejectFollowup`, coverage rows, `PurchaseOrderChange` | QC, coverage, and amend facts | Read only (BR16). No new column, no new constraint. |

No new enum in Prisma: target and operation are varchar columns with SQL CHECKs. The shared contract
adds the string constants `PURCHASE_TRACKING_PO_STATUS`, `PURCHASE_TRACKING_INDICATOR`,
`PURCHASE_TRACKING_NEXT_ACTION`, `PURCHASE_TRACKING_ETA_HISTORY_KIND`, and the value `PO_ETA` in
`PURCHASE_TRACKING_CHANGE_TARGET`.

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `PurchaseTrackingPoEta` (`purchase_tracking_po_etas`) | `po_id` | Every column depends on the PO only. `initial_eta_date` is a stored fact, not derived: the read cannot rebuild it after a later amend without the journal (BR19). `eta_date` is the latest PO ETA; it equals `expected_delivery_date` after an amend and differs after a tracking revision (BR20), so it is not a copy of a PO column. `version` is the optimistic lock | BCNF |

No other schema was a reference; no Reference check section.

## Writers of the ETA row

| Writer | When | Effect |
|---|---|---|
| Approval (`purchase/po/approval/approval.service.ts:84`, the only `ORDERED` writer) | The `ORDERED` transition, when `expected_delivery_date` is not null | Insert `initial_eta_date = eta_date = expected_delivery_date`, `ON CONFLICT (po_id) DO NOTHING` |
| PO amend (`amend.service.ts:474-476`) | An amend that changes `expected_delivery_date` to a non-null value | Upsert: no row → insert with `initial_eta_date = eta_date = new value`; a row → `eta_date = new value`, `version + 1` (BR21) |
| Tracking `PUT /:poSlug/eta` | BR22 states only | No row → insert with `initial_eta_date = eta_date = sent value` (first set, no reason, BR19); a row → `eta_date = sent value`, `version + 1` (guarded `WHERE version = expected_version`) |

All three call one helper, `purchase/internal/purchase-order-eta.shared.ts`, inside the caller's
transaction. `src/lib/` is not used: the helper needs Purchase tables (A08). The amend and the PO
revision of PU3 must call it for every change of `expected_delivery_date` (README → Dependencies).

## Read calculations

All in Asia/Jakarta calendar days (`jakartaDay`). Decimal arithmetic per unit (tracking BR8).

- **Latest PO ETA** = the row `eta_date`; no row → `expected_delivery_date`.
- **First ETA** = the row `initial_eta_date`; no row → `expected_delivery_date` (a PO that never had
  an ETA shows "-").
- **Belum dikirim** per item = max(net ordered − confirmed shipped, 0) (existing
  `remaining_to_ship_qty`). **Dalam perjalanan** = sum of shipment item quantities of shipped
  shipments with `arrived_on` null. **Diterima** = coverage `supplier_received_qty`. **Outstanding** =
  coverage `open_qty` (BR14).
- **Latest ETA** (BR23) = min(ETA of open shipments, latest PO ETA when Belum dikirim of the PO > 0).
  Null when no value exists.
- **QC** per item (BR15), lots of incomings that are not cancelled: `undecided_qty` = sum `hold_qty`
  where `quality_status` is null; `hold_qty` = sum `hold_qty` where `quality_status = 'HOLD'`;
  `good_qty` = sum `good_qty`; `reject_qty` = sum `reject_qty`; `good_shortfall_qty` = max(net
  ordered − `good_qty`, 0). [Likely] the incoming filter equals the filter of the coverage reader
  (`coverage.ts:211-240`); the plan reuses that filter.
- **Selesai** (BR3) = PO `RECEIVED` AND NOT EXISTS a lot of the PO with `hold_qty > 0` AND NOT EXISTS
  a `PENDING` follow-up of the PO. Indexes exist: `qc_lots(po_item_id)`,
  `purchase_reject_followups(po_id, status)`.
- **Tracking status** (BR2): one SQL `CASE` in the order of BR2. `WAITING_SHIPMENT` = some batch
  finished quantity of an item above its confirmed shipped quantity (`finished_qty` of the
  production batches, tracking 2026-12-14).
- **Indicators** (BR6): `OVERDUE` latest ETA < today; `UPCOMING_ETA` 0 ≤ latest ETA − today ≤ 7;
  `MISSING_PACKING_LIST` some shipment with `arrived_on` null and no active `PACKING_LIST` attachment on
  its incoming (or no incoming); `PENDING_QC` some `undecided_qty` > 0; `DELIVERY_ISSUE` some item flag
  `SHORTAGE` or `SURPLUS_OVER_TOLERANCE` (existing `quantity_flags`) or a `PENDING` follow-up;
  `ON_SCHEDULE` a latest ETA exists and neither of the first two holds.
- **List and cards**: one raw SQL statement (tagged template, `Prisma.sql`) with CTEs over the scoped
  POs computes the status, latest ETA, and indicators, then filters, counts, and pages (D09: no
  per-row query; no N+1). The page rows then load their totals with the existing batched reads.

## Delete strategy

| Record | Strategy | Reason |
|---|---|---|
| `purchase_tracking_po_etas` | never deleted; no delete endpoint | First ETA is an audit fact (AB1); FK `RESTRICT` keeps the PO |
| `purchase_tracking_changes` | append only (existing) | D11, S17 |
| Packing List files | existing soft delete of `qc_attachments` (`deleted_at`) before `Terima Fisik`; the change history keeps the old file (BR12) | shipment-arrival BR7 |

## Migration shape

One migration, `<timestamp>_tracking_po_eta`, `migrate deploy` only. The production DB is never
reset; the migration adds and fills, it never rewrites an existing row.

1. Create `purchase_tracking_po_etas` with the PK, FK, CHECK, and the trigger.
2. Backfill, data-preserving: insert one row per PO with status `ORDERED`, `PARTIALLY_RECEIVED`,
   `RECEIVED`, or `CANCELLED` and a non-null first ETA:
   - `initial_eta_date` = `before.expected_delivery_date` of the oldest `purchase_order_changes` row
     of type `AMENDED` whose before and after ETA differ, when that value is not null; else the
     `after` value of that row; else the current `expected_delivery_date` (BR19).
   - `eta_date` = the current `expected_delivery_date`, else `initial_eta_date`.
   - `updated_by` = `'system:migration'`. `INSERT ... SELECT ... ON CONFLICT (po_id) DO NOTHING`,
     so a second run adds nothing.
3. Widen the target CHECK (L546, L261): drop and add `purchase_tracking_changes_target_valid` with
   `('PRODUCTION', 'SHIPMENT', 'REMARK', 'PRODUCTION_BATCH', 'PO_ETA')`. Today's set is in
   `20261214130000_tracking_production_batches/migration.sql:76`. `PO_ETA` (6 characters) fits
   varchar(20).
4. The operation CHECK does not widen: `SET` and `UPDATE` exist
   (`20261214130000_tracking_production_batches/migration.sql:78`).
5. Replace the body of the function `qc_arrival_delivery_note_document_check` with
   `CREATE OR REPLACE FUNCTION`. Migration `20261221100200_qc_delivery_note_names/migration.sql`
   renamed it from `qc_arrival_sj_document_check` (`:48`), wrote its current body (`:50`), and renamed
   the Surat Jalan type to `DELIVERY_NOTE` (`:14`). Grep again for a newer version before writing
   (L261). Keep its three constraint triggers as they are: `qc_arrival_delivery_note_document_incoming_insert`,
   `qc_arrival_delivery_note_document_incoming_update`, and `qc_arrival_delivery_note_document_attachment`
   (`:128-152`). `CREATE OR REPLACE` keeps the function oid, so the triggers need no drop or create.
   One branch is added, in the `qc_attachments` path only: when the incoming
   has `tracking_shipment_id` set, its status is `AWAITING_RECEIPT`, and the removed or changed row
   (`OLD`) is a `PACKING_LIST`, another active `PACKING_LIST` must remain (BR11, D13). Every other path
   keeps the present rule. The branch fires only on a Packing List removal, so no existing row is
   checked again and legacy SJ-only shipments stay valid.

6. Add the index `purchase_tracking_shipments_reference_trgm_idx`: GIN `gin_trgm_ops` on `reference`,
   partial `WHERE reference IS NOT NULL` (S22: an index for every free-text search). The PO list search
   (BR13) and the PO Delivery search use it. `pg_trgm` exists (for example
   `20261204045617_paged_list_indexes`). Mirror it in `schema.prisma` as other trigram indexes do.

No other CHECK or trigger changes. Checked: the shipment CHECKs
(`20261211190000_tracking_days/migration.sql:30-32`) stay.

D13 exception (README → SOP decisions): the save rule of BR10 ("at least one Packing List before
`Terima Fisik`") is a service check plus the existing trigger floor ("Surat Jalan or Packing List").
A DB rule on `qc_incomings` would refuse every write to a legacy SJ-only incoming before its next
tracking edit (BR11), also writes of other modules.

Migration test `apps/api/src/test/migration/tracking-po-eta.migration.test.ts`: a PO without an
`AMENDED` row, a PO with an ETA-changing `AMENDED` row (AC28), a PO with a null ETA (no row), a draft
PO (no row), a second run (no new row), the frozen trigger, the widened target CHECK, and the new
trigger branch (a Packing List delete refused; a legacy SJ-only incoming still updatable).
Rehearse on a fresh production dump before release (production DB rule).
