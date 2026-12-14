# PO and QC on items — Flow

Status: S4-1 implemented (plan [2026-12-11-item-s4-1-po](../../../plans/2026-12-11-item-s4-1-po.md)); S4-2 planned (plan after S4-1 merges). States of the PO, the shipment, the QC incoming, and the lot do not change. This file holds the item
path, the unit conversion steps, and the cross-module calls.

## Main path

```mermaid
sequenceDiagram
  participant RM as RM Recommendation (S3b)
  participant C as Kandidat WO
  participant PO as PO (draft → ORDERED)
  participant T as PO Tracking (shipment)
  participant QC as QC Incoming (S4-2)
  participant L as Item stock ledger
  RM->>C: item Work Order (DRAFT/APPROVED, signed stage)
  C->>PO: add-to-draft: line item_id, unit = item unit, qty = open WO qty (BR10)
  PO->>PO: buyer may change unit and qty; save freezes the line ratio n/d (BR8)
  PO->>T: ORDERED; payment auto-starts production (BR25); shipment with document (S4-1: 409 BR22)
  T->>QC: AWAITING_RECEIPT incoming, item lots in the line unit
  QC->>L: Terima Fisik: GOOD + qty × factor at the destination (BR14)
  QC->>L: count / REJECT / issue: adjust GOOD at the destination
```

## Unit conversion steps

| Step | Computation | Rule |
|---|---|---|
| Line insert, draft save or amend that changes the unit | line ratio n/d = exact item-unit quantity of 1 line unit, by unit conversion BR5 on the current conversion (`Ratio`, no decimal step); a unit outside the conversion is refused. A save that keeps the unit keeps the stored ratio, also after a conversion edit | BR6, BR8, design Q2 |
| Every quantity write on the line or its QC rows | `qty × n / d` (exact) must be whole (FG) or have at most 2 decimals (RM), else 422 | BR15 |
| Allocation of Work Orders | `allocated_qty` (item unit) ≤ open line quantity × factor | BR8 |
| Amend unit change with allocations | `manual_qty` (line unit) = new `ordered_qty` − Σ `allocated_qty` × d / n; refused when negative or with more than 2 decimals; refused when the line has a cancelled quantity | BR24 (T11) |
| Open PO in RM Recommendation | Σ open line quantity × factor per item (total outstanding, as the RM variant: staging has no monthly Open PO), by the existing open quantity rules; `itemUnitQuantitySql` in `coverage.ts` divides once per row in NUMERIC | BR17 (T14) |
| Ledger posting | `delta = qty × n / d` (exact, already checked by BR15), `item_type` of the line | BR9, BR14 |
| AQL lot size | line unit `PCS` → lot qty; else item unit `PCS` → lot qty × factor; else not applicable | BR16 |

## Locks

| Check | Lock |
|---|---|
| One active PO per item per month (BR11) | As `assertNoActivePoLineForRm` today (`po.service.ts:1330-1356`): lock the `items` rows of the draft `FOR UPDATE` in id order (deadlock-free), then look for an item line in another PO with status DRAFT, PENDING_APPROVAL, ORDERED, or PARTIALLY_RECEIVED (`RESERVING_PO_STATUSES`, `purchase-order.shared.ts:31-36`), source not MANUAL, and `po_date` in the same calendar month (`po.service.ts:1290-1300`). Two buyers saving at once: the second waits on the row lock, then finds the first line and gets 422 with the active PO |
| Allocation beyond open Work Order quantity | The existing Work Order and unit locks (`lockUnitsOfWorkOrderId`, `lockFinalizedWorkOrderPeriods`) on item Work Orders |
| Unit change after a shipment (BR24) | The PO row lock of amend, then a read of shipment and receipt rows of the line in the same transaction |
| Stock postings | `postItemStockEntries` row locks per item, location, condition |

## Cross-module calls

| Caller | Callee | Change |
|---|---|---|
| `purchase/po/candidates` | `forecast/rm/internal/rm-work-order.shared.ts`, `forecast/internal/sign-off/recommendation-stage.shared.ts` | Item Work Orders (filter `item_id IS NOT NULL`, source GENERAL) |
| `forecast/rm/internal/rm-open-po.shared.ts` | `purchase_order_items` | Item variant beside the RM variant; the RM variant stays for Prodev and Discontinue until S9 |
| `qc/incoming`, `qc/issue` (S4-2) | `lib/item-stock-ledger.ts` (`postItemStockEntries`) | Replaces `postStockEntries` for item lots; old lots keep the old ledger |
| `qc/internal/lot-unit.shared.ts` (S4-2) | `purchase_order_items.unit_id`, `items.unit_id`, `units` | Replaces the join on `raw_materials` for item lots |
| `item/item-trash.service.ts` | `purchase_order_items` | `ITEM_HAS_PURCHASE` check |
| `purchase/internal/tracking-auto-start.shared.ts` | `purchase_tracking_productions`, `purchase_order_items` | History of planned days by `item_id` on item lines (BR25) |
| `purchase/tracking/production-items.shared.ts` | `purchase_order_items`, `items`, `units` | Item lines only; item identity per row (BR3, BR26) |

## Legacy paths kept

The old RM path keeps its code for old rows until S12: PO receipt replay and reversal (`receipt.service.ts`), the old
QC flow (HOLD, count, decision, handover), `fg-pair.shared.ts`, and the RM variant of Open PO. No reader on items
calls them. Readers that show PO data filter `item_id IS NOT NULL` (BR3).

## Rollout

- S4-1 deploy: reload the web app after the deploy; an open tab of the previous build cannot read PO responses
  without the `rm` object (BR18, H06).
- S4-1 deploy: the migration removes the purchase order scopes from stored API keys; the API key list shows the
  remaining scopes. A client that calls the removed path gets 404.
- Between S4-1 and S4-2 on `staging`, an item PO cannot get a shipment (BR22): every shipment needs a document since
  termin-tracking BR36. Do not release `staging` to `main` between the S4-1 and S4-2 merges.
- The S12 migration script fills the item key and the unit columns on old rows (`data.md`).
