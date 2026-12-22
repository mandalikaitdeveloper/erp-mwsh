# Warehouse UX and flow revision — Data

No new table and no new column. Slice 1 items (BR1–BR12, BR23–BR25) are `implemented` ([plan slice 1](../../../plans/2026-11-28-warehouse-ux-flow-slice-1.md)); slice 2 items (BR13–BR22) are `implemented` ([plan slice 2](../../../plans/2026-11-29-warehouse-ux-flow-slice-2.md)).

## Constraints

No schema change. The invariant "the priorities of one Outlet are 1..n with no gap or duplicate"
(BR9, BR12) is kept by its two writers, not by a database constraint:

- The Detail Gudang save holds the Outlet row `FOR UPDATE` and rewrites the whole list of that Outlet with
  priority = position + 1 (`flow.md`). "Tambah Outlet" writes one row with priority 1 for a new Outlet (BR23). The
  Outlet update no longer writes `outlet_warehouses` (BR23); it still locks the Outlet row (`outlet.service.ts:180`).
- AC14 and AB4 prove it with held-lock tests.

A `UNIQUE (outlet_id, priority)` index was considered and dropped (design session, after the DESIGN
review): the integration Outlet supplier read sorts by priority, then name, then slug
(`apps/api/src/modules/integration/outlet/outlet.service.ts:14`), and its route test
writes two rows with the same priority to prove that tie-break (`apps/api/src/test/integration/outlet.routes.test.ts:79-82`,
`:227-233`). An index would make that documented order unreachable and remove the test case.

## Derived fields (no storage)

| Field | Source |
|---|---|
| `supply_summary.*` (api.md C1) | `COUNT` grouped by Warehouse over `warehouse_supplies`, `outlet_warehouses` joined to not-deleted `outlets`, and `stock_transfers` (source or destination, open status); one grouped query per source for the page of Warehouses |
| `next_steps` (api.md C4–C7) | transfer: status, `stock_transfer_events` (preparers), receipts, resolutions, line counters; opname: status, `scheduled_on`, `pic_account_id` |
| Peran Gudang (C9) | the Role `permissions` array; no column |

## Delete strategy

Unchanged. `outlet_warehouses` rows are links: a save replaces them (hard delete), like the Outlet
update. The activity log keeps the change (D11).
