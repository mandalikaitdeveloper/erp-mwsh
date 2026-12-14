# Purchase — Receipt Flow — Flow

Status: implemented ([plan](../../../plans/2026-11-21-purchase-receipt-flow.md), design 2026-11-21).

## Delivery lifecycle (one record)

```mermaid
stateDiagram-v2
  [*] --> Planned: shipment created (no ship date)
  Planned --> Shipped: ship date set
  Planned --> Arrived: Tandai Tiba (ship date := arrival date)
  Shipped --> Arrived: Tandai Tiba
  Arrived --> Shipped: QC cancels the incoming before receipt
  state Arrived {
    [*] --> AwaitingReceipt
    AwaitingReceipt --> Received: QC Terima Fisik (HOLD, no coverage)
    Received --> Counted: QC count (coverage += counted)
    Counted --> Decided: QC decision (GOOD, REJECT)
  }
```

- Tandai Tiba is allowed when the PO is `ORDERED` or `PARTIALLY_RECEIVED`, the shipment has no arrival, and every item quantity fits the arrival room (BR5).
- After arrival the shipment items lock; QC owns the quantities from here (D1).

## REJECT follow-up

```mermaid
stateDiagram-v2
  [*] --> Pending: QC decision with REJECT > 0 (COUNT incoming)
  Pending --> Done_Replace: Purchasing "minta pengganti" (coverage -= reject)
  Pending --> Done_CloseShort: Purchasing "tutup kurang" (coverage unchanged)
  Pending --> Voided: QC decision correction
  Done_Replace --> Voided: QC decision correction (reversing correction, coverage += reject)
  Done_CloseShort --> Voided: QC decision correction (no coverage change)
```

- A follow-up is never deleted (D11, S13). A QC decision correction sets it `VOIDED` with `voided_by`, `voided_at`, and the correction reference; a `REPLACE` follow-up also gets one reversing quantity correction. A new decision after the correction creates a new follow-up.
- Separation of duties (S14, README BR16): the user who made the QC decision cannot pick its follow-up.

## PO status

Derived from coverage as today (`purchase.coverage.utils.ts:41-48`): `ORDERED` (nothing received), `PARTIALLY_RECEIVED`, `RECEIVED` (Open 0 on every line). For a `COUNT` incoming the status moves at the count and at a `REPLACE` follow-up, not at physical receipt.

## Cross-module calls

- Tracking arrival (purchase) creates the QC incoming (qc) through a shared internal primitive in `apps/api/src/modules/application/qc/incoming/internal/` (no cross-feature service import, A02); the call runs inside the arrival transaction.
- QC decision (qc) creates the reject follow-up (purchase) through a shared internal primitive in `apps/api/src/modules/application/purchase/internal/`.
- Penyerahan RM (qc) checks the "Kertas Tester" FG pair rule with a domain-owned primitive in `apps/api/src/modules/application/qc/handover/internal/` (moved from `purchase/po/po.service.ts:1471-1495`). `apps/api/src/lib/warehouse-destination.ts` keeps only the generic warehouse kind rule (A08: `src/lib/` stays business-agnostic).

## Locking (D14)

Every writer that changes the arrival room or coverage takes the PO row lock first, then the shipment, the incoming, and the lots in id order: arrival, receive, count, decision, correction, reject follow-up, remainder cancel, amend.

## Cutover (BR12)

A `LEGACY` incoming keeps today's postings to the end of its life; a `COUNT` incoming follows this flow. `POST /api/app/qc/incoming` refuses new creates after the release. Old POs keep their destination as a default that QC may change at the handover.

## F1 (implemented: [plan 2026-11-22-po-approval-general](../../../plans/2026-11-22-po-approval-general.md))

PO approve and request correction check the category approve key and SoD only (README BR11); the rank and division hierarchy (`apps/api/src/lib/rbac/approval-hierarchy.ts` `canDecide`) is no longer applied to POs.

## Change 2026-12-14 (implemented: [remove the QC handover](../../../plans/2026-12-14-remove-qc-handover.md))

The cross-module call "Penyerahan RM checks the Kertas Tester FG pair rule" no longer exists. The pair rule moves to `apps/api/src/modules/application/qc/internal/` and `Terima Fisik` calls it. Text of this document that says QC picks the destination at the handover is history: the destination is set on the shipment (shipment-arrival). See the [handover-to-fg change](../../qc/handover-to-fg/README.md).
