# Warehouse stock opname — Flows

Status of every item in this file: implemented ([plan](../../../plans/2026-11-22-stock-opname-gudang.md)).

## Status lifecycle

```mermaid
stateDiagram-v2
    [*] --> PLANNED: create plan (write)
    PLANNED --> PLANNED: edit plan (write)
    PLANNED --> COUNTING: Mulai hitung (write, PJ)
    COUNTING --> COUNTED: Selesai hitung, all within tolerance
    COUNTING --> WAITING_APPROVAL: Selesai hitung, one item outside
    WAITING_APPROVAL --> COUNTING: Kembalikan (approve, not PJ)
    COUNTED --> POSTED: Posting (write, PJ)
    WAITING_APPROVAL --> POSTED: Approve (approve, not PJ)
    PLANNED --> CANCELLED: Batalkan
    COUNTING --> CANCELLED: Batalkan
    COUNTED --> CANCELLED: Batalkan
    WAITING_APPROVAL --> CANCELLED: Batalkan
    POSTED --> [*]
    CANCELLED --> [*]
```

`COUNTING`, `COUNTED`, and `WAITING_APPROVAL` are the active statuses: they hold the freeze
(BR9) and the one-per-Warehouse index (BR6).

| Transition | Who | Guard | Side effects |
|---|---|---|---|
| create → `PLANNED` | `warehouse:opname:write`, scope | Warehouse `STANDARD`, not deleted (BR1); PJ valid (BR2); `stock_period` is the month of `scheduled_on` or the next one (BR3) | number `SO-YYYYMM-NNNNN`; copy `opname_tolerance_pct` (BR4); activity log |
| `PLANNED` → `PLANNED` (edit) | write, scope | status `PLANNED` (BR5); same checks as create; the Warehouse and the tolerance do not change | activity log |
| `PLANNED` → `COUNTING` | the PJ | today (Asia/Jakarta) ≥ `scheduled_on` (BR7); `stock_period` is the count month or the next one (BR3); no other active opname (BR6) | `count_month` = today's month; `count_round` = 1; snapshot (below); the freeze starts; activity log |
| `COUNTING` → `COUNTED` or `WAITING_APPROVAL` | the PJ | every item has `counted_qty` (BR13) | result computed (BR14–BR16); `COUNTED` when every item is within the tolerance, else `WAITING_APPROVAL` (BR17); activity log |
| `WAITING_APPROVAL` → `COUNTING` (return) | `warehouse:opname:approve`, scope, not the PJ | note not empty | `StockOpnameDecision` `RETURN`; `count_round` + 1; the freeze stays (BR19); activity log |
| `COUNTED` → `POSTED` | the PJ | status `COUNTED` | posting (below); activity log |
| `WAITING_APPROVAL` → `POSTED` | `warehouse:opname:approve`, scope, not the PJ | status `WAITING_APPROVAL` | `StockOpnameDecision` `APPROVE`; posting (below); activity log |
| `PLANNED` → `CANCELLED` | `warehouse:opname:write`, scope (the planner or the PJ, ASSUMPTION A1) | reason not empty | activity log |
| active → `CANCELLED` | the PJ with write, or `warehouse:opname:approve` with scope (BR23) | reason not empty | the freeze ends; no balance changes; activity log |

A wrong status answers 409 `STOCK_OPNAME_STATUS_CONFLICT`. Post and approve carry an
`idempotency_key` (S11, [api.md](api.md)): a replay with the same key and payload returns the
first result, and a new key on a posted opname gets the 409. The balances move once (AB2).

## Lock order

Every opname transaction follows the ledger lock order (`apps/api/src/lib/stock-ledger.ts:54-65`):

1. The opname row `FOR UPDATE` (domain lock, level 1). Every state change starts with it, so two
   actions on one opname run one after the other.
2. The Warehouse row (level 2):
   - "Mulai hitung" takes `FOR NO KEY UPDATE`. It waits for every posting that holds the share
     lock, and blocks new ones until it commits. `NO KEY` keeps foreign-key inserts that point at
     the Warehouse (a PO, a receipt) free.
   - Posting and approve take `FOR SHARE` through `lockStockWarehouse`, like every other writer.
3. Item parent rows and balance rows: inside `postStockEntries` and the new period opener.

## Freeze guard (BR9)

The guard lives in `postStockEntries`, so every present and future caller passes it. For each
entry location that is a Warehouse, it reads the active opname of that Warehouse. If one exists
and it is not `context.stock_opname_id`, the whole posting fails with 409
`STOCK_WAREHOUSE_FROZEN`. The message names the Warehouse and the opname number.

Every Warehouse writer takes the Warehouse share lock before it posts, so the guard is correct.
Verified writers (2026-11-22): FG and RM adjust, FG reject, QC handover, QC issue, QC incoming, and
`incoming-arrival.shared.ts`. "Mulai hitung" holds the stronger lock while it inserts the
active row, so a writer either commits before the snapshot (and is in it) or sees the active row
(AB3). Outlet postings of the integration API have no Warehouse location and pass.

`QC_INCOMING` Warehouses never get an opname (BR1), so QC incoming and QC issue are never
frozen. QC handover into a `STANDARD` Warehouse is frozen (AC12).

The legacy receipt reversal (`purchase/po/receipt/receipt.service.ts`) writes `rm_stocks` without
`postStockEntries`. It calls the exported guard `assertWarehouseNotFrozen` after its Warehouse lock
(security review M1, L181). A Warehouse with an active opname refuses a soft delete and a `stock_role`
change with 409, checked after the Warehouse row lock (security review L5).

## Snapshot (BR8, user design answer 2026-11-22)

Inside the "Mulai hitung" transaction, after the Warehouse lock:

1. Select every active item of the Warehouse types: FG for `FINISH_GOODS`, RM for
   `RAW_MATERIAL`, both for a Warehouse with both (ASSUMPTION A4).
2. For each item, `system_qty` = the GOOD balance that the ledger uses for the count month: the
   row of the count month, else the latest earlier row, else 0. This is the value that
   `postStockEntries` opens a missing month with (`stock-ledger.ts:263-265`). One query with
   `DISTINCT ON` per item, no loop (D09).
3. Insert every item row in one statement.

The stock screens show a month without its own row as 0 "Belum SO bulan ini". The snapshot does
not use that display value: with it, the posting would add the full count on top of the carried
balance.

## Posting (BR20–BR22)

```mermaid
sequenceDiagram
    actor U as PJ or approver
    participant W as apps/web
    participant A as apps/api
    participant L as lib/stock-ledger
    U->>W: Posting / Approve (confirm)
    W->>A: POST /api/app/warehouse/stock-opname/:slug/post or /approve
    A->>A: lock opname FOR UPDATE, check status and actor
    A->>L: lockStockWarehouse (FOR SHARE)
    A->>L: postStockEntries(GOOD deltas into count_month, stock_opname_id), only when one delta exists
    A->>L: openStockPeriods(count_month and stock_period rows of every item)
    A->>A: status POSTED, posting_group_id, decision APPROVE when approved
    A->>A: logActivity in the same transaction
    A-->>W: 200 detail
```

1. Entries: one GOOD entry per item with a difference ≠ 0, delta = `counted_qty − system_qty`,
   `period_month` = `count_month`, reason `Stock Opname <document_number>`, one
   `posting_group_id`. The ledger moves every later row by the same delta (BR21, AC30).
2. Items without a difference write no movement (BR20). When no item has a difference, the
   service skips `postStockEntries`: it refuses an empty entry list (`stock-ledger.ts:240`). The
   posting still runs steps 3 and 4, so an opname without any difference ends `POSTED` with
   every month row open. It keeps its `posting_group_id`, which then has no movement.
3. New ledger helper `openStockPeriods`: for each item and each month in {`count_month`,
   `stock_period`} without a GOOD row, it inserts the row at the ledger balance of that month,
   with no movement. It takes the item parent locks like `postStockEntries`. After it, the count
   month row of every item equals its counted quantity, and the period month row too.
4. The status becomes `POSTED` in the same transaction: the freeze ends at the commit (BR22).
5. The posting runs in the request, not in a BullMQ job: at most about 450 items, and the ledger
   writes them in a few batch statements (SOP decisions, J02).

A posting that would make a later month negative fails with 400 `STOCK_INSUFFICIENT` and
changes nothing (ledger rule). The PJ or the approver then cancels and plans a recount.

## Count entry and CSV (BR11, BR12)

- `PUT /:slug/counts` writes the given items in one statement (`UPDATE … FROM (VALUES …)`), with
  `counted_by_id` and `counted_at`. The last value of an item wins (AC15). One activity log row
  per request.
- `POST /:slug/counts/preview` parses the file in memory and writes nothing. The client sends the
  valid rows to `PUT /:slug/counts` ("Terapkan"). A file of 2,000 lines needs no queue (J02).

## Jobs and cross-module calls

| Name | Queue | Trigger | Lock / idempotency key | Retry |
|---|---|---|---|---|
| none | – | Start, counts, and posting run in the request (J02) | opname row lock; status guard; create idempotency key | – |

| Change in another module | What | Why |
|---|---|---|
| `apps/api/src/lib/stock-ledger.ts` | Freeze guard in `postStockEntries` with `context.stock_opname_id`; new `openStockPeriods` | BR9, BR20, BR21 |
| `apps/api/src/lib/` (new file) | The monthly stock document number allocator moves out of `reject.service.ts` and gains `SO` | second use (DRY) |
| `inventory/fg/stock`, `inventory/rm/stock` (API and web) | Remove the import route, controller, service, bulk upsert, queue, worker registration, pages, sidebar links | BR25 |
| `warehouse` (API and web) | Reserved slug; `opname_tolerance_pct` in the detail; tolerance line and dialog | BR24 |
| `packages/shared/src/rbac/` | Four keys, their levels, their prerequisites | BR26 |
| Callers of `postStockEntries` | No code change; each gets the 409 of the guard. Their screens show the server message | BR9 |

Rollout note: before the deploy that removes the import queues, the stock import queues must be
empty. A job left in `FG_STOCK_IMPORT` or `RM_STOCK_IMPORT` finds no worker.
