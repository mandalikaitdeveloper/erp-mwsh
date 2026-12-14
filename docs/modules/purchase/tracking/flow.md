# Purchase Order Tracking Flow

Status: implemented. [Approved plan](../../../plans/2026-11-18-purchase-order-tracking.md).

## Tracking lifecycle

```mermaid
stateDiagram-v2
  [*] --> Active: PO issued
  Active --> Completed: coverage changes to RECEIVED
  Active --> Cancelled: PO becomes CANCELLED
  Completed --> Active: coverage changes to an active status
  Completed --> Completed: Correct recorded data with reason
```

Derive list placement and actions from the current PO status. Keep a cancelled PO read-only. Purchase coverage updates status after receipt, reversal, amendment or cancellation. A historical PO can have no tracking rows.

Purchasing can record production stage, planned and actual dates, and blockers on an active PO. Shipment tracking can start when Purchasing records a shipment. A shipping confirmation date starts shipped quantity counting. Actual arrival stops the open overdue flag. Recording either date leaves the receipt obligation under QC and Purchase coverage.

Active PO tracking allows new entries and updates. Completed PO tracking allows authorized corrections to existing entries. Require the correction reason. A changed confirmed quantity above net ordered also needs a reason. Preserve facts when an amended PO reduces its quantity. Show the discrepancy against the latest PO quantity.

## Command sequence

```mermaid
sequenceDiagram
  participant U as Purchasing
  participant T as Tracking API
  participant D as PostgreSQL
  U->>T: Save tracking command
  T->>D: Read scoped PO and revision
  T->>D: Commit tracking and change journal together
  T-->>U: Saved tracking resource
  U->>T: Refresh PO detail and history
```

1. Check action grants. Acquire the Purchase PO lock in the existing order. Check category scope.
2. Look up the command key under the locked PO and effective actor. Return the stored result for a matching hash. Reject a different hash.
3. For a new command, check the current PO status, child ownership, expected revision and quantity.
4. Commit the tracking update and one append-only change record together. Increment the tracking resource revision. Keep `purchase_orders.version` for PO-owned changes.

Return a stored result only to an actor with current action and category grants. The replay returns the prior result and applies no write.

Record an operational activity event after the first successful write. Use the existing act-as audit identity. Keep detailed production notes, shipment references and before and after values in restricted tracking history. Keep the operational event minimal.

The read path combines scoped PO data, tracking data and QC supplier coverage. Reuse coverage in batches for the selected PO Items. The tracking service reads external domain facts through the existing Purchase helpers. PO lifecycle, Forecast RM, integration PO readers and QC posting keep their existing contracts.

## Change 2026-12-14 (implemented: production batches)

Plan: [2026-12-14-purchase-production-batch](../../../plans/2026-12-14-purchase-production-batch.md).

State of one batch (stage is derived, PB-BR9):

```
WAITING --days set--> IN_PRODUCTION --Tandai Selesai--> READY_TO_SHIP
                        ^                                   |
                        +--------- Batalkan Selesai --------+   (refused when the shipped quantity of the item would exceed the finished quantity)
```

Batch command (add, set progress, remove), in one transaction:

1. Lock the PO row. Check the PO status, the batch ownership, the expected revision, and the command key (replay returns the stored result).
2. Check the quantity rules: the sum of batch quantities at most the net quantity (the trigger repeats it); `finished: false` only while `finished_qty` after the undo is at least the quantity that shipments use (net minus the BR31 room); a finished batch cannot be removed; on a completed PO only a correction of an existing batch with a reason is allowed (no add, no remove).
3. Write the batch. Recompute the item summary row from all batches of the item (start, ETA, ATA, stage, `check_required`) and bump its revision.
4. Write one change row. Commit.

Shipment save (BR37 replaced): under the same PO lock, the item quantity of the shipment is at most the BR31 room minus `max(0, net - finished_qty)`. A pre-check before any file is stored refuses an item that has no finished batch.

First payment (BR30): the auto start creates batch 1 with the whole net quantity for an item without batches, and sets `check_required`. An item that already has batches is left as it is.
