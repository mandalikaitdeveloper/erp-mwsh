# Item stock live balance — Flows

Changed on 2026-12-08 by the stock module refactor ([plan](../../../plans/2026-12-08-stock-module-refactor.md)): read a path with `item-stock` in this file as `stock` (`.../warehouse/stock/`, `/api/app/warehouse/stock/...`). No flow changes. `lib/item-stock-ledger.ts` keeps its name.

Status: implemented on branch `feature/live-stock` (records 2026-12-01; designed by ARC 2026-12-01). Plan: [2026-12-01-item-stock-live](../../../plans/2026-12-01-item-stock-live.md) (approved 2026-12-01). This file is the delta of the parent
[item stock flow.md](../item-stock/flow.md). A flow, lock, or rule that this file does not name keeps the parent.

No status lifecycle changes: item stock has no document state in this change. No job is added or removed in S7a code;
the S7c carry job is no longer needed (README BR11).

## Ledger (`apps/api/src/lib/item-stock-ledger.ts`)

The functions keep their names and contracts, except the month:

| Function | Change |
|---|---|
| `postItemStockEntries(tx, entries, context)` | An entry loses `period_month`. Steps below |
| `readItemStockBalances(client, keys)` | Reads the live rows of the keys. It loses the `period` argument |
| `assertItemStockCovers(client, entries)` | Checks each key against its live row: the live balance plus the sum of the deltas of the key must stay nonnegative. No month points |
| `lockItemStockWarehouse`, `lockItemStockItems` | unchanged |

`postItemStockEntries`, per batch, set-based (D09):

1. Normalize each delta (parent step 1, unchanged).
2. Replay by key (parent step 2, unchanged).
3. Lock the live balance rows of the keys `FOR UPDATE`, ordered by `item_id, warehouse_id, stock_condition`. One row per key, or none.
4. Per key, in that order: `before` is the row qty (0 when none), `after = before + delta`. Refuse `STOCK_INSUFFICIENT`
   when `after < 0`; the message names `before` as the limit (README BR3). Refuse `STOCK_QTY_OUT_OF_RANGE` above 9,999,999,999,999.99 (`QTY_LIMIT`, S7c2 decision u: every refusal detail stays exact as a JS number).
5. Update the changed rows in one statement; insert the missing rows in one statement without `ON CONFLICT` (a row made
   outside the item lock fails the unique key: `STOCK_POSTING_CONFLICT`, Data rules 1).
6. Insert one movement per entry with `qty_before`, `qty_after`, the reason, the actor, the posting group, and the key.
   The database sets `created_at` with `clock_timestamp()` (data.md → Columns), after step 3.

A key appears at most once per posting: the unique key `(posting_group_id, item_id, warehouse_id, stock_condition)`
stays. Two entries of one item in one posting (reject: GOOD out, REJECT in) are two keys.

## Lock order

Unchanged (parent flow.md → Lock order): Redis import lock, condition document, Warehouse `FOR SHARE`, `items`
`FOR UPDATE` sorted, balance rows `FOR UPDATE` in key order. The balance level now holds one row per key, so a
posting locks fewer rows. The checks before a side effect stay, except "the month is the current month or one of the
6 before", which goes away (README BR4).

## Reads

Every read uses `item_stock_balances` for the live balance and `item_stock_movements` for a past time. Month bounds are
Asia/Jakarta months: the start of `YYYY-MM` is `YYYY-MM-01T00:00+07:00`, stored as UTC (`timestamp(3)`, the column type
of `created_at`). `currentBusinessMonth` in `packages/shared/src/lib/period-month.ts` gives the current month. The
statement count per request is fixed (D09).

**One snapshot per read (L389).** A read with more than one statement (Ringkasan, its CSV and print, the Kartu Stok)
runs in one read-only `prisma.$transaction` with `isolationLevel: RepeatableRead`. Every statement then sees the same
committed state, so a posting that commits during the read is either fully in it or fully out of it, and
`opening + in − out = closing` holds. A report reads its chunks in that one transaction too. Daftar and the tab keep
their parent reads (list and count already run in one transaction in `stock.service.ts`); a one-statement read needs
no snapshot.

- **Daftar, tab**: the parent SQL without the month predicate: `item_stock_balances` joined to live Warehouses.
- **As-of balance** of keys at time T (README BR6): `SUM(CASE movement_type WHEN 'IN' THEN qty ELSE -qty END)` of the
  movements with `created_at < T`, grouped by key. The index `(item_id, warehouse_id, stock_condition, created_at, id)`
  serves it.
- **Ringkasan** of the page items, live Warehouses only, three statements:
  1. Opening per item: the as-of balance at the start of `period_month`, summed over the keys of the item.
  2. Movements of the range per item: per `(posting_group_id, item_id)`, the net signed sum; `in_qty` sums the positive
     nets and `out_qty` the negative nets as positive numbers (README BR15). A reject (GOOD −2, REJECT +2) nets to 0. A
     future transfer between two Warehouses nets to 0 too, because in-transit stock counts as stock.
  3. Closing and Tersedia per item: the live rows when `period_month_to` is the current month; else the as-of balance at
     the start of the month after `period_month_to`. Tersedia filters GOOD at Warehouses with `stock_role = 'STANDARD'`.
  The service asserts `opening + in − out = closing` per row before it answers; a difference inside one snapshot is a
  ledger defect (Data rules 2): a 500 with a log line. The live rows equal the as-of sum by Data rules 2.
- **Kartu Stok** (one key, two statements plus the lookups):
  1. Lookup: the item (live, route type); the Warehouses with a balance row of the item (live, by name); the default
     Warehouse is the first with `qty > 0`, else the first.
  2. Summary: opening = as-of at the range start; in and out = the sums of IN and OUT in the range; closing = opening + in − out.
  3. Page: the movements of the key in the range, ordered by `created_at, id`, with
     `opening + SUM(signed qty) OVER (ORDER BY created_at, id)` as `balance_qty`, then `LIMIT` and `OFFSET`. The window
     runs over the range of one key before the page cut, so every page shows the right running balance.
- **Reports**: the Daftar report reads as the Daftar. The Ringkasan report runs the Ringkasan statements for every
  matching item in chunks of the parent report size, under the cap of 50,000 rows.

Read cost (C10): the as-of sum scans the movements of the page keys before T through the index. A key with many years
of movements makes it slower. ADR 0023 → Snapshot names the later fix: a monthly closing table as a cache, never as
the source. The plan measures the Ringkasan on the benchmark data (ADR 0014) before the finish.

## Main flows

### Adjust (changed)

The parent sequence without the month: `requirePerm write`, rate limit, strict body, replay lookup, `BEGIN`, Warehouse
`FOR SHARE`, `items FOR UPDATE`, replay lookup again, state checks, `postItemStockEntries` (one live row `FOR UPDATE`,
one movement), `COMMIT`, `logActivity`, 201. The request hash of the adjust no longer contains a month.

### Kartu Stok (new)

```mermaid
sequenceDiagram
    actor U as User
    participant W as apps/web
    participant A as apps/api
    participant D as Postgres
    U->>W: klik SKU (Daftar, Ringkasan, or tab Stok)
    W->>A: GET /api/app/warehouse/item-stock/{T}/:itemId/card?location_slug&stock_condition&period_month&period_month_to&page&take
    A->>A: requirePerm read, rate limit, validate query
    A->>D: item (live, type), Warehouses with a balance row, default Warehouse
    A->>D: summary (opening as-of, in, out)
    A->>D: page of movements with the running balance
    A-->>W: 200 item, locations, location, summary, items, total
```

## Migration and rollout

1. **One migration** (data.md → Data rules 4). It runs on every database that has the S7a migration: the development,
   test, and staging databases now, and production on the release of `staging` into `main`, where both tables are empty.
2. **Rehearsal** (memory rule: production data is never reset): run the migration on a clone of the staging database
   before the merge; record the row counts before and after and the check result. The `test:migration` suite gets a
   case for the check (AC12, AC13).
3. **Order**: the migration and the contract lock land first (flow §6.2). The web track starts on the contract SHA.
4. **Old stock**: untouched (README BR14). The old `period_month` helpers stay; only item stock stops using them.

## Notes for later slices

- **S7b (reject)**: the reject body loses `occurred_on` as a posting date, or keeps it as a document date only, never as
  the movement time (README BR4, ADR 0023). The S7b design decides; the parent README rows of S7b change in the records task.
- **S7c (transfer, opname)**: no carry job and no month opening. The opname posts the difference as movements that name
  the opname document and stores the cut-off time (README BR11). The freeze check goes into `postItemStockEntries`.
- **S7d (import "Saldo Awal")**: the month fixed at the preview goes away; the rows post at the posting time (parent
  BR44, AC77 change in the records task).
- **S3b, S8 (planning)**: read the live balance (`readItemStockBalances`), not a month row.
- **Reserved**: the first reserving flow adds `reserved_qty` to `item_stock_balances` with its CHECKs and writers
  (ADR 0023 → Reserved).

## L-rule results

| Rule | Result |
|---|---|
| L238 (a stock location needs a writer of its month row) | No longer applies to item stock: a live row has no month. ADR 0023 records it |
| L261 (CHECKs are not in `schema.prisma`) | The S7a migration holds 7 CHECKs (`20261130215634_item_stock_s7a/migration.sql:79-102`); none names `period_month`, so the drop keeps them |
| L137 (grep columns in scripts, seeds, fixtures) | `item_stock_balances` and `period_month` of item stock appear only in `apps/api/src` and its tests (grep 2026-12-01): `item-stock-ledger.ts`, `stock-read.shared.ts`, `tab/tab.service.ts`, `warehouse.service.ts`, `item-trash.shared.ts`, `item-retention.service.ts`, and 13 test files. No seed or script writes them |
| L244 (read the guards of a reused primitive) | `postItemStockEntries` guards stay: zero delta, decimals, range, idempotency shape, live targets |
| L245 (S11 stored key for a posting) | The adjust key stays on the movement (parent BR9) |
| L360 (restated rule polarity) | BR18 was restated wrong and reopened (README D4); the Warehouse scope stays on the tab only (`item-stock/api.md:17-19`) |
