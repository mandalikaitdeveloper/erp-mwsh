# Integration — Stock documents — Flows

> Item master (2026-11): a stock document posts to `item_stocks` through the ledger under the item lock. The SKU resolves through `item_sku_registry`; the wire shape is unchanged. The quantity bound is `Decimal(18,2)`, no longer a 32-bit integer ([item master](../../inventory/item-master/README.md): IM8, IM23). Text below that names `fg_stocks` describes the state before the release.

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
        A->>D: one transaction: key lock, replay check, checks, header, postStockEntries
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
    TX --> K[Advisory lock on client + document_id]
    K --> R2{Header exists now?}
    R2 -- yes --> RP3[Rollback; answer replayed or 409]
    R2 -- no --> L[Plan 2: lock outlet row FOR SHARE]
    L --> CH{Outlet exists, not in trash,<br/>plan 2: set on this client?<br/>FG codes known?}
    CH -- no --> E422[422 VALIDATION_ERROR, rollback]
    CH -- yes --> H[Insert header]
    H --> Z{Any nonzero line?}
    Z -- no --> CM[Commit, activity log, 200 applied]
    Z -- yes --> P[postStockEntries: FG locks in id order,<br/>key per line, negative allowed,<br/>one insert for all movements]
    P -- unique hit on movement_id --> E422
    P --> CM
```

- The first replay check answers a plain resend without a transaction. The advisory lock serializes parallel requests with the same key. The second check, under the lock, sees a header that committed in between, so a retry never gets a 422 for a document that is already applied (BR2).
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
| `opening` | ± (POS live − sum of every earlier POS ledger movement, BR10) | any |
| `write_off` | − | `qty ≤ 0` |

Plan 1 posts every line as sent. Plan 2 first checks each line against the sign of its kind; a wrong sign answers 422 on `lines.<n>.qty`, and nothing is written. The movement `type` is `OUT` for a negative delta and `IN` for a positive one; `reason` holds the kind. A transfer between two outlets is two documents with the same `ref.id`.

## Cutover runbook

Run it once per outlet before the POS relay sends its first document. With plan 2, ERP enforces step 5. A deployment that runs only plan 1 keeps step 5 as an operating rule.

1. ERP: create client `pos_<brand>` with the scopes "Katalog (baca)", "Stok outlet (baca)", and "Dokumen stok (tulis)". Create the API key and hand it over through a secret channel.
2. POS: map the outlets before the first catalog pull, import the SKU mapping, and leave the warehouses unmapped.
3. POS: check that every ledger movement of the outlet has an outbox row, also the rows written before the outbox existed (POS migrations 0064 → 0065). The `opening` subtracts all of them.
4. ERP: run an FG stock import with QTY 0 for every FG with a balance at the outlet, in the current month. The import sets only that month and does not move a later month, so no later month may hold a row. Months before it keep their old rows plus the POS deltas; only the current balance is exact. No ERP writer can write a month after the current business month, the Asia/Jakarta month (`assertWithinCorrectionWindow`, `inventory/fg/stock/stock.service.ts:77-84`; `@erp/shared/lib/period-month`). Such a row comes only from a stock document dated in a later month; plan 1 had no limit on future dates. Before step 5, the ERP team runs the check below. If it returns a row, stop the cutover: no screen can set a later month.

   ```sql
   SELECT period_month, COUNT(*) FROM fg_stocks
   WHERE location_id = (SELECT id FROM outlets WHERE code = '<outlet code>')
     AND period_month > date_trunc('month', now() AT TIME ZONE 'Asia/Jakarta')
   GROUP BY period_month;
   ```
5. ERP: set the outlet on the client in the dialog "Ubah Client" (plan 2). ERP then refuses FG adjust and reject there and skips its import rows. Plan 1 only: stop them by operating rule.
6. POS: switch on the relay. The backlog may arrive in any order.
7. Check, after the backlog is empty: `GET /outlets/{code}/stock` equals the POS live stock per FG.

Why it is correct: after step 4 the outlet balance is 0. Every POS document adds its delta. The `opening` line is `live − sum of every earlier POS ledger movement`. Those earlier movements also arrive (step 3), so the sum of all deltas equals the POS live stock. Deltas commute, so the arrival order does not matter. Until the backlog is complete, the balance is partial (BR10, AC4).

## Plan 2: outlets of a client

```mermaid
stateDiagram-v2
    [*] --> ERP_writes: outlet exists
    ERP_writes --> Client_writes: admin adds the outlet in the client dialog
    Client_writes --> ERP_writes: admin removes it, or unticks the scope
```

The client dialog sends `scopes` and `stock_outlet_codes` with the existing `PUT /api/app/integration-clients/:code` (and `POST` for a new client). In one transaction the service:
1. locks the client row `FOR NO KEY UPDATE`, so saves of one client run one after another. This lock does not block the `KEY SHARE` lock that the foreign key check of a document header takes, so a save and a posting cannot deadlock;
2. reads the current scopes and active outlets, then computes the desired set: the sent `stock_outlet_codes`; or, when the field is absent, the current set; or the empty set when the scope is removed;
3. refuses outlets without the scope (422);
4. locks the outlet rows that change, `FOR UPDATE` in id order, then checks that each added outlet still exists under the requested code and is not in trash (404);
5. inserts the new assignments (partial unique on active rows → 409 `STOCK_LOCATION_ALREADY_ASSIGNED` with the outlet code) and sets `removed_at` and `removed_by` on the removed ones;
6. updates the client.

The controller then writes one summary activity log row, as today. The assignment rows hold the full list of changes (BR18).

Deploy of plan 2 (the migration assigns nothing):
1. POS pauses the relay (`ERP_RELAY_ENABLED=false`); new documents wait in the POS outbox.
2. Deploy plan 2.
3. A read-only preflight query lists candidates: per outlet with documents, every client that posted there, with its latest header `created_at` (ties by header `id`). Run `bun scripts/integration-stock-preflight.ts` in `apps/api`.
4. The admin confirms the active owner of each outlet and sets it in the client dialog.
5. POS resumes the relay. A document for an outlet without an assignment now answers 422 (AC16).

The outlet-code contract (PR #171 review, 2026-10-26) replaced `location.slug` with `location.code` before any POS relay went live. A document applied before that change keeps its old request hash, which covers `location.slug`. A resend of the old body fails validation (422 on `location.code`). A resend with `location.code` answers 409 `IDEMPOTENCY_CONFLICT`. The stock stays as applied. Clear such test documents with the demo data, or let the POS dead-letter them.

While a client writes an outlet:
- FG stock import skips each row of that outlet with a warning in the job result.
- FG adjust and FG reject answer 409 `STOCK_LOCATION_INTEGRATION_MANAGED`.
- Moving the outlet to trash answers 409 `OUTLET_INTEGRATION_ASSIGNED`. Outlet clean skips every outlet with an assignment row.
- Changing the outlet code answers 409 `OUTLET_CODE_LOCKED_BY_INTEGRATION` (BR20). Other outlet fields still save.

## Lock order

The order extends the contract in `apps/api/src/lib/stock-ledger.ts:46`. Every path takes the locks in this order:

1. Domain and document locks: the advisory lock per (client, `document_id`) of a stock document; the client row `FOR NO KEY UPDATE` of a client save (plan 2). The `KEY SHARE` lock of a header foreign key check is compatible with it.
2. Plan 2: the outlet row, `FOR SHARE` by each writer that checks the assignment; `FOR UPDATE` by a client save that changes it, by an outlet delete, and by an outlet update (the code lock, BR20). Warehouses keep their existing `FOR SHARE`.
3. Every FG row of the posting `FOR UPDATE` in id order (existing in `postStockEntries`).
4. The balance rows in entity, location, condition, month order.

Plan 2 FG clean trash follows the same order. It keeps its existing lock on every forecast row of the trashed FG (all statuses, `fg.service.ts:497`), then locks the trashed FG rows, then reads the FINALIZED forecasts and the movement history, then deletes only FG without either. Every FG writer holds the FG row lock while it writes a movement, so clean never misses a parallel movement.

## Jobs and cross-module calls

| Name | Caller → callee | Trigger | Lock / idempotency key | Plan |
|---|---|---|---|---|
| Post a document | integration `stock-document` service → `postStockEntries` (`src/lib/stock-ledger.ts`) | `POST /stock-documents` | advisory lock per key; FG `FOR UPDATE`; `(client_id, document_id)`; `(idempotency_scope, idempotency_key)` per line | 1 |
| Ledger options | `postStockEntries` gains an idempotency key per entry, a negative-balance option (string union, G09), and one insert for all movements of a posting; the caller skips the call when no line is nonzero | each posting | unchanged | 1 |
| Readers | integration outlet stock, outlet stock view, FG stock list → `qty <> 0` (BR19) | each read | — | 1 |
| Outlets of a client | integration-client save → `integration_stock_locations` | `POST /api/app/integration-clients`, `PUT /api/app/integration-clients/:code` | client `FOR NO KEY UPDATE`, then outlet `FOR UPDATE` | 2 |
| Writer guard | inventory FG import, adjust, reject → read `integration_stock_locations` (direct query, A02) | each FG write at an outlet | outlet `FOR SHARE` | 2 |
| Outlet guards | outlet soft delete (409); outlet clean (skip) | delete, clean trash | outlet `FOR UPDATE`; FK `Restrict` | 2 |
| FG clean guard | inventory FG clean → skip FG with an FG stock movement | clean trash | forecast rows, then FG `FOR UPDATE` | 2 |

No BullMQ job. The request is synchronous (J02).

## Effects on other modules

- Forecast: the opening stock sums FG GOOD of every location (`forecast.stock.shared.ts:12-34`). POS sales now lower it within minutes. A negative outlet balance lowers it too.
- K4 risk: goods that arrive at an outlet (`transfer_in`) stay in the source ERP warehouse until its next import or adjust, so the forecast counts them twice in that window.
- Current month: stock readers, ERP writers, and stock documents (BR12) all take the Asia/Jakarta business month (`@erp/shared/lib/period-month`, issue #140).
