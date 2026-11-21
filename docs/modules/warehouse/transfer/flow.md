# Warehouse transfer — Flows

Every item below has the status `planned`.

## Status lifecycle

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> PENDING_SEND_APPROVAL: submit, switch on
    DRAFT --> PACKING_LIST: submit, switch off
    PENDING_SEND_APPROVAL --> PACKING_LIST: approve
    PENDING_SEND_APPROVAL --> DRAFT: reject with reason
    PACKING_LIST --> PREPARED: prepare
    PREPARED --> PREPARED: prepare again
    PREPARED --> IN_TRANSIT: send
    IN_TRANSIT --> COMPLETED: open difference of every line is 0
    DRAFT --> CANCELLED: cancel
    PENDING_SEND_APPROVAL --> CANCELLED: cancel
    PACKING_LIST --> CANCELLED: cancel
    PREPARED --> CANCELLED: cancel
    COMPLETED --> [*]
    CANCELLED --> [*]
```

| Transition | Who | Guard | Side effects | Status |
|---|---|---|---|---|
| create, edit (DRAFT) | `warehouse:transfer:write` | BR1–BR4; edit needs `expected_version` | event row; activity log | planned |
| DRAFT → PENDING_SEND_APPROVAL or PACKING_LIST | `warehouse:transfer:write` | at least one line; the send switch is read once and stored on the transfer (BR7, BR21) | event row; activity log | planned |
| PENDING_SEND_APPROVAL → PACKING_LIST | `warehouse:transfer:approve-send` | the actor is not the maker and not the last editor (BR6) | event row; activity log | planned |
| PENDING_SEND_APPROVAL → DRAFT | `warehouse:transfer:approve-send` | reason required; same actor rule | event row; activity log | planned |
| PACKING_LIST or PREPARED → PREPARED | `warehouse:transfer:prepare` | 0 ≤ prepared ≤ requested per line (BR9) | event row; activity log | planned |
| PREPARED → IN_TRANSIT | `warehouse:transfer:send` | prepared total > 0; both Warehouses active with the `STANDARD` role; source stock covers each line (BR10, BR11) | one posting: source −qty, system Warehouse +qty; `sent_qty` set; event row; activity log | planned |
| any state before IN_TRANSIT → CANCELLED | `warehouse:transfer:write` | reason required | event row; activity log; no stock change | planned |
| IN_TRANSIT → COMPLETED | system, inside the write that closes the last difference | every line: sent = received + returned + lost, and `pending_qty` = 0 (BR18) | event row | planned |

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

| Step | Who | Guard | Stock posting | Status |
|---|---|---|---|---|
| Save a receipt check | `warehouse:transfer:receive` | no other check waits; 0 ≤ quantity ≤ open difference per line; total > 0 (BR12) | switch off: system Warehouse −qty, destination +qty. Switch on: none; `pending_qty` rises | planned |
| Approve a receipt check | `warehouse:transfer:approve-receive` | the actor did not enter the check (BR13) | system Warehouse −qty, destination +qty; `pending_qty` falls; `received_qty` rises (BR14) | planned |
| Reject a receipt check | `warehouse:transfer:approve-receive` | reason required | none; `pending_qty` falls; a new check can be saved (A5) | planned |
| Record a return or a loss | `warehouse:transfer:receive` | quantity ≤ open difference of the line; reason required | none; `pending_qty` rises | planned |
| Confirm a return | `warehouse:transfer:send` | the source Warehouse is active | system Warehouse −qty, source +qty; `returned_qty` rises (BR16) | planned |
| Approve a loss | `warehouse:transfer:approve-loss` | the actor did not record the loss and did not enter a receipt check of this transfer (BR17) | system Warehouse −qty with the reason; `lost_qty` rises | planned |
| Reject a loss, cancel a waiting outcome | `warehouse:transfer:approve-loss`; `warehouse:transfer:receive` | reason required for a reject | none; `pending_qty` falls | planned |

Every posting is one call of `postStockEntries` with one `posting_group_id` in the transaction
of its status write. The posting period is the server business date (A12). Each line keeps its
`stock_condition` on both sides (BR4).

Lock order (L061, D14): the transfer row `FOR UPDATE`, then the Warehouses in sorted id order
through `lockStockWarehouse` (source, destination, and the system Warehouse), then the ledger
order of `apps/api/src/lib/stock-ledger.ts:53-65`. The transfer row lock is a domain lock, the
first group of that order.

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
    M->>A: create draft, submit
    H->>A: approve (switch on)
    S->>A: prepare quantities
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
| No BullMQ job | – | Every step is one request with at most 100 lines (A1) | planned |
| `postStockEntries` (`apps/api/src/lib/stock-ledger.ts:240`) | send, accepted receipt, confirmed return, approved loss | New caller; the function does not change | planned |
| Document number issuer | create | `StockDocumentSequence` with the type `TRF`. The private issuer of the FG reject service (`inventory/fg/stock/reject/reject.service.ts:124-137`) moves to `apps/api/src/lib/`; the FG reject service calls the shared one | planned |
| Warehouse archive guard | Warehouse soft delete | `warehouse.service.ts` refuses the archive while an open transfer names the Warehouse (A9). Both are in the `warehouse` module | planned |
| Reserved slug | Warehouse create | The slug generator skips `transfer` (`warehouse.service.ts:114-120`), because `/warehouse/transfer` is a static path | planned |
| System Warehouse in other modules | – | See the "Affected readers and writers" table | planned |

## Affected readers and writers of the system Warehouse

The system Warehouse has an empty `type`. Every writer and picker that filters
`type has RAW_MATERIAL` or `type has FINISH_GOODS` skips it with no change. `feature-plan` checks
each file of this list (L104).

| Code | Effect | Change |
|---|---|---|
| Forecast and RM Recommendation stock (`forecast/internal/forecast.stock.shared.ts:18-25`, `:44-55`, `:73-92`; `forecast/rm/internal/rm-planning.scope.shared.ts:46-53`) | Count GOOD rows of every location that is not `QC_INCOMING`, so the stock in transit stays counted (BR24) | none |
| Stok RM and Stok FG lists and summaries (`inventory/rm/stock/stock.service.ts:284-312`, `inventory/fg/stock/stock.service.ts`) | The location breakdown shows one row "Dalam Perjalanan" (BR25). The location filter lists skip it (`type has …`, `rm/stock/stock.service.ts:229`) | none expected; a test proves it |
| Manual adjust, FG reject, stock imports (`rm/stock/stock.service.ts:487`, `fg/stock/stock.service.ts:498`, `reject.service.ts:101`, `*/import/import.service.ts`) | Find a Warehouse by `type has …`; the system Warehouse is never found | none; a test proves a refused adjust |
| PO destination, QC incoming, QC handover (`purchase/po/po.service.ts`, `lib/warehouse-destination.ts:5-15`) | Choose by type | none expected; verified in the plan |
| Warehouse module (`warehouse/warehouse.service.ts`) | List and detail would show the row; update, delete, and restore would change it | hide it from the list; refuse the writes; refuse a create or update with `IN_TRANSIT` |
| Integration Warehouse list (`modules/integration/warehouse/warehouse.service.ts:49`, `packages/shared/src/integration/warehouse/warehouse.schema.ts`, `apps/api/src/lib/integration-openapi.ts`) | A deployed client may parse the role with the old enum | hide the system row from the integration reply; the published enum stays as it is (H06) |
| Web Warehouse screens (`apps/web/src/features/warehouse/warehouse.constants.ts`, `warehouse-form-dialog.tsx`) | Role labels and the role choice | add the label; the form does not offer `IN_TRANSIT` |
| Test reset (`apps/api/src/test/setup.ts` → `resetDatabase()`) | Deletes Warehouse rows | keep or re-create the system row; the plan decides (L137) |
