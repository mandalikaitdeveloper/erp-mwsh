# PO and QC on items — Flow

Status: planned. States of the PO, the shipment, the QC incoming, and the lot do not change. This file holds the item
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
  PO->>PO: buyer may change unit and qty; save freezes item_unit_factor (BR8)
  PO->>T: ORDERED; shipment with document (S4-1: 409 BR22)
  T->>QC: AWAITING_RECEIPT incoming, item lots in the line unit
  QC->>L: Terima Fisik: GOOD + qty × factor at the destination (BR14)
  QC->>L: count / REJECT / issue: adjust GOOD at the destination
```

## Unit conversion steps

| Step | Computation | Rule |
|---|---|---|
| Line save, amend with a unit change | `item_unit_factor` = quantity in the item unit of 1 line unit, by unit conversion BR5 on the current conversion; the server rejects a unit outside the conversion | BR6, BR8, design Q2 |
| Every quantity write on the line or its QC rows | `qty × item_unit_factor` must be whole (FG) or have at most 2 decimals (RM), else 422 | BR15 |
| Allocation of Work Orders | `allocated_qty` (item unit) ≤ open line quantity × factor | BR8 |
| Open PO in RM Recommendation | Σ open line quantity × factor per item and month, by the existing open quantity rules | BR17 |
| Ledger posting | `delta = qty × item_unit_factor`, `item_type` of the line | BR9, BR14 |
| AQL lot size | line unit `PCS` → lot qty; else item unit `PCS` → lot qty × factor; else not applicable | BR16 |

## Locks

| Check | Lock |
|---|---|
| One active PO per item per month (BR11) | The existing PO domain lock and row locks of `lockDraftResources`, keyed by `item_id` instead of `rm_id`; the item row is share-locked (`FOR SHARE`) instead of `raw_materials` |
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

## Legacy paths kept

The old RM path keeps its code for old rows until S12: PO receipt replay and reversal (`receipt.service.ts`), the old
QC flow (HOLD, count, decision, handover), `fg-pair.shared.ts`, and the RM variant of Open PO. No reader on items
calls them. Readers that show PO data filter `item_id IS NOT NULL` (BR3).

## Rollout

- S4-1 deploy: the migration removes the purchase order scopes from stored API keys; the API key list shows the
  remaining scopes. A client that calls the removed path gets 404.
- Between S4-1 and S4-2 on `staging`, item lines cannot be shipped with a document (BR22).
- The S12 migration script fills the item key and the unit columns on old rows (`data.md`).
