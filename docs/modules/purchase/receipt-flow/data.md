# Purchase — Receipt Flow — Data

Status: planned (design 2026-11-21). Source of truth for columns: `apps/api/prisma/schema.prisma`; this file names fields and invariants only.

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
| `qc_lots` | `destination_warehouse_id` becomes nullable; the composite FK to the incoming stays (Postgres `MATCH SIMPLE` skips a null) | BR7 |
| `purchase_reject_followups` (new) | `id`, `slug`, `po_id`, `po_item_id`, `qc_lot_id`, `qc_decision_id` (unique), `reject_qty` (> 0), `status` (`PENDING` \| `DONE`), `outcome` (`REPLACE` \| `CLOSE_SHORT`, null while pending), `reason`, `decided_by`, `decided_at`, `idempotency_key`, `request_hash`, timestamps | BR6 |
| `purchase_receipt_quantity_corrections` | allow the kind `REJECT_REPLACE` (signed negative quantity) written by a `REPLACE` follow-up | BR6, AC8 |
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

For a `COUNT` incoming the receipt row (kind `RECEIPT`) is written at the count with the counted quantity, not at physical receipt; for a `LEGACY` incoming today's posting stays (BR12).

## Invariants and constraints (D13)

- `qc_incomings.tracking_shipment_id` unique (BR9, AB1).
- `purchase_reject_followups`: `CHECK (reject_qty > 0)`; `CHECK ((status = 'PENDING' AND outcome IS NULL AND decided_at IS NULL) OR (status = 'DONE' AND outcome IS NOT NULL AND decided_at IS NOT NULL AND reason IS NOT NULL))`; unique `qc_decision_id`; unique (`po_id`, `idempotency_key`).
- `qc_incomings.coverage_rule` CHECK in (`LEGACY`, `COUNT`).
- Arrival room never negative after an arrival (service check under the PO row lock, AB2; D14).

## Delete strategy (D11) and immutability (S13, S17)

- A reject follow-up is never deleted or edited after `DONE`; a wrong outcome is fixed by a QC decision correction, which creates a new follow-up.
- Shipments keep their delete rules; a shipment with a linked incoming cannot be deleted or have its items changed.

## Migration (data-preserving, production)

1. Add the new columns and the table; nullable or defaulted first.
2. Backfill `coverage_rule = 'LEGACY'` on every existing `qc_incomings` row; then set the column default to `COUNT` and not null.
3. Relax `destination_warehouse_id` / `destination_kind` to nullable on `qc_incomings` and `qc_lots`.
4. No coverage recomputation, no row deletion, no change to posted receipts, counts, or decisions (Q9).

Rehearse on a clone of production before deploy; deploy with `prisma migrate deploy` only.
