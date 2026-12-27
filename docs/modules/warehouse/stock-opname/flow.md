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

## S7c2: item opname flow (implemented)

Plan: [2026-12-04-item-stock-s7c2](../../../plans/2026-12-04-item-stock-s7c2.md) (approved 2026-12-04, start bundle, mode 1; implemented on `feature/item-stock-s7c2`, tracks merged at `b11b5be3f`).

Status of every item in this section: implemented. The opname status graph is the same for both domains. The guards and the side effects differ by `stock_domain`. The API routes are in [api.md](api.md#s7c2-item-opname-delta-implemented).

### Branch rule by `stock_domain`

The header decides the branch. No request chooses it (BR49). A LEGACY opname keeps its paths (A30).

| Step | LEGACY | ITEM |
|---|---|---|
| Create | Not possible. No new LEGACY opname is created | Creates a plan without a period |
| Edit plan | 409 `STOCK_OPNAME_DOMAIN_INVALID` | Edits the PJ and the scheduled date |
| Start | Unchanged: monthly snapshot from the ledger of the count month | Item snapshot at the cutoff (below) |
| Count entry | Unchanged | Blind first round. Corrections in a returned round |
| Add item | Not possible | Allowed in the count statuses (below) |
| Finish | Unchanged | Also sets `initial_counted_qty` where it is null |
| Post | Unchanged: monthly GOOD entries and open periods | Opname-only item ledger entry point (below) |
| Approve | Approver who is not the PJ | Approver, the PJ included when the PJ holds the approve key |
| Return | Approver who is not the PJ | Same. The PJ may not return an opname in any domain (BR60) |
| Cancel | Unchanged | Unchanged. No balance changes |

### Status flow of an ITEM opname

| Transition | Who | Guard | Side effects |
|---|---|---|---|
| create → `PLANNED` | `warehouse:opname:write`, scope | Warehouse `STANDARD`, not deleted (BR1). PJ valid (BR2). No period | Number `SO-YYYYMM-NNNNN`. Tolerance copied (BR4). Activity log |
| `PLANNED` → `COUNTING` (start) | The PJ | Scheduled date reached in Asia/Jakarta (BR7). No other active opname at the Warehouse (BR6) | Cutoff `started_at` set in the same transaction. Snapshot (below). `count_round` 1. `count_month` stays null. The freeze starts. Activity log |
| `COUNTING` round 1 (count save) | The PJ | Status `COUNTING` | Counts are blind. A save changes no history. Activity log |
| `COUNTING` → `COUNTED` or `WAITING_APPROVAL` (finish) | The PJ | Every line has a count (BR13) | `initial_counted_qty` set where null. Status from the tolerance (BR17): `COUNTED` when every line is within it, else `WAITING_APPROVAL`. `finished_at` set. Activity log |
| `COUNTED` or `WAITING_APPROVAL` (correction) | The PJ with write | Status is one of these two. Reason required (BR59) | Correction rows written. Tolerance and status recalculated in one transaction. Activity log |
| `WAITING_APPROVAL` → `COUNTING` (return) | Approver, not the PJ | Note required (BR19) | `StockOpnameDecision` `RETURN`. `count_round` plus 1. The freeze stays. Activity log |
| `COUNTING` round 2 (count save) | The PJ | Status `COUNTING`, `count_round` greater than 1 | A changed line that has an initial count needs a reason. Correction rows are written. Status stays `COUNTING` until the next finish |
| `COUNTED` → `POSTED` (post) | The PJ with write | Status `COUNTED` | Posting (below). Activity log |
| `WAITING_APPROVAL` → `POSTED` (approve) | Holder of the approve key. The PJ may approve | Status `WAITING_APPROVAL`. Approve key re-read in the transaction | `StockOpnameDecision` `APPROVE`. Posting (below). Activity log |
| Active → `CANCELLED` (cancel) | The PJ with write, or the approve key with scope | Reason required (BR23) | The freeze ends. No balance changes. Activity log |

A wrong status answers 409 `STOCK_OPNAME_STATUS_CONFLICT`. A correction changes the status only in `COUNTED` and `WAITING_APPROVAL`. In `COUNTING`, the next finish sets the status.

### Cutoff and snapshot (BR13, BR58)

Inside the start transaction, after the Warehouse lock (see Lock order):

1. Select every active item of the Warehouse type: FG for `FINISH_GOODS`, RM for `RAW_MATERIAL`.
2. Add every other active item that has a nonzero balance in any condition at the Warehouse.
3. Set each line's `system_qty` to the GOOD on-hand balance at the Warehouse. Include reserved quantity. Use 0 when no GOOD row exists.
4. Set `started_at` to the cutoff time, in the same transaction.

The balance is read from the item stock balance table. ITEM uses no month key, so no month rows are read.

The Warehouse stays frozen from start until post or cancel. The item ledger refuses every entry that changes `qty` or raises `reserved_qty` at this Warehouse. So the GOOD on-hand balance at any later time equals the cutoff value. The add-item rule depends on this fact.

### Add item

1. Lock the opname row (`FOR UPDATE`). Check the status and the PJ.
2. Check that the item is active and not in the trash. Otherwise answer 400 `STOCK_OPNAME_ITEM_INVALID`.
3. Check that the item is not already a line. Otherwise answer 409 `STOCK_OPNAME_ITEM_EXISTS`.
4. Read the GOOD on-hand balance at the Warehouse. Use 0 when no row exists. It equals the cutoff value (above).
5. Insert the line. Set `initial_counted_qty` to the count when `finished_at` is set. Otherwise leave it null until the first finish.
6. In `COUNTED` or `WAITING_APPROVAL`, recalculate the tolerance and the status in the same transaction.
7. Write the activity log and the replay key of the add.

While the result is hidden, the response masks the system quantity and the tolerance fields.

### Corrections (BR59)

- In `COUNTED` or `WAITING_APPROVAL`, the PJ sends the bulk correction request. The server reads each line's current count as the before value. A line without a change answers 422 for that line. The request is all or nothing.
- The server writes one correction row for each changed line. It sets the new count and recalculates the tolerance and the status in one transaction.
- In a returned round, the count save carries the reason. A changed line that has an initial count writes a correction row. A line without an initial count changes without history.
- A correction never changes `initial_counted_qty`.
- After approval or posting, no correction runs (BR59).

### Posting and approval of an ITEM opname (BR20, BR21)

```mermaid
sequenceDiagram
    actor U as PJ or approver
    participant A as apps/api
    participant L as lib/item-stock-ledger
    U->>A: Posting or Approve (confirm)
    A->>A: lock opname FOR UPDATE, check status, actor, and key
    A->>L: lock Warehouse FOR SHARE
    A->>L: lock item rows, then balance rows, in sorted order
    A->>L: opname-only entry point (one entry per line with a difference)
    A->>A: status POSTED, posting_group_id, decision APPROVE when approved
    A->>A: logActivity in the same transaction
    A-->>U: 200 detail
```

1. One GOOD entry for each line whose `counted_qty` differs from `system_qty`. The delta is `counted_qty` minus `system_qty`. The reason is `Stock Opname <document_number>`.
2. The entry point checks that this opname is the active opname of the Warehouse, under the Warehouse lock. Another opname or no opname refuses the posting.
3. The entry point may leave GOOD on hand below GOOD reserved. This is the only writer that may do so (ADR 0025). Every movement stores `stock_opname_id`.
4. No month row opens. ITEM has no period.
5. The status becomes `POSTED` in the same transaction. The freeze ends at the commit (BR22).
6. A posting that leaves a reservation above on hand holds the unsent transfers on that key (BR61). The transfer docs own the hold rule.

A line with no difference writes no movement. An opname with no difference still ends `POSTED`.

Post is for the PJ from `COUNTED`. Approve is for an approve holder from `WAITING_APPROVAL`. The PJ may approve an ITEM opname only when the PJ holds the approve key. The check reads the key from the database inside the transaction.

### Freeze (BR8, BR30)

| Writer | Check | Result |
|---|---|---|
| Item ledger, every writer (transfer, adjust, reject, and others) | After the Warehouse `FOR SHARE` lock, reads any active opname at the Warehouse, of either domain | 409 `STOCK_WAREHOUSE_FROZEN` for an entry that changes `qty` or raises `reserved_qty`. A release-only reservation entry passes (BR57 exceptions) |
| Legacy writers (`postStockEntries` and the receipt reversal) | `assertWarehouseNotFrozen` (`apps/api/src/lib/stock-ledger.ts:187`) reads any active opname, with no domain filter | An ITEM opname freezes the legacy writers too (BR30, limited S7c2 exception) |
| The own opname posting | Passes its own opname id to the entry point | Passes. Another active opname still refuses |

The item ledger has no freeze check today. The check is new in S7c2.

### Lock order (ITEM)

1. The opname row `FOR UPDATE`.
2. The Warehouse row: `FOR NO KEY UPDATE` at start. `FOR SHARE` at post, approve, and every other stock writer.
3. Item rows, then balance rows, in sorted order.

Add item and corrections take the first lock only, plus the item row for an add. Neither writes a balance.

As built (be r1 review fix `119776ba7`): a correction, and a returned-round count save with a key, take a transaction advisory lock on the idempotency key right after the opname row lock (`lockCorrectionKey`). It serializes one key across opnames, so a replay with another payload answers 409 `IDEMPOTENCY_CONFLICT` (S11).

### Guards around ITEM opnames

| Action | Guard | Result |
|---|---|---|
| Warehouse type change | An active opname of either domain exists at the Warehouse | Refused. Code `WAREHOUSE_STOCK_OPNAME_ACTIVE` (ARC decision 2) |
| Warehouse Clean Trash | Any opname reference (either domain) | Precheck refuses the Warehouse with 409 `WAREHOUSE_REFERENCED`. A reference never reaches the database as an unhandled foreign key error |
| Warehouse delete or `stock_role` change | Any active opname | Refused, as today (security review L5) |

The item trash and item cleanup guards are in the item docs.

### ARC decisions on the draft open points (2026-12-04, ARC)

1. The cross-type snapshot lists active items only. A trashed item is not listed (README AC15, item E).
2. A Warehouse type change answers 409 `WAREHOUSE_STOCK_OPNAME_ACTIVE` while ANY opname is active at the Warehouse, in either domain. This matches the role branch (`warehouse.service.ts:107-115`) and the Warehouse-wide freeze.
3. The plan names the ledger entry point that writes `stock_opname_id` on a movement.

## Revision 2026-12-28: extreme differences in the status rule (implemented)

Sources: README BR29, BR30, BR32. Status: implemented ([plan](../../../plans/2026-12-28-so-upload-review.md)). Both domains.

| Point | Today | After |
|---|---|---|
| "Selesai hitung" (`count.service.ts:351`) | WAITING_APPROVAL when `outside_count > 0`, else COUNTED | WAITING_APPROVAL when `outside_count > 0` OR `extreme_count > 0`, else COUNTED |
| Count change in COUNTED or WAITING_APPROVAL (`count.service.ts:197`) | same rule as finish | same new rule |
| Post (PJ, COUNTED) | posts | after the opname lock, counts the extreme items; > 0 → 409 `STOCK_OPNAME_STATUS_CONFLICT`, nothing posts (a status set before this release, or a race) |
| Approve (WAITING_APPROVAL) | posts | after the opname lock and the S11 replay check, counts the extreme items; differs from `extreme_confirmed_count` → 422 `STOCK_OPNAME_EXTREME_UNCONFIRMED`, nothing posts |

Lock: the count runs inside the existing transaction after `lockOpname`. A count save or correction takes the same
opname row lock, so no count changes between the check and the posting (D12). No new lock, table, queue, or migration.
