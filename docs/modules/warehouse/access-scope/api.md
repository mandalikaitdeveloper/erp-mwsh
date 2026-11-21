# Warehouse access scope — API

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/warehouse/`,
`packages/shared/src/rbac/`) and the route files. This file lists endpoints, permissions, and
error cases. Error envelope and codes: `apps/api/docs/ERROR_HANDLING.md`.

"Warehouse read access" below means: `warehouse:read`, or the key `warehouse:read:<slug>` of
that Warehouse, or a system position. The route guard checks that the actor holds one of them;
the service applies the row scope (S05).

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/app/warehouse` | List, limited to the actor's Warehouses | warehouse read access | 200 | 401, 403, 422 | implemented (scope) |
| GET | `/api/app/warehouse/:slug` | Detail | warehouse read access | 200 | 401, 403, 404 | implemented (scope) |
| GET | `/api/app/warehouse/:slug/stock` | Stock of one Warehouse for one period month, paged. Consumer: Stok section | `warehouse:stock:read`, and warehouse read access in the service | 200 | 401, 403, 404, 422, 429 | implemented |
| PUT | `/api/app/warehouse/:slug` | Update | `warehouse:update`, and warehouse read access in the service | 200 | 400, 401, 403, 404, 422 | implemented (scope) |
| DELETE | `/api/app/warehouse/:slug` | Soft delete, refused while a Role holds the Warehouse key | `warehouse:delete`, and warehouse read access in the service | 200 | 400, 401, 403, 404, 409 | implemented (scope, guard) |
| PATCH | `/api/app/warehouse/restore/:slug` | Restore | `warehouse:restore`, and warehouse read access in the service | 200 | 400, 401, 403, 404 | implemented (scope) |
| POST | `/api/app/warehouse` | Create | `warehouse:create` | 201 | unchanged | implemented |
| DELETE | `/api/app/warehouse/clean` | Clean the trash | `warehouse:delete` | 200 | unchanged | implemented |
| GET | `/api/app/rbac/permissions` | Key catalog for the Role permission editor, now with one `warehouse:read:<slug>` item per active Warehouse | unchanged | 200 | unchanged | implemented (new items) |
| PUT | `/api/app/rbac/roles/:id/permissions` | Save the keys of a Role, now with Warehouse keys | `system:role:manage` | 200 | 401, 403, 404, 422 | implemented (validation) |

## Stock query (`GET /api/app/warehouse/:slug/stock`)

| Param | Values | Default |
|---|---|---|
| `item_type` | `FG`, `RM`; must be a `type` of the Warehouse | first `type` of the Warehouse |
| `period_month` | `YYYY-MM` | the current month |
| `search` | item code or name, at most 100 characters | none |
| `include_zero` | boolean | false |
| `page`, `take` | page ≥ 1; take 1–100 | 1, 25 |
| `sortBy` | `code`, `name`, `good_qty`, `hold_qty`, `reject_qty`, `total_qty`, `updated_at` (D05) | `code` |
| `sortOrder` | `asc`, `desc` | `asc` |

Response field names (the types live in `@erp/shared`):

| Part | Fields |
|---|---|
| Warehouse | `slug`, `name`, `type` |
| Context | `item_type`, `period_month` |
| Totals of the filtered set | `total_good`, `total_hold` (RM), `total_reject` |
| Item row | `code`, `name`, `good_qty`, `hold_qty` (RM), `reject_qty`, `total_qty`, `updated_at` |
| Paging | `page`, `take`, `total` |
 The rows are those of the exact period month, as the
outlet stock view (`docs/modules/inventory/rm-stock/README.md`, period month rule).

The route has a read rate limit, as the outlet stock view
(`apps/api/src/modules/application/outlet/stock/stock.route.ts:11-12`).

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 400 | `BAD_REQUEST` | Existing rules, unchanged: a stock role change that is not allowed (update), a Warehouse already in the trash or still a supplier of an active outlet (delete), a Warehouse that is not in the trash (restore) | implemented |
| 403 | `FORBIDDEN` | The actor holds no warehouse read key (list, detail), or lacks the action key | implemented |
| 404 | `NOT_FOUND` | The Warehouse does not exist, or it is outside the actor's scope (BR4) | implemented |
| 409 | `CONFLICT` | Soft delete while a Role holds `warehouse:read:<slug>` (BR11); the message names the Roles | implemented |
| 422 | `VALIDATION_ERROR` | `item_type` is not a `type` of the Warehouse; a Role save with a Warehouse key whose slug is not an active Warehouse (BR10) | implemented |
| 403 | `FORBIDDEN` | A Role save adds a Warehouse key that the actor may not delegate (rbac BR5) | implemented |
| 429 | `TOO_MANY_REQUESTS` | The stock read limit is passed | implemented |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-20 | New static key `warehouse:stock:read` in the registry, with its level (`view`) and prerequisite | no | [plan](../../../plans/2026-11-20-warehouse-access-scope.md) |
| 2026-11-20 | The dependency resolver in `packages/shared/src/rbac/` treats a scoped key as meeting the prerequisite of its static key (BR14); the map entries do not change | no | [plan](../../../plans/2026-11-20-warehouse-access-scope.md) |
| 2026-11-20 | New scoped key form `warehouse:read:<slug>` with shared helpers to build and parse it; `PermissionKey` stays the static union (ADR 0008) | no | [plan](../../../plans/2026-11-20-warehouse-access-scope.md) |
| 2026-11-20 | New schemas for the stock query, param, and response in `packages/shared/src/warehouse/stock/` | no | [plan](../../../plans/2026-11-20-warehouse-access-scope.md) |
| 2026-11-20 | The key length limit of the Role request and of the permission item rises from 100, so `warehouse:read:` plus a 255-character slug fits | no | [plan](../../../plans/2026-11-20-warehouse-access-scope.md) |
| 2026-11-20 | `GET /api/app/rbac/permissions` returns more items; the item shape does not change | no | [plan](../../../plans/2026-11-20-warehouse-access-scope.md) |
| 2026-11-20 | `GET /api/app/warehouse` returns fewer rows to an actor with only Warehouse keys; the shape does not change | no | [plan](../../../plans/2026-11-20-warehouse-access-scope.md) |
