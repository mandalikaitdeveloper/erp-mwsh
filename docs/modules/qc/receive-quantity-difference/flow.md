# QC receive with a quantity difference — Flow

Status: implemented. Delta on the receive transaction ([lot-inspection flow](../lot-inspection/flow.md)) and the fan-out
([notification flow](../../notification/flow.md#fan-out)). No new state, job, or lock.

## Receive

```mermaid
sequenceDiagram
  actor W as RM warehouse staff
  participant S as receive service
  participant N as notifyAccounts (lib)
  W->>S: POST /qc/incoming/:slug/receive
  alt stored key with the same hash (BR6)
    S-->>W: 200, Incoming detail with replayed = true; nothing written
  else stored key with another hash
    S-->>W: 409 IDEMPOTENCY_CONFLICT
  else new key, one transaction
    S->>S: locks PO → shipment → Incoming (unchanged); parallel twin check
    S->>S: per PO item: reason above the reference (BR2), confirmation above 110% on every batch row (BR3)
    S->>S: receipt, receipt items, lots, HOLD stock (unchanged)
    S->>S: Incoming items: allocated_qty = 0, received_qty, receive_reference_qty (one statement)
    S->>S: differences: each Incoming item, reference vs received; absent items (BR4, BR8)
    opt at least one difference
      S->>N: QC_RECEIVE_DIFFERENCE, source (receipt_id, po_id), recipient keys (BR5), excluded actor and act-as person
    end
    S-->>W: 201, Incoming detail with replayed = false
  end
```

- The notification is written in the receive transaction. A later refusal rolls it back with the receipt.
- A replay returns before the transaction (`incoming.receive.service.ts:147-148`). A parallel twin finds the stored key under
  the Incoming lock (`:159-160`) and writes nothing. `@@unique([account_id, receipt_id])` and `skipDuplicates` are the last
  guard (AB1).
- Koreksi Terima Fisik sends no notification (ASSUMPTION in the README). It writes a reversal receipt and never reopens the
  Incoming.

## Recipients (BR5)

Both QC notifications call `notifyAccounts` (`apps/api/src/lib/notification.ts:28`) with the same keys:

| Notification | Before | After |
|---|---|---|
| `QC_COUNT_DIFFERENCE` (`incoming-count-posting.shared.ts:191`) | `purchase:tracking:write`, `purchase:tracking:read`, PO category `read` | `purchase:tracking:read`, PO category `read` |
| `QC_RECEIVE_DIFFERENCE` (new) | – | `purchase:tracking:read`, PO category `read` |
| `PO_PAYMENT_RECORDED` | unchanged | unchanged |

One helper in `apps/api/src/modules/application/qc/incoming/internal/` builds the keys and the excluded accounts for both
QC notifications, so they cannot drift.

## Count (unchanged trigger)

The count notification keeps its trigger (BR7): a saved Release count with a Selisih of Hasil hitung − Jumlah diterima.
Cek ulang and Hold send none (`incoming-count-posting.shared.ts:199-201`). A correction with the same Selisih sends none
(`:184`).
