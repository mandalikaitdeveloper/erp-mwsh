# Warehouse access scope — API

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/warehouse/`,
`packages/shared/src/rbac/`) and the route files. This file lists endpoints, permissions, and
error cases. Error envelope and codes: `apps/api/docs/ERROR_HANDLING.md`.

"Warehouse read access" below means: `warehouse:read`, or the key `warehouse:read:<slug>` of
that Warehouse, or a system position. The route guard checks that the actor holds one of them;
the service applies the row scope (S05).

"All-warehouse access" means `warehouse:read` itself, or a system position. A Warehouse key does
not give it. Revision 2026-11-21: every master endpoint needs its action key and all-warehouse
access (BR6, BR7). The route checks both keys with two `requirePerm` guards, so a Role with
only Warehouse keys gets 403 before the service runs (ASSUMPTION: 403, not 404).

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/app/warehouse` | List, limited to the actor's Warehouses | warehouse read access | 200 | 401, 403, 422 | implemented (scope) |
| GET | `/api/app/warehouse/:slug` | Detail | warehouse read access | 200 | 401, 403, 404 | implemented (scope) |
| GET | `/api/app/warehouse/:slug/stock` | Stock of one Warehouse for one period month, paged. Consumer: Stok section | `warehouse:stock:read`, and warehouse read access in the service | 200 | 401, 403, 404, 422, 429 | implemented |
| PUT | `/api/app/warehouse/:slug` | Update | `warehouse:update` and all-warehouse access | 200 | 400, 401, 403, 404, 422 | implemented (revision 2026-11-21) |
| DELETE | `/api/app/warehouse/:slug` | Soft delete, refused while a Role holds the Warehouse key | `warehouse:delete` and all-warehouse access | 200 | 400, 401, 403, 404, 409 | implemented (revision 2026-11-21) |
| PATCH | `/api/app/warehouse/restore/:slug` | Restore | `warehouse:restore` and all-warehouse access | 200 | 400, 401, 403, 404 | implemented (revision 2026-11-21) |
| POST | `/api/app/warehouse` | Create | `warehouse:create` and all-warehouse access | 201 | unchanged, plus 403 for a token without `warehouse:read` | implemented (revision 2026-11-21) |
| DELETE | `/api/app/warehouse/clean` | Clean the trash | `warehouse:delete` and all-warehouse access (QA finding Q4) | 200 | 400, 401, 403 | implemented (revision 2026-11-21) |
| GET | `/api/app/rbac/permissions` | Key catalog for the Role permission editor, now with one `warehouse:read:<slug>` item per active Warehouse | unchanged | 200 | unchanged | implemented (new items) |
| PUT | `/api/app/rbac/roles/:id/permissions` | Save the keys of a Role, now with Warehouse keys; refuses a master key without `warehouse:read` (BR17) | `system:role:manage` | 200 | 401, 403, 404, 422 | implemented (validation); BR17 implemented (revision 2026-11-21) |

## Stock query (`GET /api/app/warehouse/:slug/stock`)

| Param | Values | Default |
|---|---|---|
| `item_type` | `FG`, `RM`; must be a `type` of the Warehouse | first `type` of the Warehouse |
| `period_month` | `YYYY-MM` | the current month |
| `search` | item code or name, at most 100 characters | none |
| `include_zero` | boolean | false |
| `page`, `take` | page ≥ 1; take 1–500 (ADR 0026, planned) | 1, 25 |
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
| 403 | `FORBIDDEN` | A master endpoint (create, update, delete, restore, clean) without all-warehouse access, also for a token with the action key and Warehouse keys (BR6, BR7) | implemented (revision 2026-11-21) |
| 404 | `NOT_FOUND` | The Warehouse does not exist, or it is outside the actor's scope (BR4) | implemented |
| 409 | `CONFLICT` | Soft delete while a Role holds `warehouse:read:<slug>` (BR11); the message names the Roles | implemented |
| 422 | `VALIDATION_ERROR` | `item_type` is not a `type` of the Warehouse; a Role save with a Warehouse key whose slug is not an active Warehouse (BR10) | implemented |
| 422 | `VALIDATION_ERROR` | A Role save with `warehouse:create`, `warehouse:update`, `warehouse:delete`, or `warehouse:restore` and no `warehouse:read` (BR17); the message names the scope rule | implemented (revision 2026-11-21) |
| 403 | `FORBIDDEN` | A Role save adds a Warehouse key that the actor may not delegate (rbac BR5) | implemented |
| 429 | `RATE_LIMIT_EXCEEDED` | The stock read limit is passed (30 reads in 60 s per account; the code comes from the rate limiter middleware, `rate.limit.ts:163`) | implemented |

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
| 2026-11-21 | New shared helper `packages/shared/src/rbac/warehouse-access.ts`: the Cakupan and Level types, the keys of a choice (BR16), the nearest choice of a saved key set with the keys a save removes (BR18), and the BR17 check that the Role save and the editor share | no | [plan](../../../plans/2026-11-20-warehouse-access-scope.md) |
| 2026-11-21 | The dependency resolver: a Warehouse key no longer meets the `warehouse:read` prerequisite of the master keys (BR14 revised). It still meets it for `warehouse:stock:read` and the keys of other modules | no | [plan](../../../plans/2026-11-20-warehouse-access-scope.md) |
| 2026-11-22 | Merge with `main` (SSO multi-app, #390): each Warehouse item of `GET /api/app/rbac/permissions` carries `level` `view` and `depends_on` `[]` (the values of `warehouse:read`). The items come after the static keys and before the app items, with a hard `take` of 1000 (S22, D10). `missingPrerequisites` takes an optional prerequisite source, so the editor applies BR14 to the prerequisites of the API list | no | [plan](../../../plans/2026-11-20-warehouse-access-scope.md) |
| 2026-11-21 | Master endpoints answer 403 to a token without `warehouse:read`; the Role save answers 422 for BR17. Response shapes do not change | no (stricter access) | [plan](../../../plans/2026-11-20-warehouse-access-scope.md) |
