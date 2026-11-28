# Warehouse UX and flow revision — Data

No new table and no new column. Every item is `planned`.

## Changed constraint (slice 1)

| Table | Change | Reason | Migration |
|---|---|---|---|
| `outlet_warehouses` | `UNIQUE (outlet_id, priority)` and `CHECK (priority >= 1)` | BR9, BR12: the priorities of one Outlet are 1..n with no duplicate. Two writers now change them (Outlet form, Detail Gudang) | One data-preserving migration: first renumber each Outlet's rows by `ROW_NUMBER() OVER (PARTITION BY outlet_id ORDER BY priority, warehouse_id)`, then add the index and the CHECK |

The renumber keeps the existing order. On data written only by the Outlet service (priority =
position + 1) it changes no row. Rehearse the migration on a clone of the production data before
deploy; only `migrate deploy` runs in production.

Grep before the migration (L137, L290): `outlet_warehouses` and `outletWarehouse` in
`apps/api/prisma/seed.ts`, `apps/api/prisma/seed-data/outlet-warehouses.json`, `scripts/`, and the
test fixtures. A fixture that writes two rows of one Outlet with the same priority fails after the
index; the plan lists each one.

## Derived fields (no storage)

| Field | Source |
|---|---|
| `supply_summary.*` (api.md C1) | `COUNT` grouped by Warehouse over `warehouse_supplies`, `outlet_warehouses` joined to not-deleted `outlets`, and `stock_transfers` (source or destination, open status); one grouped query per source for the page of Warehouses |
| `next_steps` (api.md C4–C7) | transfer: status, `stock_transfer_events` (preparers), receipts, resolutions, line counters; opname: status, `scheduled_on`, `pj_account_id` |
| Peran Gudang (C9) | the Role `permissions` array; no column |

## Delete strategy

Unchanged. `outlet_warehouses` rows are links: a save replaces them (hard delete), like the Outlet
update. The activity log keeps the change (D11).
