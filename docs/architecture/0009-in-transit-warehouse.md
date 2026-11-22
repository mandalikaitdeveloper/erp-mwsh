# 0009 In-transit stock in a system Warehouse

Status: Accepted (2026-11-22, built on branch `feature/warehouse-transfer`). Module docs:
`docs/modules/warehouse/transfer/`. ADR 0008 (scoped permission keys) is on `main`. The
transfer routes do not apply its per-Warehouse read scope in release 1 (known gap,
`docs/modules/warehouse/transfer/README.md` → Clarifications).

## Context

A warehouse transfer has two steps. Send lowers the source stock; receive raises the destination
stock (`docs/modules/warehouse/transfer/README.md`, BR10, BR14). Between the two, the stock is in
transit. The user decided two things on 2026-11-21:

- The stock in transit still counts as stock in the Forecast and the RM Recommendation (BR24).
- The stock in transit shows as the location "Dalam Perjalanan" on the Stok RM and Stok FG
  screens (BR25).

The Forecast sums `rm_stocks` and `fg_stocks` over every `location_id`, without a join to
`warehouses`, except that it skips `QC_INCOMING` Warehouses
(`apps/api/src/modules/application/forecast/internal/forecast.stock.shared.ts:18-25`, `:44-55`).
The stock tables have no foreign key on `location_id`. `postStockEntries` keeps every balance at
0 or above and carries a balance over the months (`apps/api/src/lib/stock-ledger.ts:232-292`).

Practice: a transfer order needs a warehouse of the type transit, and the system registers the
stock there during the transfer (Microsoft Learn, "Transfer orders",
<https://learn.microsoft.com/en-us/training/modules/configure-inventory-management-dyn365-supply-chain-mgmt/transfer-orders>).

## Decision

1. `WarehouseStockRole` gains the value `IN_TRANSIT`. One system Warehouse row has this role,
   the slug `dalam-perjalanan`, the name "Dalam Perjalanan", and an empty `type`. The migration inserts it. A partial unique
   index allows one such row. A CHECK ties `IN_TRANSIT` to the empty `type`.
2. Send posts source −qty and system Warehouse +qty. An accepted receipt, a confirmed return,
   and an approved loss post system Warehouse −qty, with the matching +qty at the destination or
   the source. A loss has no +qty entry.
3. The transfer lines hold the quantity in transit per document (`sent_qty` less the received,
   returned, and lost quantities). The ledger holds the total per item.
4. The Warehouse module never returns the system row from its list or its detail, and refuses
   every write on it. The integration Warehouse list and detail never return it. The integration
   schemas keep their own two-value role enum, so the published OpenAPI contract does not change.
5. A daily job writes the balance row of the current month for each item with an open balance at
   the system Warehouse, with no stock movement (BR27).
6. The `inventory` module does not change in this release (user, 2026-11-21). The Stok RM and
   Stok FG reads show the system Warehouse as a location, and count its GOOD stock in the
   `available_qty` total of the item.

## Consequences

- The Forecast needs no query change: the system Warehouse is a location like any other, and it
  is not `QC_INCOMING`.
- The stock screens show the location row with no change. `qcWarehouseIds()` marks only
  `QC_INCOMING` as not operational
  (`apps/api/src/modules/application/inventory/rm/stock/stock.service.ts:58-61`), so the item
  total "available" includes the GOOD stock in transit. The user accepted this on 2026-11-21.
  The stock per Warehouse stays correct: the source and the destination never show it (BR19).
- Writers that find a Warehouse by `type has RAW_MATERIAL` or `type has FINISH_GOODS` (manual
  adjust, FG reject, imports, PO destination) never find the system row, because its `type` is
  empty.
- Every stock read uses the rows of its exact month (`docs/modules/inventory/rm-stock/README.md`
  BR1, BR4, BR10). The ledger opens a month only at a posting, and a stock import cannot name the
  system Warehouse. Without decision 5, the stock in transit would read 0 from the first day of
  a new month until the next posting. The user chose the job on 2026-11-21 over a carry-forward
  read in the Forecast.
- The ledger guard keeps the total in transit of an item at 0 or above. The line CHECKs keep
  each document within its sent quantity.
- Cost: every reader of `stock_role` and every list of Warehouses must be checked once
  (`docs/modules/warehouse/transfer/flow.md` → Affected readers and writers). The test reset
  must keep or re-create the system row.
- A second system role needs the same care as `QC_INCOMING`: a new writer must choose its
  Warehouses by type or by role, never "any Warehouse".

## Alternatives

| Alternative | Why not |
|---|---|
| No ledger row for stock in transit; the transfer lines are the only record | The Forecast would lose the quantity during transit (against BR24). Every Forecast stock query would need a second source, with its own month rule (L026) |
| A `location_id` that is not a Warehouse (for example the transfer id) | The stock screens would show a location with no name (`inventory/rm/stock/stock.service.ts:145-146`). Each reader would need a rule to label or skip it |
| One transit Warehouse per source Warehouse, as Dynamics does | More rows and a setup step per Warehouse. The user asked for one visible location, and the lines already give the quantity per document |
