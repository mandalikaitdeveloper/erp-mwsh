# QC receive with a quantity difference — Flow

Status: planned. Delta on the receive transaction ([lot-inspection flow](../lot-inspection/flow.md)) and the fan-out
([notification flow](../../notification/flow.md#fan-out)). No new state, job, or lock.

## Receive

```mermaid
sequenceDiagram
  actor Q as QC staff
  participant S as receive service (one transaction)
  participant N as notifyAccounts (lib)
  Q->>S: POST /qc/incoming/:slug/receive
  S->>S: replay? → stored answer, nothing written (BR6)
  S->>S: locks PO → shipment → Incoming (unchanged)
  S->>S: per item: reason above the reference (BR2), confirmation above 110% (BR3)
  S->>S: receipt, receipt items, lots, HOLD stock (unchanged)
  S->>S: differences: each Incoming item, reference vs received; absent items (BR4, BR8)
  alt at least one difference
    S->>N: QC_RECEIVE_DIFFERENCE, source receipt_id, recipient keys (BR5), excluded actor and act-as person
  end
  S-->>Q: 201 receipt
```

- The notification is written in the receive transaction. A later refusal rolls it back with the receipt.
- A replay returns before the transaction (`incoming.receive.service.ts:147-148`). A parallel twin finds the stored key under
  the Incoming lock (`:159-160`) and writes nothing. `@@unique([account_id, receipt_id])` and `skipDuplicates` are the last
  guard (AB1).
- Koreksi Terima Fisik sends no notification (ASSUMPTION in the README). It writes a reversal receipt, not a receive.

## Recipients (BR5)

Both QC notifications call `notifyAccounts` (`apps/api/src/lib/notification.ts:28`) with the same keys:

| Notification | Before | After |
|---|---|---|
| `QC_COUNT_DIFFERENCE` (`incoming-count-posting.shared.ts:191`) | `purchase:tracking:write`, `purchase:tracking:read`, PO category `read` | `purchase:tracking:read`, PO category `read` |
| `QC_RECEIVE_DIFFERENCE` (new) | – | `purchase:tracking:read`, PO category `read` |
| `PO_PAYMENT_RECORDED` | unchanged | unchanged |

One helper in the QC module builds the keys and the excluded accounts for both QC notifications, so they cannot drift.

## Count (unchanged)

The count notification keeps its trigger: a saved count with a Selisih of Hasil hitung − Jumlah diterima (BR7).
