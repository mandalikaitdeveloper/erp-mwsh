# Purchase — Receipt Flow — Flow

Status: planned (design 2026-11-21).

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
```

- A QC decision correction that removes the REJECT also removes a `PENDING` follow-up; after `DONE` the correction creates a reversing follow-up and the planning task decides its details (plan).

## PO status

Derived from coverage as today (`purchase.coverage.utils.ts:41-48`): `ORDERED` (nothing received), `PARTIALLY_RECEIVED`, `RECEIVED` (Open 0 on every line). For a `COUNT` incoming the status moves at the count and at a `REPLACE` follow-up, not at physical receipt.

## Cross-module calls

- Tracking arrival (purchase) creates the QC incoming (qc) through a shared internal primitive in `apps/api/src/modules/application/qc/incoming/internal/` (no cross-feature service import, A02); the call runs inside the arrival transaction.
- QC decision (qc) creates the reject follow-up (purchase) through a shared internal primitive in `apps/api/src/modules/application/purchase/internal/`.
- Penyerahan RM (qc) checks the FG pair rule with the helper moved from `purchase/po/po.service.ts:1471-1495` to a shared place (`apps/api/src/lib/warehouse-destination.ts` already holds the warehouse kind rule).

## Locking (D14)

Every writer that changes the arrival room or coverage takes the PO row lock first, then the shipment, the incoming, and the lots in id order: arrival, receive, count, decision, correction, reject follow-up, remainder cancel, amend.

## Cutover (BR12)

A `LEGACY` incoming keeps today's postings to the end of its life; a `COUNT` incoming follows this flow. `POST /api/app/qc/incoming` refuses new creates after the release. Old POs keep their destination as a default that QC may change at the handover.

## F1 (separate delivery)

PO approve and request correction check the category approve key and SoD only (README BR11); the rank and division hierarchy (`apps/api/src/lib/rbac/approval-hierarchy.ts` `canDecide`) is no longer applied to POs.
