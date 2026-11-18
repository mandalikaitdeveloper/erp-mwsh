# Purchase Order Tracking Flow

Status: planned.

## Tracking lifecycle

```mermaid
stateDiagram-v2
  [*] --> Active: PO issued
  Active --> Completed: PO becomes RECEIVED
  Active --> Cancelled: PO becomes CANCELLED
  Completed --> Active: PO reversal reopens receipt
  Completed --> Completed: Correct recorded data with reason
```

Derive list placement and available actions from the current PO status. Keep a cancelled PO read-only. Existing PO workflows decide issuance, completion, cancellation and reopening. A historical PO can have no tracking rows.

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

Reuse the Purchase PO lock order before locking tracking records. Check category, PO status, child ownership, revision and quantity using the locked state. Commit the tracking update and the append-only change record together. Resolve a matching replay before applying the command again. Recheck authorization for any replay response.

Record an operational activity event after the first successful write. Use the existing act-as audit identity. Keep detailed production notes, shipment references and before and after values in restricted tracking history. Keep the operational event minimal.

The read path combines scoped PO data, tracking data and QC supplier coverage. Reuse coverage in batches for the selected PO Items. The tracking service reads external domain facts through the existing Purchase helpers. PO lifecycle, Forecast RM, integration PO readers and QC posting keep their existing contracts.
