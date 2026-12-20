# QC lot inspection (S2) — Flow

Status: implemented ([quantity](../../../plans/2026-12-16-qc-lot-quantity.md), [quality](../../../plans/2026-12-16-qc-lot-quality-release.md)). The formulas are in [data.md](data.md#calculation-rules).

## Lot lifecycle

The status of the Incoming does not change. This diagram shows one lot.

```mermaid
stateDiagram-v2
  [*] --> Received: Terima Fisik
  Received --> Counted: Hitung Kuantitas
  Counted --> Counted: Koreksi Hitung, no GOOD or REJECT
  Counted --> Held: HOLD
  Counted --> Sampled: first decision, a rest is undecided
  Counted --> Decided: first decision, all decided
  Held --> Sampled: BA uploaded, decision with a rest
  Held --> Decided: BA uploaded, all decided
  Held --> Counted: correction of the HOLD
  Sampled --> Held: HOLD of the rest
  Sampled --> Sampled: later decision, a rest is undecided
  Sampled --> Decided: later decision, all decided
  Sampled --> Counted: correction of the first decision
  Decided --> Sampled: correction of a later decision
  Decided --> Counted: correction of the first decision
  Decided --> [*]
```

| State | Rule |
|---|---|
| Counted | The next decision is a first decision: it needs cacat sampel or the tick (BR36). At or above Re it can only be a HOLD (BR39) |
| Held | The stock does not move. The next decision needs a signed BA file (BR53). It is a later decision: "Sortir lot" or "Tolak seluruh lot" |
| Sampled | The next decision is a later one: it reads the plan, Jumlah cacat, and recommendation of the first decision (BR44) |
| After a correction of a decision after a HOLD | While another later decision is active, the HOLD stays ended, and the rest is undecided. Without one, the lot is on HOLD again with its BA files (AC67) |
| After a correction of the first decision | The next decision is a first decision again. A later decision that is still active keeps its link to the corrected one. A HOLD cannot be corrected before its later decisions (BR57) |
| Koreksi Hitung | Refused while the lot has GOOD or REJECT from a decision. A quality check does not stop it (final-decision BR28) |

An open HOLD also stops the `Penyerahan` of a GOOD part of the same lot (lot-release BR14).

A correction never changes the lines or the photos of the old count or decision (BR13, BR41).

## Save a count

```mermaid
sequenceDiagram
  participant W as Web
  participant A as API
  participant D as PostgreSQL
  W->>A: POST counts, one lot, box entry, idempotency key
  A->>A: validate the shape, look for a replay
  A->>D: BEGIN, lock PO, Incoming, lot
  A->>D: read coverage after the locks
  A->>A: compute quantity, minimum, T, PO remainder
  alt a rule refuses
    A-->>W: 422 with the field, or the confirmation code
  else saved
    A->>D: count, lines, findings
    A->>D: stock posting and quantity correction when the difference is not 0
    A->>D: lot, Incoming status, PO status, audit event
    A->>D: one notification per recipient when the Selisih is not 0
    A->>D: COMMIT
    A-->>W: 201 with the Incoming
  end
```

- A Koreksi Hitung reverses the last count first, then runs the same save in the same transaction. The PO remainder is
  read after the reversal. A refusal rolls both back.
- A Koreksi Hitung sends a notification only when its new Selisih is not 0 and differs from the old one (A3, BR34).
- The reversal of a lower count raises the PO coverage. It is no longer refused for a missing PO remainder (BR22).

## Save a decision

```mermaid
sequenceDiagram
  participant W as Web
  participant A as API
  participant S as Object storage
  participant D as PostgreSQL
  W->>W: make smaller copies of the photos
  W->>A: POST decisions, payload and photos
  A->>A: check sizes, scope, content, hash, replay
  A->>S: store the new photos
  A->>D: BEGIN, lock PO, Incoming, lot, sampling standards
  A->>A: first or later decision, plan, Jumlah cacat, recommendation
  alt a rule or a write refuses
    A->>D: ROLLBACK
    A->>S: delete the new photos
    A-->>W: error, the form keeps its entries
  else saved
    A->>D: take the document numbers: BA HOLD, or one Goods Issue per sample
    A->>D: decision or HOLD, plan, baris cacat, photos
    A->>D: for a decided result: stock posting, reject follow-up
    A->>D: one Goods Issue per sample with its stock posting
    A->>D: lot with its quality status, audit event
    A->>D: COMMIT
    A-->>W: 201 with the Incoming
  end
```

- The photos are stored before the locks, so a refused save deletes them. A crash between the two steps leaves an
  object without a row. Nobody can open it, and the arrival files accept the same risk today (L233).
- A HOLD posts no stock and makes no reject follow-up (BR39). Its correction posts none either, so neither has a posting group.
- A lot with an open HOLD takes no second HOLD, no new count, and no correction of its receive or count. A Goods Issue leaves its last undecided
  unit in Gudang QC.
- A decision from before an active HOLD can be corrected only after the correction of that HOLD.
- The samples post after the decision, so they read its GOOD. A shortage rolls everything back (BR55).
- When one photo fails to store, the others are deleted, and no transaction starts (AB9).
- Two equal requests at the same time: one saves. The other finds the result under the locks, deletes its own photos,
  and returns the first result.

## Locks and replays

- The order stays PO → shipment (only `Terima Fisik`) → Incoming → lot → sampling standards → document numbers → warehouses → stock.
- The document numbers are the only new part: BA HOLD and Goods Issue. Each prefix has its own transaction lock. A decision takes all its
  numbers before the first stock posting, as the Goods Issue does today (`apps/api/src/modules/application/qc/issue/issue.service.ts:432`).
  The other order is a deadlock: one writer holds the RM and waits for the number, the other one holds the number and waits for the RM.
- The PO lock serializes two counts of one PO item, so the second one reads the remainder after the first one (AB4).
- The upload and the delete of a BA file lock the Incoming, then the lot of the HOLD. A decision at the same time waits, then reads the files (AB13, AB17).
- The request hash covers every new field and each photo. The same key with other content answers 409
  `IDEMPOTENCY_CONFLICT`, as today.
- A replay writes no count, posting, photo, or notification (AB3).

## Cross-module calls

| Caller | Calls | Why |
|---|---|---|
| `qc/incoming` count | `purchase/internal` coverage | PO remainder of BR24, PO status |
| `qc/incoming` count | `notifyAccounts` (`apps/api/src/lib/notification.ts`) | BR34. The recipients and the excluded actor are those of the payment bell (termin-tracking BR31) |
| `qc/incoming` decision | the Goods Issue posting, moved into `qc/internal` | BR55: the decision and `qc/issue` use one writer. The caller gives it the document number. No service imports another feature service |
| `qc/incoming` arrival room | the new shipment room of `purchase/internal` | BR27: the Incoming of a shipment accepts what the shipment save accepts |
| `purchase/tracking` reads | counts, box lines, and typed reasons of the linked Incoming | BR28–BR33 |
| `purchase/po` detail and photo link | baris cacat and photos of the decision | BR48 |

The last two read through `purchase/internal/`, as the reject follow-up does today. No service imports another feature
service.

Each list read uses a fixed number of queries for its page: one for the coverage, one for the open shipments, and one for
the count results (D09).

## Terima Fisik and a completed PO

A count surplus can bring the Open quantity of the whole PO to 0. The PO is then `RECEIVED` while another
shipment is still on the way. Today `Terima Fisik` refuses a PO with that status, so the goods could not be received.

- `Terima Fisik` of an existing Incoming accepts the PO status `RECEIVED` too (BR26, AC55).
- A new shipment still needs an active PO (A4). A cancelled PO is still refused.

## Deploy

- A decision that was sent before the deploy cannot be replayed after it, because the body changed from JSON to multipart. The old tab must reload.

The two slices go live one after the other, quantity first.

Quantity slice:

1. Run the migrations, then start the new API and the web app. The old API can run during the migrations.
2. A lot that waits for its count opens the new form (BR43).

Quality slice, together with [lot-release](../lot-release/flow.md#deploy):

1. Stop the API, run the migrations, then start the new API and the web app. The old code does not write the quality status of a lot.
2. A lot with a decision from before the release and an undecided rest asks for the cacat sampel at its next decision. The
   sample follows from the undecided quantity (A15).

After each slice, tell the users to reload open tabs ([api.md](api.md#contract-changes)).

No background job and no queue changes.
