# Warehouse transfer — Flows

Every item below has the status `implemented` (plan `docs/plans/2026-11-21-warehouse-transfer.md`),
and the items of the revision 2026-11-22 are `implemented` (plan `docs/plans/2026-11-22-warehouse-transfer-scope-supply.md`).

## Status lifecycle

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> PACKING_LIST: submit
    PACKING_LIST --> PREPARED: prepare
    PREPARED --> PREPARED: prepare again
    PREPARED --> PENDING_SEND_APPROVAL: request send, switch on
    PREPARED --> READY_TO_SEND: request send, switch off
    PACKING_LIST --> PENDING_SEND_APPROVAL: request send with items, switch on
    PACKING_LIST --> READY_TO_SEND: request send with items, switch off
    PENDING_SEND_APPROVAL --> READY_TO_SEND: approve
    PENDING_SEND_APPROVAL --> PREPARED: reject with reason
    READY_TO_SEND --> IN_TRANSIT: send
    IN_TRANSIT --> COMPLETED: open difference of every line is 0
    DRAFT --> CANCELLED: cancel
    PACKING_LIST --> CANCELLED: cancel
    PREPARED --> CANCELLED: cancel
    PENDING_SEND_APPROVAL --> CANCELLED: cancel
    READY_TO_SEND --> CANCELLED: cancel
    COMPLETED --> [*]
    CANCELLED --> [*]
```

"Preparers" are every actor of a prepare event or a request-send event of the transfer, at any
time (BR6, A15). The guard reads them from `stock_transfer_events`. The maker and the editors of
the draft are not preparers.

| Transition | Who | Guard | Side effects | Status |
|---|---|---|---|---|
| create, edit (DRAFT) | `warehouse:transfer:write` | BR1–BR4; both Warehouses locked `FOR SHARE` in sorted id order, then checked: not trashed, `STANDARD`, the type of the entity; edit needs `expected_version` | event row; activity log | implemented |
| DRAFT → PACKING_LIST | `warehouse:transfer:write` | at least one line | event row; activity log | implemented |
| PACKING_LIST or PREPARED → PREPARED | `warehouse:transfer:prepare` | 0 ≤ prepared ≤ requested per line (BR9) | event row; activity log | implemented |
| PACKING_LIST or PREPARED → PENDING_SEND_APPROVAL or READY_TO_SEND (request-send) | `warehouse:transfer:prepare` | with `items`: the prepare guard first (BR9), in the same transaction; then prepared total > 0 (BR10); shared policy lock, then the send switch is read once and stored on the transfer (BR7, BR21). A refused request changes nothing | event row; activity log | implemented |
| PENDING_SEND_APPROVAL → READY_TO_SEND | `warehouse:transfer:approve-send` | the actor is not a preparer (BR6); a system position does not pass | event row; activity log | implemented |
| PENDING_SEND_APPROVAL → PREPARED | `warehouse:transfer:approve-send` | reason required; the same actor rule | event row; activity log | implemented |
| READY_TO_SEND → IN_TRANSIT | `warehouse:transfer:send` | both Warehouses not trashed, `STANDARD`, with the type of the entity; source stock covers each line (BR10, BR11) | one posting: source −qty, system Warehouse +qty; `sent_qty` set; event row; activity log | implemented |
| any state before IN_TRANSIT → CANCELLED | `warehouse:transfer:write` | reason required | event row; activity log; no stock change | implemented |
| IN_TRANSIT → COMPLETED | system, inside the write that closes the last difference | every line: sent = received + returned + lost, and `pending_qty` = 0 (BR18) | event row | implemented |

## Receipt and difference outcomes (while IN_TRANSIT)

```mermaid
stateDiagram-v2
    state "Receipt check" as R {
        [*] --> PENDING_APPROVAL: save, switch on
        [*] --> ACCEPTED: save, switch off
        PENDING_APPROVAL --> ACCEPTED: approve
        PENDING_APPROVAL --> REJECTED: reject with reason
    }
    state "Return or loss" as O {
        [*] --> PENDING: record
        PENDING --> DONE: confirm (return) or approve (loss)
        PENDING --> REJECTED: reject (loss)
        PENDING --> CANCELLED: cancel by the receiver
    }
```

Free difference of a line = `sent_qty` − `received_qty` − `returned_qty` − `lost_qty` −
`pending_qty` (README → Business rules). Every step below changes the counters and the status in
the transaction of its posting.

| Step | Who | Guard | Counters | Stock posting | Status |
|---|---|---|---|---|---|
| Save a receipt check | `warehouse:transfer:receive` | shared policy lock, then the receive switch is read once and stored on the receipt; no other check waits (A14); 0 ≤ quantity ≤ free difference per line; total > 0 (BR12) | switch on: `pending_qty` rises. Switch off: `received_qty` rises | switch off: system Warehouse −qty, destination +qty. Switch on: none | implemented |
| Approve a receipt check | `warehouse:transfer:approve-receive` | the actor did not enter the check (BR13); the destination Warehouse is not trashed, `STANDARD`, with the type of the entity | `pending_qty` falls; `received_qty` rises | system Warehouse −qty, destination +qty (BR14) | implemented |
| Reject a receipt check | `warehouse:transfer:approve-receive` | reason required; the actor did not enter the check (BR13) | `pending_qty` falls | none; a new check can be saved (A5) | implemented |
| Record a return or a loss | `warehouse:transfer:receive` | quantity ≤ free difference of the line; reason required | `pending_qty` rises | none | implemented |
| Confirm a return | `warehouse:transfer:send` | the source Warehouse is not trashed, `STANDARD`, with the type of the entity | `pending_qty` falls; `returned_qty` rises | system Warehouse −qty, source +qty (BR16) | implemented |
| Approve a loss | `warehouse:transfer:approve-loss` | the actor did not record the loss and did not enter a receipt check of this transfer (BR17) | `pending_qty` falls; `lost_qty` rises | system Warehouse −qty with the reason | implemented |
| Reject a loss | `warehouse:transfer:approve-loss` | reason required; the same actor rule as the approval (BR17) | `pending_qty` falls | none | implemented |
| Cancel a waiting outcome | `warehouse:transfer:receive` | the outcome is `PENDING` | `pending_qty` falls | none | implemented |

A system position passes the permission check of each step and does not pass its actor rule.

Every posting is one call of `postStockEntries` with one `posting_group_id` in the transaction
of its status write. The posting period is the server business date (A12). Each line keeps its
`stock_condition` on both sides (BR4).

Lock order (L061, D14):

1. The approval policy advisory lock: shared for a request-send and for a saved receipt check,
   exclusive for a policy change. Same pattern as
   `apps/api/src/modules/application/purchase/internal/purchase-approval-policy.shared.ts:15-22`,
   with its own lock key.
2. The transfer row `FOR UPDATE`.
3. The Warehouses in sorted id order through `lockStockWarehouse` (`FOR SHARE`): source,
   destination, and the system Warehouse when the step posts stock.
4. The ledger order of `apps/api/src/lib/stock-ledger.ts:53-65`.

### Scope and route checks inside the lock order (revision 2026-11-22)

Status: implemented. Rules: README BR28–BR31,
BR34. The scope comes from `resolveWarehouseScope` of the request actor; no extra query reads it.

Write on an existing transfer (`withTransfer`):

1. The approval policy advisory lock, when the step takes it.
2. The transfer row `FOR UPDATE`. A missing slug answers 404.
3. The scope check on the locked row: neither side in scope answers 404 (BR31); the side of the
   action not in scope answers 403 `STOCK_TRANSFER_SCOPE_FORBIDDEN` (BR29, BR30, A16).
4. The replay check of the idempotency key (A23: after the scope check, AB16).
5. The status and the version (D12), then the actor rules (BR6, BR13, BR17).
6. The Warehouses `FOR SHARE` in sorted id order. Edit and submit then check BR2 and BR3, and read
   the supply relation of the source and the destination (BR34). An edit that changes the source
   checks the scope of the new source before the Warehouse locks (A17).
7. The ledger order, for a step that posts stock.

Create: the source slug in the actor's scope, else 400 "Gudang tidak ditemukan" (A17), before any
transaction or lock; then the idempotency key lock; the replay check; the Warehouses `FOR SHARE`;
BR2, BR3; the supply relation (BR34); the lines and the number. The scope check reads only the
token, so an out-of-scope request takes no database lock.

Reads: the list adds `source_warehouse.slug in <slugs> OR destination_warehouse.slug in <slugs>`
to the `where` of the page, the total, and the grouped counts, so a filter never widens the scope
(AB13). The detail and the print read by slug with the same condition and answer 404 when no row
matches.

The supply relation and the transfer meet on the Warehouse rows. A relation edit locks every
Warehouse that it names `FOR UPDATE` in sorted id order before it writes
([supply/flow.md](../supply/flow.md)). A create, edit, or submit holds `FOR SHARE` on its source and
destination while it reads the relation, so the check and a removal never both commit.

```mermaid
sequenceDiagram
    actor S as Actor
    participant A as transfer service
    participant D as Postgres
    S->>A: POST /:slug/send
    A->>D: transfer row FOR UPDATE
    A->>A: source in scope? (403 or 404)
    A->>D: replay check
    A->>A: status, version, actor rules
    A->>D: Warehouses FOR SHARE, sorted id
    A->>D: postStockEntries
```

The Warehouse writes (`softDelete`, `update`, `clean`) lock the Warehouse row `FOR UPDATE`
(`warehouse.service.ts:313-315` update, `:542` soft delete, `:584` clean) and then read `stock_transfers`. A transfer create or edit
holds the `FOR SHARE` lock when it reads the Warehouse, so the two never both commit.

## Idempotency

Every write stores one `stock_transfer_events` row with `idempotency_scope`
(`<action>:<actor id>`), `idempotency_key`, and `request_hash`, in the transaction of its effect.
A replay finds the event and returns the first result with `replayed: true`. The same key with
another payload answers 409 `IDEMPOTENCY_CONFLICT`. Same pattern as the QC audit events
(`apps/api/src/modules/application/qc/internal/qc.shared.ts:139-241`). A policy change stores
the same three fields on its change row.

## Main flow

```mermaid
sequenceDiagram
    actor M as Maker
    actor H as Head of source
    actor S as Source staff
    actor D as Destination staff
    actor K as Head of destination
    participant A as apps/api
    participant L as stock ledger
    M->>A: create draft, submit (packing list)
    S->>A: prepare quantities, request send
    H->>A: approve (switch on)
    S->>A: send
    A->>L: source -qty, Dalam Perjalanan +qty
    D->>A: receipt check
    K->>A: approve receipt (switch on)
    A->>L: Dalam Perjalanan -qty, destination +qty
    D->>A: record return or loss for the difference
    S->>A: confirm return
    A->>L: Dalam Perjalanan -qty, source +qty
    A->>A: every difference 0, then COMPLETED
```

## Jobs and cross-module calls

| Name | Trigger | Detail | Status |
|---|---|---|---|
| Month carry of the system Warehouse (BR27) | BullMQ repeatable job, daily at 00:05 `Asia/Jakarta`, fixed `jobId`, queue named in `QUEUES` (J07, J09) | Two passes, one for `rm_stocks` and one for `fg_stocks`. Each pass works in chunks of at most 500 items, one transaction per chunk (C05, D03). In a chunk: lock the item parent rows `FOR UPDATE` in sorted id order (level 3 of `apps/api/src/lib/stock-ledger.ts:53-65`); then, per item and condition, read the latest row of the system Warehouse with `period_month` before the current month; keep it only when its `qty` is above 0 and no row of the current month exists; insert the kept rows in one statement with `qty` and `qty_before` equal to that balance and `ON CONFLICT DO NOTHING` (D09, J03). The parent lock is the lock of `postStockEntries`, so a posting and the carry never both write the month row of one item, and the carry never reads a balance that a posting in flight changes. An item whose latest earlier balance is 0 gets no row. No stock movement is written, like the stock import of an unchanged balance (`docs/modules/inventory/rm-stock/README.md` BR6). A Redis `SET NX` lock guards the run. The daily schedule repeats a missed run | implemented |
| Month carry lock renewal (be security F7) | each finished chunk of the month carry | The worker renews the TTL of its own lock token after each chunk (compare the token, then extend; same Lua pattern as the release). A failed renewal stops the run before the next chunk; the next daily run continues. The service takes a chunk callback, so it never imports Redis (A02) | implemented |
| Supply relation read (BR34) | create, edit, submit | One query on `warehouse_supplies` for the pair (destination, source) in the transaction of the write, after the Warehouse locks. The `warehouse` module owns the table; the transfer reads it with its own query (A02) | implemented |
| `postStockEntries` (`apps/api/src/lib/stock-ledger.ts:240`) | send, accepted receipt, confirmed return, approved loss | New caller; the function does not change | implemented |
| Document number issuer | create | `StockDocumentSequence` with the type `TRF` and the Jakarta month (A3). The transfer has its own issuer in its service. The FG reject service keeps its private issuer (`inventory/fg/stock/reject/reject.service.ts:124-137`), because the `inventory` module stays as it is (user, 2026-11-21). Follow-up: one shared issuer in `apps/api/src/lib/` when `inventory` is next changed | implemented |
| Warehouse guards | Warehouse soft delete, update, clean | `warehouse.service.ts` refuses an archive, a role change, and a type change that an open transfer needs, and a trash clean while any transfer names the Warehouse (A9). Both are in the `warehouse` module | implemented |
| Reserved slugs | Warehouse create | The slug generator skips `transfer` and `dalam-perjalanan` (`warehouse.service.ts:169-181`) | implemented |

## Affected readers and writers of the system Warehouse

The system Warehouse has an empty `type`. Every writer and picker that filters
`type has RAW_MATERIAL` or `type has FINISH_GOODS` skips it with no change. Each file of this list was checked during the build (L104, L137); the result is in the Change column.

| Code | Effect | Change |
|---|---|---|
| Forecast and RM Recommendation stock (`forecast/internal/forecast.stock.shared.ts:18-25`, `:44-55`, `:73-92`; `forecast/rm/internal/rm-planning.scope.shared.ts:46-53`) | Count GOOD rows of the exact month at every location that is not `QC_INCOMING`, so the stock in transit stays counted (BR24). The month carry job gives the system Warehouse its row in each month (BR27) | none |
| Stok RM and Stok FG lists and summaries (`inventory/rm/stock/stock.service.ts:58-61`, `:136`, `:284-312`, `:396`; `inventory/fg/stock/stock.service.ts:55-58`, `:161`, `:405`) | The location breakdown shows the row "Dalam Perjalanan" (BR25). `qcWarehouseIds()` marks only `QC_INCOMING` as not operational, so the GOOD stock in transit counts in the item total `available_qty` (BR19, user decision) | none (user, 2026-11-21: the `inventory` module stays as it is). Known effect: the GOOD stock in transit counts in the `available_qty` total of an item, on its own location row (AC40) |
| Manual adjust, FG reject, stock imports (`rm/stock/stock.service.ts:487-502`, `fg/stock/stock.service.ts:498-529`, `reject.service.ts:101-111`, `*/import/import.service.ts`, `*/import/bulk/bulk.upsert.ts`) | Find a Warehouse by `type has …`; the system Warehouse is never found | none (the `inventory` module stays as it is); a test in the transfer suite proves that an adjust, a reject, and an import cannot name the system Warehouse |
| PO destination, QC incoming, QC handover (`purchase/po/po.service.ts`, `lib/warehouse-destination.ts:5-15`) | Choose by type | none; the PO and QC suites stay green |
| Warehouse module (`warehouse/warehouse.service.ts:185` list, `:217` detail, `:456` update, `:523` soft delete, `:562` restore, `:578` clean) | List and detail would show the row; the writes would change it; the `stock_role` query filter could select it | list and detail never return it (detail answers 404); the `stock_role` filter accepts `STANDARD` and `QC_INCOMING` only; create and update refuse `IN_TRANSIT`; update, delete, restore, and clean refuse the system row; the guards of "Warehouse guards" above |
| Integration Warehouse API (`modules/integration/warehouse/warehouse.service.ts:49` list, `:73-77` detail; `packages/shared/src/integration/warehouse/warehouse.schema.ts:3`, `:82-83`; `apps/api/src/lib/integration-openapi.ts:665`) | The detail would return the system row with an empty `type` and the new role; the shared enum would change the published OpenAPI enum | list and detail never return the system row; the integration schemas use their own two-value role enum, so the published contract does not change (H06, S24) |
| RBAC permission list (`rbac/permission/permission.service.ts` `listWarehouseItems`) | Would list a `warehouse:read:dalam-perjalanan` key | the query adds `stock_role: { not: "IN_TRANSIT" }`; it inlines the filter because of rule A02 (ADR 0009, decision 4) |
| RBAC Role save (`rbac/role/role.service.ts` `assertWarehouseKeysActive`) | Would accept the key of the system Warehouse | the SQL adds `AND stock_role <> 'IN_TRANSIT'`; the key answers 422 like a missing Warehouse |
| Warehouse stock view (`warehouse/stock/stock.service.ts`) | Would return a stock view for `GET /:slug/stock` of the system Warehouse | the lookup adds `NOT_SYSTEM_WAREHOUSE` from `warehouse.shared.ts`; the route answers 404 |
| Web Warehouse screens (`apps/web/src/features/warehouse/warehouse.constants.ts`, `warehouse-form-dialog.tsx`, `components/detail.tsx:88-93`) | Role labels and the role choice | add the label; the form does not offer `IN_TRANSIT` |
| Test reset (`apps/api/src/test/setup.ts` → `resetDatabase()`) | Deletes Warehouse rows | keeps the system row and resets the policy row (task T7) |

## S7c1: item transfer delta (implemented)

Every item in this section has the status `implemented (docs/plans/2026-12-04-item-stock-s7c1.md)`.
The ledger entries of item stock are in [item-stock flow](../item-stock/flow.md).

### Branch rule by stock domain (A30)

1. Every reused transfer path branches on `stock_domain`.
2. An `ITEM` document uses the item branch of this section.
3. A `LEGACY` document keeps every current path (A30).
4. S7c1 closes the creation of `LEGACY` documents. Existing `LEGACY` documents stay readable.

### Lock order for ITEM steps

The order extends [Scope and route checks](#scope-and-route-checks-inside-the-lock-order-revision-2026-11-22).

Create:

1. The idempotency lock.
2. The Warehouses `FOR SHARE`, sorted by id.
3. The items, sorted, `FOR UPDATE`.
4. The balance rows, `FOR UPDATE`, in key order (item-stock ledger).

Write on an existing transfer:

1. The approval policy advisory lock, when the step takes it.
2. The transfer row `FOR UPDATE`.
3. The scope check, the replay check, the status, the version, and the actor rules.
4. The Warehouses `FOR SHARE`, sorted by id.
5. The items, sorted, `FOR UPDATE`.
6. The balance rows, `FOR UPDATE`, in key order (item-stock ledger).

### Reservation lifecycle

A reservation does not expire. No job releases it.

```mermaid
stateDiagram-v2
    [*] --> DRAFT: create, reserve each line
    DRAFT --> DRAFT: edit, re-size each line by new − old
    DRAFT --> PACKING_LIST: submit, at least one line reserved
    PACKING_LIST --> PREPARED: prepare, prepared ≤ reserved
    PREPARED --> PREPARED: prepare again, prepared ≤ reserved
    PREPARED --> PENDING_SEND_APPROVAL: request send, prepared ≤ reserved
    PREPARED --> READY_TO_SEND: request send, switch off
    PENDING_SEND_APPROVAL --> READY_TO_SEND: approve
    READY_TO_SEND --> IN_TRANSIT: send, post prepared, release rest
    DRAFT --> CANCELLED: cancel, release all
    PACKING_LIST --> CANCELLED: cancel, release all
    PREPARED --> CANCELLED: cancel, release all
    PENDING_SEND_APPROVAL --> CANCELLED: cancel, release all
    READY_TO_SEND --> CANCELLED: cancel, release all
    note right of READY_TO_SEND : Reduce lowers reserved in every status before Send
```

| Step | Who | Guard | Reservation change | Stock posting | Status |
|---|---|---|---|---|---|
| Create | `warehouse:transfer:write` | Each line is active and of type `entity_type`. A line above the available stock (Tersedia) refuses the whole create (AC101–AC103) | `reserve_delta = +qty` for each line | none | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |
| Edit (DRAFT) | `warehouse:transfer:write` | The resulting lines replace the old lines. Available stock excludes the own current reservation. A refusal changes no line and no reservation | `reserve_delta = new − old` for each item, in one transaction | none | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |
| Submit | `warehouse:transfer:write` | Refused when every line has `reserved_qty = 0` (AC109) | none | none | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |
| Prepare, request send | `warehouse:transfer:prepare` | Each `prepared_qty` is at most `reserved_qty` (AC105, AB27) | none | none | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |
| Reduce reservation | `warehouse:transfer:write`, source scope | Statuses before Send. ITEM only. Each target: `prepared_qty` ≤ target < current `reserved_qty`. Reason required (AC108, AC109, AB28) | `reserved_qty` lowered to the target. `requested_qty` and `prepared_qty` do not change | none. Event `RESERVATION_REDUCED` with `details` | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |
| Cancel | `warehouse:transfer:write` | Statuses before Send. Reason required (AC106, AB28) | `reserve_delta = −reserved_qty` for each line. `reserved_qty = 0` | none. No movement | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |
| Send | `warehouse:transfer:send` | A replay posts nothing twice (AC105, AC12) | Source entry: `reserve_delta = −reserved_qty` for the whole line, with `consumes_reservation`. Each line `reserved_qty = 0` | Source entry: qty −prepared. Transit entry: qty +prepared. Movements carry `stock_transfer_id` | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |
| Receipt, return, loss | Existing permissions | Existing statuses, approvals, and scope checks | none | Item ledger postings from or to "Dalam Perjalanan", with `stock_transfer_id` | implemented (docs/plans/2026-12-04-item-stock-s7c1.md) |

### Warehouse type change guard

Every guard that reads open transfers by `entity_type` filters `stock_domain = LEGACY`.
An `ITEM` document does not need the Warehouse type (BR12).
A type change of a Warehouse therefore ignores open `ITEM` documents.

Status: implemented (docs/plans/2026-12-04-item-stock-s7c1.md).
