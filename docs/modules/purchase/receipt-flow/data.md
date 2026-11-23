# Purchase — Receipt Flow — Data

Status: implemented ([plan](../../../plans/2026-11-21-purchase-receipt-flow.md), design 2026-11-21). Source of truth for columns: `apps/api/prisma/schema.prisma`; this file names fields and invariants only.

## Changes

```mermaid
erDiagram
  purchase_orders ||--o{ purchase_tracking_shipments : has
  purchase_tracking_shipments ||--o| qc_incomings : "arrival (0..1)"
  qc_incomings ||--o{ qc_lots : has
  qc_lots ||--o{ qc_decisions : has
  qc_decisions ||--o| purchase_reject_followups : "REJECT (0..1)"
  purchase_order_items ||--o{ purchase_reject_followups : for
```

| Table | Change | Rule |
|---|---|---|
| `qc_incomings` | add `tracking_shipment_id` (nullable, unique, FK to `purchase_tracking_shipments`) | BR1, BR2, BR9: one arrival per shipment; null for pre-release incomings |
| `qc_incomings` | add `coverage_rule` (`LEGACY` \| `COUNT`, not null); the migration sets `LEGACY` on every existing row, new rows get `COUNT` | BR3, BR4, BR12 |
| `qc_incomings` | `destination_warehouse_id` and `destination_kind` become nullable | BR7: a new arrival has no destination |
| `qc_lots` | `destination_warehouse_id` becomes nullable; the FK to the incoming moves to (`incoming_id`, `qc_warehouse_id`) on a new unique of `qc_incomings`, because Postgres `MATCH SIMPLE` would skip the whole FK on a null destination; the lot destination stays as history (plan N6) | BR7 |
| `purchase_reject_followups` (new) | `id`, `slug`, `po_id`, `po_item_id`, `qc_lot_id`, `qc_decision_id` (unique), `reject_qty` (> 0), `status` (`PENDING` \| `DONE` \| `VOIDED`), `outcome` (`REPLACE` \| `CLOSE_SHORT`, null while pending), `reason`, `decided_by`, `decided_at`, `voided_by`, `voided_at`, `voided_by_correction_id` (nullable FK to `qc_incoming_corrections`, `apps/api/prisma/schema.prisma:2749`), `idempotency_key`, `request_hash`, timestamps | BR6, BR16 |
| `purchase_receipt_quantity_corrections` | add `source_kind` (`COUNT` \| `REJECT_REPLACE` \| `REJECT_REPLACE_REVERSAL`, not null; the migration sets `COUNT` on every existing row) and `reject_followup_id` (nullable FK to `purchase_reject_followups`) | BR6, AC8; today the model has no kind column (`apps/api/prisma/schema.prisma:2780-2800`) |
| `qc_handover_items` | the FK to the lot moves from (`lot_id`, `source_warehouse_id`, `destination_warehouse_id`) to (`lot_id`, `source_warehouse_id`); the FK to the handover keeps the destination, so an item still goes where its handover goes, while QC may pick another warehouse than the lot's stored destination (plan N6) | BR7, Q9 |
| `purchase_orders` | `destination_warehouse_id` stays (nullable, read-only for old POs); no new write | BR7, Q9 |
| `purchase_tracking_shipments` | no column change; `arrived_on` set by the arrival command; items lock while a linked incoming exists | BR13, D1 |

## Quantities (one coverage source, BR15)

| Name | Definition | Source |
|---|---|---|
| Dikirim (`shipped_qty`) | Σ shipment item quantity where `shipped_on` is set | `purchase_tracking_shipment_items` |
| Dalam QC (`in_qc_qty`) | Σ lot quantity physically received and still in HOLD (A1) | `qc_lots.hold_qty` of the PO item |
| Diterima (`received_qty`) | net receipts + net count corrections − REJECT_REPLACE quantity (A2) | existing coverage SQL (`purchase.coverage.shared.ts:21-53`) plus the new kind |
| Open (`open_qty`) | max(ordered − cancelled − Diterima − legacy missing, 0) | `purchase.coverage.utils.ts:29-35` |
| Arrival room | Open − active arrival allocations − Σ received but not counted of `COUNT` lots (BR5) | coverage SQL + `qc_lots` |

For a `COUNT` incoming the physical receipt still writes the receipt item that the lot needs, but coverage excludes it; the count posts the counted quantity as a `purchase_receipt_quantity_corrections` row (`source_kind = COUNT`, `count_id` set), a recount posts the difference, and a count correction reverses it. Since [qc/count-decision-ux](../../qc/count-decision-ux/api.md) (2026-11-23), the API refuses a recount of a lot with an active count; a changed count is a count correction followed by a new first count, so new data holds at most one active count per lot. A receipt item cannot carry the count (no count link, and a zero quantity fails its CHECK). For a `LEGACY` incoming today's posting stays (BR12).

## Normalization

| Model (table) | Determinants | Check | Form |
|---|---|---|---|
| `purchase_reject_followups` | `id` → all; `qc_decision_id` → all (one follow-up per REJECT decision) | `po_id` and `po_item_id` are derivable from the lot and stored as the scope keys of the PO lock and the category check; `reject_qty` is copied from the decision because the decision is immutable | 3NF; the two copies are immutable facts, not caches |

## Reference check

| Reference element | Decision | Reason |
|---|---|---|
| `PurchaseReceiptQuantityCorrection` (`apps/api/prisma/schema.prisma:2780-2800`) | changed | the REPLACE outcome reuses the existing coverage source instead of a new movement table |
| `QCDecision` (`schema.prisma:2724-2746`) | kept | immutable; the follow-up points to it |
| `PurchaseTrackingShipment` (`schema.prisma:1807-1830`) | kept | the link lives on `qc_incomings`, so a shipment row needs no change |

## Invariants and constraints (D13)

- `qc_incomings.tracking_shipment_id` unique (BR9, AB1).
- `purchase_reject_followups`: `CHECK (reject_qty > 0)`; a status CHECK — `PENDING` has no outcome and no decision fields, `DONE` has outcome, reason, `decided_by`, `decided_at`, `VOIDED` has `voided_by`, `voided_at`, and `voided_by_correction_id`; unique `qc_decision_id`; unique (`po_id`, `idempotency_key`).
- `purchase_receipt_quantity_corrections`: at most one `REJECT_REPLACE` and one `REJECT_REPLACE_REVERSAL` row per `reject_followup_id` (partial unique indexes); `reject_followup_id` is set exactly when `source_kind` is a REJECT kind (CHECK).
- `qc_incomings.coverage_rule` CHECK in (`LEGACY`, `COUNT`).
- Arrival room never negative after an arrival (service check under the PO row lock, AB2; D14).

## Delete strategy (D11) and immutability (S13, S17)

- A reject follow-up is never deleted; after `DONE` only the move to `VOIDED` by a QC decision correction is allowed ([flow.md](flow.md#reject-follow-up)).
- Shipments keep their delete rules; a shipment with a linked incoming cannot be deleted or have its items changed.

## Migration (data-preserving, production)

1. Add the new columns and the table; nullable or defaulted first.
2. Backfill `coverage_rule = 'LEGACY'` on every existing `qc_incomings` row; then set the column default to `COUNT` and not null.
3. In a second migration (plan N6): relax `destination_warehouse_id` / `destination_kind` to nullable on `qc_incomings` and `qc_lots`, and move the lot FK to (`incoming_id`, `qc_warehouse_id`).
4. No coverage recomputation, no row deletion, no change to posted receipts, counts, or decisions (Q9).

Rehearse on a clone of production before deploy; deploy with `prisma migrate deploy` only.
