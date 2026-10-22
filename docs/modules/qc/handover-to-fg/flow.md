# QC — Handover to FG — Flow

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

The paired FG is resolved once per receive or reverse for all lots, in one query, inside the transaction that holds the lot locks. Reverse resolves it again; a pair changed between receive and reverse answers 409 (BR7).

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

"Di QC" is read for the month of the view with the same rule as the operational stock: the latest balance of each QC location for the month (`rm_stocks`, conditions HOLD and GOOD, warehouses with stock role QC_INCOMING). One batched query per page.

Kertas Tester (anchor-group BR8): member available = FG stock × multiplier + open PO + Di QC of the member RM. The anchor adds its own RM Di QC.
