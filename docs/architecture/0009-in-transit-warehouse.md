# 0009 In-transit stock in a system Warehouse

Status: Proposed (2026-11-21, branch `feature/warehouse-transfer`). Module docs:
`docs/modules/warehouse/transfer/`. Number 0008 is taken by the unmerged branch
`feature/warehouse-access-scope` (scoped permission keys).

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
   the name "Dalam Perjalanan", and an empty `type`. The migration inserts it. A partial unique
   index allows one such row. A CHECK ties `IN_TRANSIT` to the empty `type`.
2. Send posts source −qty and system Warehouse +qty. An accepted receipt, a confirmed return,
   and an approved loss post system Warehouse −qty, with the matching +qty at the destination or
   the source. A loss has no +qty entry.
3. The transfer lines hold the quantity in transit per document (`sent_qty` less the received,
   returned, and lost quantities). The ledger holds the total per item.
4. The Warehouse module hides the system row from its list and refuses every write on it. The
   integration Warehouse reply hides it.

## Consequences

- The Forecast and the stock screens need no query change: the system Warehouse is a location
  like any other, and it is not `QC_INCOMING`.
- Writers that find a Warehouse by `type has RAW_MATERIAL` or `type has FINISH_GOODS` (manual
  adjust, FG reject, imports, PO destination) never find the system row, because its `type` is
  empty.
- The period rules of the ledger apply to the stock in transit with no new code.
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
