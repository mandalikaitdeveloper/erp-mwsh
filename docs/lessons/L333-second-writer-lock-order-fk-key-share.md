# L333 — Name the lock order of every writer of a link table

Date: 2026-11-28 · Area: backend · Source: review · Status: active
Keywords: lock order, deadlock, for key share, for share, for update, foreign key, outlet_warehouses, link table, second writer

## Symptom

DESIGN review r1 of `docs/modules/warehouse/ux-flow/` (finding F1, high). The design added a second writer of
`outlet_warehouses` (Detail Gudang) next to the Outlet update. It locked the Warehouse `FOR UPDATE`, then the
Outlet rows. The two writers could deadlock on the same Outlet.

## Cause

The Outlet update locks the Outlet row first (`apps/api/src/modules/application/outlet/outlet.service.ts:180`).
Its insert into `outlet_warehouses` then takes `FOR KEY SHARE` on each named Warehouse through the foreign key.
`FOR UPDATE` conflicts with `FOR KEY SHARE`. The design compared only the explicit `SELECT … FOR UPDATE`
statements and missed the implicit foreign key lock.

## Rule

Before a design adds a writer of a shared table, list each existing writer's locks, foreign key locks included.

## Guard

`docs/modules/warehouse/ux-flow/flow.md` → Lock order names the global order, and AC14 tests both held-lock cases.
A general guard in `backend-database` waits for a second case.

## Evidence

`docs/reviews/2026-11-28-warehouse-ux-flow-design-r1.md` (F1, F2 and their dispositions).
