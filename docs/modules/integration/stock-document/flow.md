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
        A->>D: one transaction: checks, header, postStockEntries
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
    TX --> L[Plan 2: lock outlet row FOR SHARE]
    L --> CH{Outlet exists, not in trash,<br/>plan 2: set on this client?<br/>FG codes known?}
    CH -- no --> E422[422 VALIDATION_ERROR, rollback]
    CH -- yes --> H[Insert header]
    H -- unique hit on document_id --> RP2[Rollback; answer as replay or 409]
    H --> P[postStockEntries: nonzero lines, FG locks in id order,<br/>key per line, negative allowed]
    P -- unique hit on movement_id --> E422
    P --> CM[Commit, activity log, 200 applied]
```

- Replay comes before every database check (BR2). A resend after a timeout gets `replayed`, never a 422 for its own `movement_id`.
- `stock_movements` has no foreign key to `finish_goods`, and the header has none to the outlet. No `KEY SHARE` lock comes before the FG lock, so two documents with the same FG cannot deadlock.

## Kinds

| Kind | Balance effect at the outlet | Plan 2 sign check (zero always allowed) |
|---|---|---|
| `sale` | − | `qty ≤ 0` |
| `refund` | + | `qty ≥ 0` |
| `transfer_out` | − (source outlet) | `qty ≤ 0` |
| `transfer_in` | + (destination outlet, what arrived) | `qty ≥ 0` |
| `transfer_cancel` | + (source outlet) | `qty ≥ 0` |
| `receipt` | + | `qty ≥ 0` |
| `adjust` | ± (delta) | any |
| `count` | ± (counted − expected) | any |
| `opening` | ± (POS live − POS ledger sum, BR10) | any |
| `write_off` | − | `qty ≤ 0` |

Plan 1 posts every line as sent. The movement `type` is `OUT` for a negative delta and `IN` for a positive one; `reason` holds the kind. A transfer between two outlets is two documents with the same `ref.id`.

## Cutover runbook

Run it once per outlet before the POS relay sends its first document. Until plan 2, step 4 is an operating rule.

1. ERP: create client `pos_<brand>` with the scopes "Katalog (baca)", "Stok outlet (baca)", and "Dokumen stok (tulis)". Create the API key and hand it over through a secret channel.
2. POS: map the outlets before the first catalog pull, import the SKU mapping, and leave the warehouses unmapped.
3. ERP: run an FG stock import with QTY 0 for every FG with a balance at the outlet, in the current month. The import sets only that month and does not move a later month, so no later month may hold a row. Months before it keep their old rows plus the POS deltas; only the current balance is exact.
4. ERP: stop FG import, adjust, and reject at that outlet from now on.
5. POS: switch on the relay. The backlog (`opening` and every later document) may arrive in any order.
6. Check: `GET /outlets/{code}/stock` equals the POS live stock per FG.

Why it is correct: after step 3 the outlet balance is 0. Every POS document adds its delta. The POS `opening` line is `live − ledger sum` at its baseline, so the sum of all POS deltas equals the POS live stock. Deltas commute, so the arrival order does not matter (BR10, AC4).

## Plan 2: outlets of a client

```mermaid
stateDiagram-v2
    [*] --> ERP_writes: outlet exists
    ERP_writes --> Client_writes: admin adds the outlet in the client dialog
    Client_writes --> ERP_writes: admin removes it, or unticks the scope
```

The client dialog sends `scopes` and `stock_outlet_slugs` with the existing `PUT /api/app/integration-clients/:code`. In one transaction the service:
1. checks that the outlets exist and are not in trash (404), and that the scope is ticked when the list is not empty (422);
2. locks the outlet rows that change, `FOR UPDATE` in id order;
3. inserts the new assignments (unique `outlet_id` → 409 `STOCK_LOCATION_ALREADY_ASSIGNED` with the outlet code) and deletes the removed ones;
4. updates the client and writes one activity log row that names the added and removed outlets.

The plan 2 migration assigns every outlet that already has a document from the POS client. So the relay does not start to fail with 422 after the deploy.

While a client writes an outlet:
- FG stock import skips each row of that outlet with a warning in the job result.
- FG adjust and FG reject answer 409 `STOCK_LOCATION_INTEGRATION_MANAGED`.
- Moving the outlet to trash answers 409 `OUTLET_INTEGRATION_ASSIGNED`; outlet clean skips it.

## Lock order

The order extends the contract in `apps/api/src/lib/stock-ledger.ts:46`. Every path takes the locks in this order:

1. Domain and document locks.
2. Plan 2: the outlet row, `FOR SHARE` by each writer that checks the assignment; `FOR UPDATE` by a client update that changes it and by an outlet delete. Warehouses keep their existing `FOR SHARE`.
3. Every FG row of the posting `FOR UPDATE` in id order (existing in `postStockEntries`).
4. The balance rows in entity, location, condition, month order.

Plan 2 FG clean trash follows the same order. It keeps its existing lock on every forecast row of the trashed FG (all statuses, `fg.service.ts:497`), then locks the trashed FG rows, then reads the FINALIZED forecasts and the movement history, then deletes only FG without either. Every FG writer holds the FG row lock while it writes a movement, so clean never misses a parallel movement.

## Jobs and cross-module calls

| Name | Caller → callee | Trigger | Lock / idempotency key | Plan |
|---|---|---|---|---|
| Post a document | integration `stock-document` service → `postStockEntries` (`src/lib/stock-ledger.ts`) | `POST /stock-documents` | FG `FOR UPDATE`; `(client_id, document_id)`; `(idempotency_scope, idempotency_key)` per line | 1 |
| Ledger options | `postStockEntries` gains an idempotency key per entry and a negative-balance option (string union, G09); zero lines are filtered by the caller | each posting | unchanged | 1 |
| Readers | integration outlet stock, outlet stock view, FG stock list → `qty <> 0` (BR19) | each read | — | 1 |
| Outlets of a client | integration-client update → `integration_stock_locations` | `PUT /api/app/integration-clients/:code` | outlet `FOR UPDATE` | 2 |
| Writer guard | inventory FG import, adjust, reject → read `integration_stock_locations` (direct query, A02) | each FG write at an outlet | outlet `FOR SHARE` | 2 |
| Outlet guards | outlet soft delete (409); outlet clean (skip) | delete, clean trash | outlet `FOR UPDATE`; FK `Restrict` | 2 |
| FG clean guard | inventory FG clean → skip FG with an FG stock movement | clean trash | forecast rows, then FG `FOR UPDATE` | 2 |

No BullMQ job. The request is synchronous (J02).

## Effects on other modules

- Forecast: the opening stock sums FG GOOD of every location (`forecast.stock.shared.ts:12-34`). POS sales now lower it within minutes. A negative outlet balance lowers it too.
- K4 risk: goods that arrive at an outlet (`transfer_in`) stay in the source ERP warehouse until its next import or adjust, so the forecast counts them twice in that window.
- Known limit: readers take the UTC month as "current". From 00:00 to 07:00 Jakarta on the first day of a month, they read the previous month row.
