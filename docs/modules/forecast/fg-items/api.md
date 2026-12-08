# Forecast FG on items — API

After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/forecast/`,
`packages/shared/src/item/`, `packages/shared/src/inventory/fg/`, `packages/shared/src/integration/forecast-group/`)
and the route files. This file lists the endpoints that change, their permissions, and their error cases. Error
envelope and codes: `apps/api/docs/ERROR_HANDLING.md`.

Status: implemented on `feature/item-s8-forecast-fg` ([plan](../../../plans/2026-12-08-item-s8-forecast-fg.md)). Every path, method, and permission key stays, except the rows marked "renamed" or "removed".
No new permission key (BR8).

## Contract rule (BR18)

- An FG item is named by `item_id` (UUID, `ParamItemSchema` style) in each request body, query, and path.
  It replaces `fg_slug`, `fg_slugs`, and `selected_ids` of FG slugs.
- A forecast response row names the item with `item_id`, `sku`, `name`, `category_name`, `size`, `unit_name`. It
  replaces `fg_slug`, `fg_code`, `fg_name`, `fg_category`, `fg_size`, `fg_unit`.
- `sortBy: "code"` becomes `sortBy: "sku"`. Sales Analytics sort keys `fg_code`, `fg_name` become `sku`, `name`.
- Run results: `skipped_fgs` becomes `skipped_items` (SKU), and `skipped_details[].fg` becomes `skipped_details[].sku`.
- Breaking for the web app only. The web app changes in the same PR (H06). The integration API keeps its wire (below).

## Forecast (`/api/app/forecast`, `forecast.route.ts`)

| Method | Path | Change | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/` , `/export` | rows from item forecast rows only (BR5); identity fields per Contract rule; `category_slug` filter on item categories | `forecast:read` | 200 | 401, 403 | implemented |
| GET | `/:item_id` | renamed from `/:fg_slug` | `forecast:read` | 200 | 401, 403, 404 | implemented |
| PATCH | `/manual-update`, `/safety-ratio`, `/others/safety-percentage` | body `item_id` replaces `fg_slug` | `forecast:adjust` | 200 | 401, 403, 404, 409, 422 | implemented |
| PATCH | `/bulk-reset`, `/others/bulk-reset` | body `item_ids` (max 500) replaces `fg_slugs` | `forecast:adjust` | 200 | 401, 403, 422 | implemented |
| DELETE | `/reset/:item_id` | renamed from `/reset/:fg_slug` | `forecast:adjust` | 200 | 401, 403, 404 | implemented |
| POST | `/report/csv`, `/report/print`, `/others/report/*` | `selected_ids` are item ids | `forecast:read` | 200 | 401, 403, 422 | implemented |
| PATCH | `/finalize`, `/unfinalize`, `/others/*`, DELETE `/period` | no wire change; touch item rows only | unchanged | 200 | unchanged | implemented |
| POST | `/run` | body `item_id?` replaces `fg_slug?`; plans eligible FG items (BR1–BR3) | `forecast:run` | 202 | 401, 403, 404, 409, 422 | implemented |
| GET | `/run/:jobId` | result fields per Contract rule | `forecast:run` | 200 | 401, 403, 404 | implemented |

## Settings (`/api/app/forecast/settings`)

| Method | Path | Change | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/groups`, `/groups/:id` | members are FG items: `item_id`, `sku`, `name`; `member_count` counts item members only (BR7) | `forecast:read` | 200 | 401, 403, 404 | implemented |
| POST, PUT | `/groups`, `/groups/:id` | member `item_id` replaces `fg_slug`; an RM item or an unknown id → 422 (AC9) | `forecast:settings` (PUT also `acuan-manage`, `edar-manage`) | 201, 200 | 401, 403, 404, 409, 422 | implemented |
| GET | `/item-options` | renamed from `/fg-options`; live FG items, ACTIVE; `item_id`, `sku`, `name`, `status`, and the stored `reference_distribution_percentage` (null), `distribution_percentage`, `safety_percentage` of the item's parameter row (defaults null, 0, 0 without a row), as the old FG option, so a new member keeps the values set in the Builder or the import | `forecast:read` | 200 | 401, 403 | implemented |
| POST | `/groups/bootstrap-preview`, `/groups/bootstrap-confirm` | suggestions from item names; Others from `is_others` (BR10) | `forecast:read` / `forecast:settings` | 200 | 401, 403, 409, 422 | implemented |
| GET | `/history` | new snapshots hold `item_id`, `sku`, `name`; old snapshots keep `fg_slug`, `fg_code`, `fg_name` and still parse | `forecast:read` | 200 | 401, 403 | implemented |

## Sales Analytics (`/api/app/forecast/sales-analytics`)

| Method | Path | Change | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/`, `/summary`, `/channels` | reads FG item issuance; rows per Contract rule; Hampers by item category slug (BR17) | `forecast:read` | 200 | 401, 403 | implemented |
| POST | `/report/csv`, `/report/print` | `selected_ids` are item ids | `forecast:read` | 200 | 401, 403, 422 | implemented |

## Item FG (`/api/app/item/fg`)

| Method | Path | Change | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| POST | `/` | optional `forecast {group: {id, version, role} \| null, z_value, lead_time, safety_percentage}`; without it, a new FG item gets a parameter row with the defaults (AC19b) | `item:fg:write`; `forecast` also needs `forecast:read` and `forecast:settings` | 201 | 401, 403, 409, 422 | implemented |
| PUT | `/:id` | optional `forecast_change {current: {id, version} \| null, next: {id, version, role} \| null}` and `z_value`, `lead_time`, `safety_percentage` (same shape as the old FG `forecast_group_change`); absent = no change | same | 200 | 401, 403, 404, 409, 422 | implemented |
| GET | `/`, `/:id` | adds `forecast {group: {id, name, role} \| null, z_value, lead_time, safety_percentage}`; query `forecast_group_id` (UUID or `none`) | `item:fg:read` | 200 | 401, 403, 404 | implemented |
| POST | `/report/csv`, `/report/print` | report column key `forecast_group` ("Grup Forecast", the group name) for the visible list column (added during T13, 2026-12-08) | `item:fg:read` | 200 | 401, 403, 422 | implemented |
| POST | `/import/preview`, `/import/execute` | optional columns `FORECAST GROUP` (group name), `Z VALUE`, `FORECAST LEAD TIME`, `SAFETY`; a filled cell without the forecast keys is a row error | `item:fg:read` / `item:fg:write` | 200, 202 | 401, 403, 413, 422 | implemented |

## Old FG master (`/api/app/inventory/fg`)

| Method | Path | Change | Status |
|---|---|---|---|
| POST, PATCH | `/`, `/:slug` | `forecast_group`, `forecast_group_change`, `z_value`, `lead_time`, `safety_percentage`, `distribution_percentage` leave the request schema; a sent value is stripped and writes nothing (AC19) | implemented |
| GET | `/`, `/:slug` | the forecast group and parameter fields leave the response | implemented |
| POST | builder, import | the forecast step and the columns `SAFETY`, `DISTRIBUTION`, `Z VALUE`, `LEAD TIME` leave | implemented |

## Old recipe (`/api/app/forecast/recipe`)

| Method | Path | Change | Status |
|---|---|---|---|
| all | `/forecast/recipe/*` (list, detail, write, delete, export, import, materials) | removed; the router mount goes (AC22: 404). `recipe-bom.shared.ts` stays for RM planning until S3b. Permission keys `forecast:recipe:*` stay until S12 | implemented |

## Integration (`/api/integration/v1/forecast-groups`)

| Method | Path | Change | Status |
|---|---|---|---|
| GET | `/forecast-groups` (page) | wire shape unchanged except: the member field `slug` is removed (BR14, user 2026-12-08; breaking for clients, see README → Rollout); members from FG items: `code` = SKU; `status` from the item (`ACTIVE`, `NEW_LAUNCHING`, `DISCONTINUE`); UNGROUPED = live FG items without a group | implemented |

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 403 | `FORBIDDEN` | an item FG write or import row sets forecast fields without `forecast:read` and `forecast:settings` | implemented |
| 404 | `NOT_FOUND` | `item_id` is unknown, deleted, or not an FG item (forecast paths) | implemented |
| 409 | `CONFLICT` | group `version` changed; the item is in another group | implemented (existing rules) |
| 422 | `VALIDATION_ERROR` | a group member is not a live FG item; `z_value`, `lead_time`, or `safety_percentage` out of range (old FG ranges) | implemented |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-08 | Forecast, Settings, Sales Analytics: `fg_slug` → `item_id`, FG identity fields → item fields; `/fg-options` → `/item-options` | yes, web app only, same PR | implemented |
| 2026-12-08 | Item FG: `forecast` on create, read, list filter, import columns | no (additive) | implemented |
| 2026-12-08 | Old FG master: forecast fields removed | yes, web app only, same PR | implemented |
| 2026-12-08 | `/forecast/recipe/*` removed | yes, web app only, same PR | implemented |
| 2026-12-08 | Integration `forecast-groups`: values from FG items; member `slug` removed | yes (integration clients; README → Rollout) | implemented |
