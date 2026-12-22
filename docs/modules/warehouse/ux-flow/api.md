# Warehouse UX and flow revision — API

Base path: `/api/app/warehouse`. Slice 1 items (BR1–BR12, BR23–BR25) are `implemented` ([plan slice 1](../../../plans/2026-11-28-warehouse-ux-flow-slice-1.md)); slice 2 items (BR13–BR22) are `implemented` ([plan slice 2](../../../plans/2026-11-29-warehouse-ux-flow-slice-2.md)). Responses use `sendSuccess`; errors use
the `AppError` envelope. Schemas live in `packages/shared/src/warehouse/` and
`packages/shared/src/rbac/`; the names below are the planned export names.

## Contract changes

| # | Change | Kind (H06) | Slice | Consumer |
|---|---|---|---|---|
| C1 | `GET /` list row gains `supply_summary` | additive | 1 | Daftar Gudang |
| C2 | `UpdateWarehouseSchema` drops `supplied_from_warehouse_slugs` | removal; no caller outside this web app (grep 2026-11-28: shared, API, web, tests, Postman only) | 1 | Dialog Ubah Gudang yang Dipasok |
| C3 | New `PUT /:slug/outlet-supplies` | new endpoint | 1 | Dialog Ubah Outlet yang Disuplai |
| C4 | Transfer list `status_group` gains `my_tasks`; `group_counts.my_tasks`; row `next_steps` | additive | 2 | Transfer Stok list |
| C5 | Transfer detail gains `next_steps` | additive | 2 | Transfer detail card |
| C6 | Opname list query gains `view` (`my_tasks`, `active`); response `view_counts.my_tasks`; row `next_steps` | additive | 2 | Stock Opname list, tab Stock Opname |
| C7 | Opname detail gains `next_steps` | additive | 2 | Opname detail card |
| C8 | New `GET /my-tasks/count` | new endpoint | 2 | Menu badge |
| C10 | `RequestOutletSchema` (create): `primary_warehouse_slug` (required) replaces `supply_warehouse_slugs`; the Outlet update request has no supplier field | removal + new field; callers: the web Outlet form and tests only (grep 2026-11-28) | 1 | Tambah Outlet, Ubah Outlet |
| C11 | `RequestWarehouseOutletSupplySchema` gains optional `primary_outlet_slugs` (a subset of `outlet_slugs`) | additive | 1 | Dialog Ubah Outlet yang Disuplai (Jadikan utama) |
| C9 | `@erp/shared/rbac/warehouse-roles`: `WAREHOUSE_ROLE_PRESETS`, `warehouseRoleOf(keys)`, `warehouseRoleKeys(role)` | new shared module (pure, no endpoint) | 2 | Role editor |

C2: `UpdateWarehouseSchema` is a `z.object`, so an unknown key is stripped. A request that still
sends `supplied_from_warehouse_slugs` answers 200 and changes no relation (README ASSUMPTION A1).
The Postman collection drops the field.

## Endpoints

| Method | Path | Permission | Request | Response | Errors | Slice |
|---|---|---|---|---|---|---|
| GET | `/` | `warehouse:read` or a `warehouse:read:<slug>` key (existing) | `QueryWarehouseSchema` (unchanged; the web sends `sortBy=name&sortOrder=asc`) | rows of `ResponseWarehouseDTO` + `supply_summary` | unchanged | 1 |
| PUT | `/:slug` | `warehouse:read` + `warehouse:update` (existing) | `UpdateWarehouseSchema` without `supplied_from_warehouse_slugs` | `ResponseWarehouseDTO` | unchanged | 1 |
| PUT | `/:slug/outlet-supplies` | `warehouse:read` + `warehouse:update` + `outlet:update` | `RequestWarehouseOutletSupplySchema`: `outlet_slugs` (0–500, no duplicate); optional `primary_outlet_slugs` (no duplicate, each also in `outlet_slugs`; BR25) | `ResponseWarehouseDTO` (detail, with `outlets`) | 400 `WAREHOUSE_OUTLET_SUPPLY_INVALID`, 403, 404, 413, 422 (duplicate slug, or a `primary_outlet_slugs` item outside `outlet_slugs`: "Outlet utama harus termasuk outlet yang dipilih") | 1 |
| POST | `/api/app/outlet` (outlet module) | existing | `primary_warehouse_slug` instead of `supply_warehouse_slugs` (C10) | unchanged | 400 Warehouse not FG, trashed, or missing; 422 | 1 |
| PUT | `/api/app/outlet/:slug` (outlet module) | existing | no supplier field; a sent `supply_warehouse_slugs` is stripped and changes no row | unchanged | unchanged | 1 |
| GET | `/transfer` | `warehouse:transfer:read` (existing) | `status_group` may be `my_tasks` | list + `group_counts.my_tasks`; each row `next_steps` | unchanged | 2 |
| GET | `/transfer/:slug` | any transfer key (existing) | – | detail + `next_steps` | unchanged | 2 |
| GET | `/stock-opname` | `warehouse:opname:read` (existing) | `view` optional: `my_tasks` or `active` | list + `view_counts.my_tasks`; each row `next_steps` | unchanged | 2 |
| GET | `/stock-opname/:slug` | `warehouse:opname:read` (existing) | – | detail + `next_steps` | unchanged | 2 |
| GET | `/my-tasks/count` | `warehouse:transfer:read` or `warehouse:opname:read` (`requireAnyPerm`) | – | `{ transfer?: number, opname?: number }` | 401, 403, 429 (30 per 60 s, namespace `warehouse-my-tasks`) | 2 |

The path `/my-tasks/count` has two segments; it does not match `/:slug`, `/:slug/stock`, or
`/:slug/opname-tolerance`. Register it before the `/:slug` routes anyway.

## Shapes

`supply_summary` (C1), on each list row:

| Field | Meaning |
|---|---|
| `supplied_from_count` | rows of `warehouse_supplies` where this Warehouse receives |
| `supplies_to_count` | rows of `warehouse_supplies` where this Warehouse supplies |
| `outlet_count` | rows of `outlet_warehouses` of this Warehouse whose Outlet is not deleted |
| `active_transfer_count` | transfers with this Warehouse as source or destination and a status other than `COMPLETED` and `CANCELLED`; present only when the actor holds `warehouse:transfer:read` (BR2) |

`RequestWarehouseOutletSupplySchema` (C3): `outlet_slugs`: array of Outlet slugs, at most 500, no
duplicate (422 "Outlet tidak boleh duplikat"). The array is the full next set of Outlets of this
Warehouse. Outlets in the set and not linked now are added (BR9, last priority). Outlets linked now
and not in the set are removed (BR9, renumber). Outlets in both keep their priority. `primary_outlet_slugs` (optional, no duplicate, each also in
`outlet_slugs`, else 422 "Outlet utama harus termasuk outlet yang dipilih"): for each, this Warehouse becomes
priority 1 of that Outlet and the others keep their order after it (BR25).

`next_steps` (C4–C7): array, one item per open step of the document.

| Field | Meaning |
|---|---|
| `code` | step code, from `flow.md` → Next steps (for example `APPROVE_SEND`) |
| `label` | Indonesian label of the step, for example "Setujui kirim" |
| `role` | `staff`, `head`, or `pic`; the web shows "Staf Gudang", "Kepala Gudang", or "PJ" (README A6; S12f Q67 renamed `peran`) |
| `pic_name` | the PJ name, only on an opname PJ step (S12f Q67 renamed `pj_name`) |
| `warehouse` | `{ slug, name }` of the side of the step |
| `can_act` | true when this actor can take the step now |
| `reason` | `NO_PERMISSION`, `OUT_OF_SCOPE`, `ACTOR_RULE`, `NOT_YET` (opname before the scheduled date), or null when `can_act` |

On a list row, `next_steps` holds only the steps with `can_act` true, so the column "Langkah
Berikutnya" shows the user's own steps. The detail holds every open step.

`/my-tasks/count` (C8): `transfer` = the total of `status_group=my_tasks`; present only with
`warehouse:transfer:read`. `opname` = the total of `view=my_tasks`; present only with
`warehouse:opname:read`. Both use the same filter function as the lists (AB3).

## Errors

| Code | Status | When | Message (Indonesian, names each item) |
|---|---|---|---|
| `WAREHOUSE_OUTLET_SUPPLY_INVALID` | 400 | the Warehouse is not `FINISH_GOODS`, or it is in the trash; an Outlet slug is missing or deleted; a removal leaves an Outlet with no Warehouse; an addition gives an Outlet a twenty-first Warehouse | "Outlet O1 hanya disuplai gudang ini. Tambahkan outlet ini di Detail Gudang lain lebih dulu, lalu lepas dari gudang ini." / "Outlet O3 sudah punya 20 gudang pemasok." / "Gudang Kandangan bukan gudang Finished Goods." |

## Activity log

`PUT /:slug/outlet-supplies` writes one activity log row on the Warehouse with the added and the
removed Outlet slugs. Every other write is unchanged.
