# Integration — Stock documents — Flows

## Main flow

```mermaid
sequenceDiagram
    participant T as POS tablet
    participant P as POS backend
    participant A as ERP API (/api/integration/v1)
    participant D as Postgres
    T->>P: POST /sync/batch (offline journal)
    P->>P: commit sale, live counter, ledger row, outbox row
    P->>A: POST /stock-documents (Bearer key, Idempotency-Key)
    A->>A: auth, scope, body limit, schema check, request hash
    A->>D: find (client, document_id)
    alt same hash
        A-->>P: 200 replayed + stored movement_ids
    else other hash
        A-->>P: 409 IDEMPOTENCY_CONFLICT
    else new document
        A->>D: one transaction: outlet lock, FG locks, checks, header, lines, postStockEntries
        A->>D: activity log row (after commit)
        A-->>P: 200 applied + movement_ids
    end
    P->>P: outbox row delivered (or retry / dead-letter)
```

POS never waits for ERP before it commits a sale. ERP knows the sale when the relay runs, every 1–5 minutes.

## Document processing

```mermaid
flowchart TD
    S[Request] --> V{Key valid, scope, body ≤ 512 KB,<br/>schema valid, header = document_id}
    V -- no --> E1[400 / 401 / 403 / 413 / 422]
    V -- yes --> R{Header exists for<br/>client + document_id?}
    R -- same hash --> RP[200 replayed]
    R -- other hash --> C409[409 IDEMPOTENCY_CONFLICT]
    R -- no --> TX[Begin transaction]
    TX --> L[Lock outlet row FOR SHARE]
    L --> CH{Active assignment to this client?<br/>FG codes known? period in range?<br/>signs valid?}
    CH -- no --> E422[422 VALIDATION_ERROR, rollback]
    CH -- yes --> F[Lock every FG row of the document<br/>FOR UPDATE in id order]
    F --> H[Insert header and lines]
    H -- unique hit on document_id --> RP2[Rollback; answer as replay or 409]
    H -- unique hit on movement_id or opening --> E422
    H --> O[Opening lines: compute delta, BR10]
    O --> P[postStockEntries: nonzero deltas, negative allowed]
    P --> U[Store applied_delta and stock_movement_id per line]
    U --> CM[Commit, activity log, 200 applied]
```

- Replay comes before every database check (BR2). A resend after a timeout therefore gets `replayed`, never a 422 for its own `movement_id`.
- The FG rows are locked before any insert with an FG foreign key. The FK check would otherwise take `KEY SHARE` on those rows first, and two documents with the same FG could deadlock at the `FOR UPDATE` in `stock-ledger.ts:99`.

## Kinds

| Kind | Line `qty` | Balance effect at the outlet | `tenders` | Status |
|---|---|---|---|---|
| `sale` | < 0 | − | allowed | planned |
| `refund` | > 0 | + | allowed | planned |
| `transfer_out` | < 0 | − (source outlet) | not allowed | planned |
| `transfer_in` | ≥ 0 (what arrived) | + (destination outlet) | not allowed | planned |
| `transfer_cancel` | > 0 | + (source outlet) | not allowed | planned |
| `receipt` | > 0 | + | not allowed | planned |
| `adjust` | any (delta) | ± | not allowed | planned |
| `count` | any (counted − expected) | ± | not allowed | planned |
| `opening` | ignored; `qty_after` required | set to `qty_after` (BR10) | not allowed | planned |
| `write_off` | < 0 | − | not allowed | planned |

A transfer between two outlets is two documents with the same `ref.id`: `transfer_out` at the source and `transfer_in` at the destination. Both outlets must be assigned to the client. Each document applies on its own (BR13).

The movement `type` is `OUT` for a negative delta and `IN` for a positive one, as `postStockEntries` sets it today. `reason` holds the kind.

## Opening (cutover)

Contract with the client: the `opening` target is the client balance at its baseline. Every other document of that outlet and FG happened after the baseline.

1. The admin assigns the outlet to the client. ERP import, adjust, and reject stop at that outlet (BR5).
2. The client sends one `opening` document per outlet, in parts of at most 200 lines.
3. For each opening line, under the FG lock, ERP computes:
   - `base` = the FG GOOD balance at the opening period, minus the `applied_delta` of every non-opening line of that outlet and FG with a period at or before the opening period;
   - `delta` = `qty_after − base`.
4. ERP posts `delta`. A zero delta writes no movement.
5. A second `opening` for the same outlet and FG answers 422. Later corrections use `adjust` or `count`.

The result does not depend on arrival order. Example in one month: ERP 42, opening target 50, sale −1.

| Order | After the first document | After the second document |
|---|---|---|
| opening, then sale | base 42, delta +8 → 50 | 49 |
| sale, then opening | 41 | base 41 − (−1) = 42, delta +8 → 49 |

A sale in a later month does not change the opening period balance, so it is not subtracted.

## Assignment and the single writer

```mermaid
stateDiagram-v2
    [*] --> ERP_writes: outlet exists
    ERP_writes --> Client_writes: assign (system:integration:manage)
    Client_writes --> ERP_writes: remove (no current negative GOOD balance)
```

| Transition | Who | Guard | Side effects | Status |
|---|---|---|---|---|
| assign | Integration admin | Outlet exists and is not in trash; no active assignment (partial unique → 409) | New row; activity log `CREATE` | planned |
| remove | Integration admin | No current FG GOOD balance at the outlet is negative (BR6) | `removed_at`, `removed_by` set; activity log `DELETE` | planned |

While a client writes an outlet:
- FG stock import skips each row of that outlet with a warning in the job result.
- FG adjust and FG reject answer 409 `STOCK_LOCATION_INTEGRATION_MANAGED`.
- Moving the outlet to trash answers 409 `OUTLET_INTEGRATION_ASSIGNED`.
- A posting may make the FG GOOD balance negative (BR11).

After a removal, negative rows of earlier months stay valid: the trigger accepts any outlet with an assignment row. A new ERP posting that would leave a balance negative still fails with `STOCK_INSUFFICIENT`, as today.

## Lock order

The order extends the contract in `apps/api/src/lib/stock-ledger.ts:46`. Every path takes the locks in this order:

1. Domain and document locks.
2. The location row: a warehouse `FOR SHARE` (existing), or an outlet `FOR SHARE` (new) by each writer that checks the assignment. Assign, remove, and outlet soft delete take the outlet row `FOR UPDATE`.
3. Every FG row of the posting `FOR UPDATE` in id order, before any insert that has an FG foreign key.
4. The balance rows in entity, location, condition, month order.

An assignment change and a posting at the same outlet therefore never both commit, and two documents never deadlock on an FG row.

FG clean trash follows the same order: it locks the FG rows (step 3) before it reads the movement history. Every FG writer (import, adjust, reject, QC handover, stock documents) holds the FG row lock while it writes a movement. So clean either waits and then sees the new movement, or deletes the FG before the writer starts; the writer then finds no FG and fails.

## Jobs and cross-module calls

| Name | Caller → callee | Trigger | Lock / idempotency key | Retry | Status |
|---|---|---|---|---|---|
| Post a document | integration `stock-document` service → `postStockEntries` (`src/lib/stock-ledger.ts`) | `POST /stock-documents` | outlet `FOR SHARE`, FG `FOR UPDATE`; `(client_id, document_id)`, `(client_id, movement_id)` | POS relay retries until a 2xx | planned |
| Ledger options | `postStockEntries` gains an idempotency key per entry, a batch insert of movements, and a negative-balance option (string union, G09) | each posting | unchanged | — | planned |
| Writer guard | inventory FG import, adjust, reject → read `integration_stock_locations` (direct query, no service import, A02) | each FG write at an outlet | outlet `FOR SHARE` | — | planned |
| Outlet guards | outlet soft delete → active assignment (409); outlet clean → skip outlets with an assignment row or a document | delete, clean trash | outlet `FOR UPDATE`; FK `Restrict` | — | planned |
| FG clean guard | inventory FG clean → in one transaction: lock every forecast row of the trashed FG, all statuses (existing, `fg.service.ts:497`), then every trashed FG row `FOR UPDATE` in id order, then read the FINALIZED forecasts (existing), the movement history (batch query on `[entity_type, entity_id]`), and the document lines, then delete only FG without any of them | clean trash | FG `FOR UPDATE` (lock order step 3); FK `Restrict` | — | planned |
| Negative check on remove | integration-client service → read the current `fg_stocks` rows of the outlet | remove assignment | outlet `FOR UPDATE` | — | planned |
| Readers | integration outlet stock, outlet stock view, FG stock list → `qty <> 0` instead of `qty > 0` (BR19); forecast opening stock unchanged | each read | — | — | planned |

No BullMQ job. The request is synchronous (J02).

## Effects on other modules

- Forecast: the opening stock sums FG GOOD of every location (`forecast.stock.shared.ts:12-34`). POS sales now lower it within minutes, not at the next monthly import. A negative outlet balance lowers it too.
- Integration outlet stock and the outlet stock view show the live balance of assigned outlets, negative included (BR19).
- K4 risk: goods that arrive at an outlet (`transfer_in`) stay in the source ERP warehouse until its next import or adjust. The forecast counts them twice in that window.
- Known limit: readers take the UTC month as "current". From 00:00 to 07:00 Jakarta on the first day of a month, they read the previous month row.
