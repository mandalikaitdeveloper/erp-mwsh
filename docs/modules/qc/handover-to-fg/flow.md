# QC — Handover to FG — Flow

> Item master (2026-11): the handover moves stock of one item from the QC warehouse to the FG warehouse in `item_stocks`; there is no paired RM and no `paired_fg_id`. BR2 reads "every PO item has the FG role" ([item master](../../inventory/item-master/README.md): IM8, IM9, IM10; [flow.md#qc-handover](../../inventory/item-master/flow.md#qc-handover)). Text below that names `paired_fg_id`, `fg_stocks`, or `rm_stocks` describes the state before the release.

## End to end

```mermaid
flowchart TD
    PO[PO Draft: destination FG warehouse - every item a paired RM, BR1 BR2] --> IN[QC Incoming receive: RM HOLD in the QC warehouse; lot keeps the FG destination, BR3]
    IN --> D[QC decision: GOOD / REJECT]
    D --> H[Handover QC -> FG warehouse, BR4 BR6]
    H --> R[Receive: RM GOOD -qty in QC, FG GOOD +qty of the paired FG, BR5 BR7]
    R --> V[Reverse: FG -qty, RM GOOD +qty in QC, BR8]
    IN -. counted as Di QC .-> REC[Recommendation, BR9 BR10]
    D -. GOOD counted as Di QC .-> REC
    R -. FG stock: Kertas Tester member stock .-> REC
```

The RAW_MATERIAL path is unchanged: a handover to an RM warehouse posts RM −qty in QC and RM +qty at the RM warehouse.

## Posting kind

The destination warehouse of the handover decides one posting kind for all items:

| Destination | Receive entries per item | Reverse entries per item |
|---|---|---|
| RAW_MATERIAL (STANDARD) | RM GOOD −qty @QC, RM GOOD +qty @destination | mirror |
| FG warehouse (FINISH_GOODS, not RAW_MATERIAL, STANDARD) | RM GOOD −qty @QC, FG GOOD +qty (paired FG) @destination | FG GOOD −qty @destination, RM GOOD +qty @QC |

The kind is stored once on the incoming (`qc_incomings.destination_kind`, at create from the warehouse type) and copied to the handover at create (`qc_handovers.destination_kind`); every lot of a handover shares it (README BR3, BR4). At receive the paired FG of every lot is resolved in one query under the lot locks and stored on each item (`fg_id`). Reverse uses the stored kind and `fg_id` only; it never reads the pair or the warehouse type again (README BR8).

## Stock in QC on the Recommendation

```mermaid
sequenceDiagram
    participant PO as Open PO
    participant QC as Di QC
    participant S as Stock
    Note over PO,S: PO 100 ORDERED
    PO->>QC: QC Incoming receive 100 (HOLD)
    QC->>QC: decision GOOD 90, REJECT 10 (REJECT leaves Di QC)
    QC->>S: handover 90 (RM to RM warehouse, or FG for KT)
```

Total that covers the need: 100 → 100 → 90 → 90. Recommendation = max(0, need + safety − stock − open PO − Di QC) (BR10).

"Di QC" is read for the exact month of the view, the same month rule as the operational stock (`rm_stocks.period_month` = read month, conditions HOLD and GOOD summed, warehouses with stock role QC_INCOMING). One batched query per page.

Kertas Tester (README BR11): member available = (FG stock + member RM in QC of kind FG) × multiplier + open PO. A handover of kind FG moves the quantity from "member RM in QC" to "FG stock" 1:1, so the cover does not change. The anchor adds its own RM in QC. "Di QC" needs the incoming kind, so the query joins `qc_lots` → `qc_incomings` for the member RM only.
