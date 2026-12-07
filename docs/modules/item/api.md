# Item — API

FG items and RM items have the same endpoint set under two base paths. `{type}` is `fg` or `rm`. Each route takes the key of its type: `item:fg:*` or `item:rm:*` (BR14). A route never returns or changes an item of the other type: an id of the other type answers 404 (AB3).

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/app/item/{type}` | List, page and take (D10, ADR 0013 list window) | `item:{type}:read` | 200 | 401, 403, 422 | implemented |
| GET | `/api/app/item/{type}/:id` | One item (FG Builder edit load, RM dialog) | `item:{type}:read` | 200 | 401, 403, 404, 422 | implemented |
| POST | `/api/app/item/{type}` | Create | `item:{type}:write` | 201 | 401, 403, 409, 422 | implemented |
| PUT | `/api/app/item/{type}/:id` | Edit with the expected `version` (D12); the type and the SKU never change (BR1, BR20): the body has no `sku` | `item:{type}:write` | 200 | 401, 403, 404, 409, 422 | implemented |
| PATCH | `/api/app/item/{type}/status` | Bulk status, at most 500 ids | `item:{type}:write` | 200 | 401, 403, 409, 422 | implemented |
| DELETE | `/api/app/item/{type}/:id` | Move to Trash | `item:{type}:delete` | 200 | 401, 403, 404, 409 | implemented |
| PATCH | `/api/app/item/{type}/:id/restore` | Restore from Trash | `item:{type}:delete` | 200 | 401, 403, 404, 409 | implemented |
| DELETE | `/api/app/item/{type}/:id/permanent` | Permanent delete of one item in Trash (BR26); a live item answers 409 | `item:{type}:delete` | 200 | 401, 403, 404, 409 | implemented |
| PATCH | `/api/app/item/{type}/others` | Bulk Others on or off, at most 500 ids (BR22); response `{ count }` | `item:{type}:write` | 200 | 401, 403, 409, 413, 422 | implemented |
| POST | `/api/app/item/{type}/report/print` | Print data, `scope` ALL or SELECTED, chosen columns (BR25); same cap and errors as the CSV report | `item:{type}:read` | 200 | 400, 401, 403, 409, 413, 422 | implemented |
| DELETE | `/api/app/item/{type}/trash` | Clean Trash: delete every item of the type in Trash | `item:{type}:delete` | 200 | 401, 403 | implemented |
| POST | `/api/app/item/{type}/report/csv` | Export CSV, `scope` ALL (with the list filters) or SELECTED (ids); cap 50,000 rows (S18), as `.agents/skills/export-csv/SKILL.md:60-62` | `item:{type}:read` | 200 | 400 over the cap, 401, 403, 409 stale selection, 413 body over 16 MiB, 422 | implemented |
| POST | `/api/app/item/{type}/import/preview` | Upload a CSV, parse, store the preview. `bodyLimit` 5 MiB, checked before parsing (S06); at most 10,000 data rows, as the RM import (`inventory/rm/import/import.service.ts:26`) | `item:{type}:read` | 200 | 401, 403, 413, 422 | implemented |
| GET | `/api/app/item/{type}/import/preview/:import_id` | Preview rows with their result | `item:{type}:read` | 200 | 401, 403, 404 | implemented |
| POST | `/api/app/item/{type}/import/execute` | Queue the import job (`import_id`, `mode` `update` (default) or `skip`, BR23). The first execute binds the mode to the import; a repeat with the other mode answers 409 `IMPORT_MODE_MISMATCH` and starts nothing. Idempotent: a repeat answers 202 with the same job, one effect (AB5, J03); an expired or unknown preview answers 404 | `item:{type}:write` | 202 | 401, 403, 404, 409 | implemented |
| GET | `/api/app/item/{type}/import/status/:import_id` | Job progress and counts | `item:{type}:read` | 200 | 401, 403, 404 | implemented |
| GET | `/api/app/item/category` | Item category lookup (`search`, `take`) | none — S01 global lookup read: add `item/category` to `GLOBAL_LOOKUP_READ_ROUTES` in `scripts/check-security-quality.ts` (owner decision: README A3, accepted at Ready 2026-11-27; plan 1 records it in its task row and Execution Context, as `rules/security.md` → S01 requires, and the PLAN review checks it). Tests: 401 without a token, 200 for a token without a permission | 200 | 401, 422 | implemented |

Wire names: `sku` replaces `code` and `barcode` (user, 2026-11-27). The request and response schemas live in `packages/shared/src/item/`. Create and edit take the category as a name (`category`); the service finds it or creates it (BR8). Unit and size use the existing master lookups.

## List query

| Param | Values | Default |
|---|---|---|
| `page`, `take` | page ≥ 1; take 1–100; offset inside the list window of ADR 0013 (`docs/architecture/0013-list-offset-window.md`) | 1, 25 |
| `view` | `main` (live, not DISCONTINUE), `discontinue` (live, DISCONTINUE), `trash` | `main` |
| `search` | part of `sku`, `name`, unit name, or category name, case-insensitive (BR27) | – |
| `category_id`, `status`, `unit_id`, `is_others` | an item category id; one `ItemStatus` value; a unit id; true or false | – |
| `size`, `gender` | FG only: a size value (integer; `finish_good_sizes.size` is unique, and the size lookup returns values without ids); one `GENDER` value (an RM request with them answers 422) | – |
| `sortBy` | `sku`, `name`, `category`, `status`, `updated_at`, `created_at` (D05) | `updated_at` |
| `sortOrder` | `asc`, `desc` | `desc` |

## CSV columns

One column set per type for the import template, the import, and the export (BR11). Headers are upper case.

| Type | Columns |
|---|---|
| FG | `SKU`, `NAME`, `CATEGORY`, `UNIT`, `STATUS`, `SIZE`, `GENDER`, `OTHERS`, `DESCRIPTION`, `PLAN PURCHASE`, `SUPPLIER`, `SUPPLIER NAME`, `PRICE`, `CURRENCY`, `MOQ`, `LEAD TIME` |
| RM | `SKU`, `NAME`, `CATEGORY`, `UNIT`, `STATUS`, `MIN STOCK`, `OTHERS`, `DESCRIPTION`, `SUPPLIER`, `SUPPLIER NAME`, `PRICE`, `CURRENCY`, `MOQ`, `LEAD TIME` |

The purchase columns come from slice S2B; their cell rules are in [purchase-csv/api.md](purchase-csv/api.md#import-cell-rules).

## Response bodies of the state actions

Added after the contract lock (plan 1 N7), additive, in `packages/shared/src/item/`:

| Endpoint | Response `data` |
|---|---|
| `DELETE /:id`, `PATCH /:id/restore` | the item (`ResponseItemDTO`) after the change |
| `DELETE /trash` | `{ count }`: items deleted |
| `PATCH /status` | `{ count }`: items changed |
| `GET /api/app/item/category` | an array of `ResponseItemCategoryDTO` (no paging; `take` bounds it) |

The report column keys are split by type: the FG keys hold `size`, `gender`, and `is_others`; the RM keys hold `min_stock` and `is_others` (BR6, N8). A report request of one type refuses a column of the other type with 422.

## Import status

`GET /api/app/item/{type}/import/status/:import_id` answers this DTO (schema in `packages/shared/src/item/`):

| Field | Meaning |
|---|---|
| `import_id` | The preview id |
| `state` | `queued`, `running`, `completed`, or `failed` |
| `total` | Data rows in the file |
| `processed` | Rows handled so far |
| `created`, `updated`, `restored` | Rows per result |
| `failed` | Rows with a row error at execute |
| `errors` | At most 100 entries: `row` (file row number), `sku`, `message` |
| `failed_reason` | Set when `state` is `failed` |

A text cell that starts with `=`, `+`, `-`, or `@` (name, category, description) is written with a reversible marker from `packages/shared/src/item/import/`, and the import decodes it, so an export file re-imports with the same values (BR11; `.agents/skills/export-csv/references/backend.md:83-88`). The plain `'` prefix does not round-trip.

## Error cases

| Status | `code` | When | Status |
|---|---|---|---|
| 409 | `SKU_TAKEN` | The SKU belongs to another item, of any type, live or in Trash (BR2); `details` names the field `sku` | implemented |
| 409 | `IMPORT_MODE_MISMATCH` | A repeat import execute with another mode than the first execute (BR23, S11) | implemented |
| 409 | `STALE_VERSION` | The edit sends a `version` that is not the stored one (D12) | implemented |
| 409 | `CONFLICT` | Trash of an item in Trash, restore of a live item; bulk status with a missing or trashed item (the message lists the SKUs) | implemented |
| 413 | `PAYLOAD_TOO_LARGE` | Import file over 5 MiB or over 10,000 data rows; report request body over 16 MiB | implemented |
| 400 | `BAD_REQUEST` | Export over 50,000 rows: "Data terlalu besar. Persempit filter; maksimal 50.000 baris." | implemented |
| 409 | `CONFLICT` | SELECTED export with an id that is not a live item of the path type: "Pilihan data berubah. Refresh dan pilih ulang." | implemented |
| 422 | `VALIDATION_ERROR` | A field fails the shared schema, a field of the other type is sent (BR6), or `status` is not an `ItemStatus` value | implemented |
| 404 | `NOT_FOUND` | The id does not exist, or belongs to the other type | implemented |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-27 | New module `item`: all endpoints above; new permission keys `item:fg:read`, `:write`, `:delete`, `item:rm:read`, `:write`, `:delete` | no (additive) | [plan 1](../../plans/2026-11-27-item-foundation.md) |

## S1b delta (item issuance)

Planned by [issuance/api.md](issuance/api.md) (BR13 of [issuance/README.md](issuance/README.md)):

| Endpoint | Change | Status |
|---|---|---|
| `DELETE /api/app/item/{type}/:id/permanent` | An item with issuance answers 409 `ITEM_HAS_ISSUANCE` | implemented ([S1b plan](../../plans/2026-11-27-item-issuance.md)) |
| `DELETE /api/app/item/{type}/trash` | Deletes only items without issuance; response `{ count, skipped }` (`skipped` is additive) | implemented ([S1b plan](../../plans/2026-11-27-item-issuance.md)) |

## S3a-1 delta (production recipe)

Designed by [production/recipe/api.md](../production/recipe/api.md#error-cases) (BR26, BR30, BR36 of [production/recipe/README.md](../production/recipe/README.md)). All changes are additive (H06). Each path and each key stays as above. Flow: [production/recipe/flow.md](../production/recipe/flow.md#trash-with-the-recipe-br36).

| Endpoint | Change | Status |
|---|---|---|
| `DELETE /api/app/item/fg/:id` | New query fields `delete_recipe` (boolean, default false) and `version`. `version` is required with `delete_recipe=true` and refused without it (422). With `delete_recipe`, the Trash hard deletes the recipe and increments the FG item `version` once, in one transaction (BR36). The actor also needs `production:recipe:write`: without it the answer is 403 `FORBIDDEN`, before any write. A stale `version` answers 409 `STALE_VERSION`. With `delete_recipe=true` the response item carries `recipe_line_count: 0`. Without it the response item has no `recipe_line_count` field. The RM route has no such query | implemented |
| `GET /api/app/item/fg`, `GET /api/app/item/fg/:id` | The response item gains `recipe_line_count` (the number of lines of its recipe; null for an actor without `production:recipe:read`; absent for RM items) | implemented |
| `DELETE /api/app/item/{type}/:id/permanent` | An FG item with a recipe answers 409 `ITEM_HAS_RECIPE`: "Item tidak dapat dihapus permanen karena masih memiliki resep". An item that is a component answers 409 `ITEM_IN_RECIPE` with `details.recipes[]` and `recipes_total`: "Item tidak dapat dihapus permanen karena dipakai di resep". The order of the checks: issuance, recipe, component. Any other foreign key refusal answers 409 `CONFLICT`: "Item tidak dapat dihapus permanen karena masih dipakai data lain" (it replaces the old mapping of every refusal to `ITEM_HAS_ISSUANCE`) | implemented |
| `DELETE /api/app/item/{type}/trash` | `skipped` counts the items with issuance, with a recipe, or used as a component. The activity log row names the count of each reason | implemented |
| `PUT /api/app/item/fg/:id`, `PATCH /api/app/item/fg/plan-purchase`, `POST /api/app/item/fg/import/*` | Turning `plan_purchase` off on a component of a live recipe answers 409 `COMPONENT_USED_IN_RECIPE` (BR30). The item import reports a row error with the same text | implemented |

New 409 codes: `ITEM_HAS_RECIPE`, `ITEM_IN_RECIPE`, `COMPONENT_USED_IN_RECIPE`. Their `details` are in [production/recipe/api.md](../production/recipe/api.md#error-cases).

## F1 delta (2026-12-07)

| Method | Path | Change | Status |
|---|---|---|---|
| PUT | `/api/app/item/rm/:id`, `/api/app/item/fg/:id` | 409 `UNIT_IN_RECIPE_LINE` when the new `unit_conversion_id` (null or another conversion) lacks a unit that a recipe line of this item uses ([recipe README](../production/recipe/README.md) BR47). The FG Builder uses the FG route. Shape: [recipe api.md → F1 delta](../production/recipe/api.md) | implemented (F1, [plan](../../plans/2026-12-07-item-recipe-line-unit.md)) |

## F2 delta (2026-12-07)

| Method | Path | Change | Status |
|---|---|---|---|
| POST, PUT | `/api/app/item/fg`, `/api/app/item/fg/:id` | Optional body field `recipe` (description, lines with an existing component or a `new_item` of four RM fields). Needs `production:recipe:write`; a `new_item` line also needs `item:rm:write`. One transaction with the FG item and the new RM items; one version bump. Shape and errors: [production/recipe/api.md → F2 delta](../production/recipe/api.md) | implemented ([plan](../../plans/2026-12-07-item-fg-builder-recipe.md)) |
