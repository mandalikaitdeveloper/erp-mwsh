# Production — Resep (BOM) — API

Slice S3a-1. The recipe endpoints live under `/api/app/production/recipe` in the new module `production`. Each route takes `production:recipe:read` or `production:recipe:write` (BR12). The item of a recipe is always an FG item: an `item_id` of an RM item, of an unknown item, of an item in Trash, or of a `NEW_LAUNCHING` FG item answers 404 (BR5). After the contract lock, the source of truth is `@erp/shared` (`packages/shared/src/production/recipe/`) and the route files. Requirements: [README.md](README.md). Screens: [ui.md](ui.md). Error envelope and codes: `apps/api/docs/ERROR_HANDLING.md`. Status of every row: implemented on the branch `feature/item-recipe` (QA pending).

Wire names: the FG item is `item_id` (UUID) in paths and bodies, and `item_id`, `sku`, `name` in responses. A component is `component_item_id`, `component_sku`, `component_name` (README BR21: the CSV column is `RM SKU`). No slug, no `code`, no `barcode`. The CSV headers are `FG SKU` and `RM SKU` (BR21).

The schemas live in `packages/shared/src/production/recipe/` (H01): the backend schema file only re-exports them, and the list response is `zPaginated(...)`.

Static paths come before `/:item_id` in the route file (`/lookup/components`, `/components/:item_id`, `/report/*`, `/import/*`).

| Method | Path | Purpose | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/app/production/recipe` | List report of FG items, tab by `recipe_state`, with the "Sales" history block (BR13, BR14, BR28), paged for the infinite list (D10) | `production:recipe:read` | 200 | 401, 403, 422 | implemented |
| GET | `/api/app/production/recipe/:item_id` | One recipe for the edit sheet: description, lines with `valid`, and the item `version` (BR9, BR11, BR33) | `production:recipe:read` | 200 | 401, 403, 404, 422 | implemented |
| PUT | `/api/app/production/recipe/:item_id` | Save: replace the description and all lines in one write; creates the recipe when none exists. Sends `version` (BR2–BR9, BR33–BR35) | `production:recipe:write` | 200 | 400, 401, 403, 404, 409, 413, 422 | implemented |
| DELETE | `/api/app/production/recipe/:item_id` | Delete the recipe and its lines; the FG item stays (BR10) | `production:recipe:write` | 200 | 401, 403, 404, 422 | implemented |
| GET | `/api/app/production/recipe/lookup/components` | Eligible component lookup for the sheet (`search`, `page`, `take` ≤ 50): live items with Others off that are RM items or FG items with the setting on, excluding the FG of the recipe when `recipe_item_id` is sent (BR6) | `production:recipe:write` | 200 | 401, 403, 422 | implemented |
| GET | `/api/app/production/recipe/components/:item_id` | Component detail page: the component, its allocation to the FG items that use it, "Sales" history per line, and the commercial block (BR28) | `production:recipe:read` | 200 | 401, 403, 404, 422 | implemented |
| POST | `/api/app/production/recipe/report/csv` | CSV of the filtered list or of the selected FG items; default columns `FG SKU`, `FG NAME`, `FG UNIT`, `RM SKU`, `RM NAME`, `RM UNIT`, `QUANTITY`, `USE SIZE CALC` (BR15) | `production:recipe:read` | 200 | 400, 401, 403, 409, 413, 422 | implemented |
| POST | `/api/app/production/recipe/report/print` | Print data of the same rows and columns | `production:recipe:read` | 200 | 400, 401, 403, 409, 413, 422 | implemented |
| POST | `/api/app/production/recipe/import/preview` | Upload a CSV; parse, classify, store the preview for the caller. `bodyLimit` 11 MiB multipart, file 10 MiB, 50,000 data rows (BR16, S06) | `production:recipe:write` | 200 | 400, 401, 403, 413 | implemented |
| GET | `/api/app/production/recipe/import/preview/:import_id` | The stored preview of the caller | `production:recipe:write` | 200 | 401, 403, 404, 422 | implemented |
| POST | `/api/app/production/recipe/import/execute` | Queue the import job (`import_id`, `mode`). Idempotent: a repeat answers 202 with the same job; another mode answers 409 (BR20, J03) | `production:recipe:write` | 202 | 400, 401, 403, 404, 409, 422 | implemented |
| GET | `/api/app/production/recipe/import/status/:import_id` | Job state, progress, and the result | `production:recipe:write` | 200 | 401, 403, 404, 422 | implemented |

Changed existing endpoints of the item feature (BR26, BR30, BR36). All keep their paths, their keys, and their success shape (additive only):

| Method | Path | Change | Status |
|---|---|---|---|
| PUT | `/api/app/item/fg/:id` | Turning `plan_purchase` off on an FG item that is a component of a live recipe answers 409 `COMPONENT_USED_IN_RECIPE` (BR30). The FG Builder uses this route, so it is covered | implemented |
| PATCH | `/api/app/item/fg/plan-purchase` | The same check for every item that turns off; the whole batch is refused with 409 `COMPONENT_USED_IN_RECIPE` (BR30) | implemented |
| POST | `/api/app/item/fg/import/preview`, `/execute` | A row with `PLAN PURCHASE` = `FALSE` for a stored component is a row error with the same text; the worker re-checks under the row lock (BR30) | implemented |
| DELETE | `/api/app/item/fg/:id` | The Trash of an FG item gains two query fields: `delete_recipe` (boolean, default false) and `version`, which is required when `delete_recipe` is true and refused otherwise. With `delete_recipe` the transaction also hard deletes the recipe and increments `version` once (BR36). Needs `item:fg:delete`, and `production:recipe:write` when `delete_recipe` is true: without it the answer is 403 `FORBIDDEN`. The response stays `ResponseItemSchema`. With `delete_recipe=true` the item carries `recipe_line_count: 0`. Without it the item has no `recipe_line_count` field. The RM route is unchanged | implemented |
| GET | `/api/app/item/fg`, `/api/app/item/fg/:id` | The response item gains `recipe_line_count` (integer; the number of lines of its recipe, 0 without a recipe; null for an actor without `production:recipe:read`). It is optional in `ResponseItemSchema`, which is not `.strict()` (H06: additive), and absent for RM items. The list reads it with one grouped query on the page ids (D09) | implemented |
| DELETE | `/api/app/item/{type}/:id/permanent` | An FG item with a recipe answers 409 `ITEM_HAS_RECIPE`; an item that is a component answers 409 `ITEM_IN_RECIPE` (BR26) | implemented |
| DELETE | `/api/app/item/{type}/trash` | Skips the items with a recipe or a use as component, as it skips items with issuance; `skipped` counts all reasons (BR26). The activity log row names the count of each reason (issuance, recipe, component) | implemented |

The retention job has no endpoint: it skips the same items (flow.md → Item delete paths).

Rate limit (S15): the two report routes take two limiters, 30 requests per 60 s per account and 30 per 60 s per client IP, with their own namespace `production-recipe-report`, as `item/issuance/issuance.route.ts`. NODE_ENV=test skips them (L190). Body limits (S06): the save 512 KiB, the report 16 MiB (`REPORT_MAX_BODY_BYTES`), the import preview 11 MiB.

## Permission keys

| Key | Routes | Registry |
|---|---|---|
| `production:recipe:read` | list, detail, component detail, report CSV and print | new group `production` in `CATALOG`; level `view`; scope `production-recipe` (README BR12, data.md) |
| `production:recipe:write` | save, delete, component lookup, the four import routes | level `manage`; depends on `production:recipe:read` |

The keys are locked here before the BE and FE tracks start (backend-auth checklist A, step 6). The web `PERMISSIONS` object reads the registry. The item routes of the table above keep `item:fg:write`, `item:fg:delete`, and `item:rm:delete`.

## Queries

| Endpoint | Param | Values | Default |
|---|---|---|---|
| List | `page`, `take` | page ≥ 1; take 1–100; offset inside the ADR 0013 list window | 1, 50 (the infinite list sends 50, ui.md) |
| List | `recipe_state` | `all`, `with_recipe`, `without_recipe` | `all` (the tabs send the other two) |
| List | `search` | part of the FG `sku` or `name`, or of a component `sku` or `name`, case-insensitive (BR13); at most 100 characters | – |
| List | `category_id`, `size`, `status` | an item category id; a whole number above 0; `ACTIVE` or `DISCONTINUE` (`NEW_LAUNCHING` answers 422, BR5) | – |
| List | `sortBy`, `sortOrder` | `sku`, `name`, `updated_at`; `asc`, `desc` (D05); the tie-break is `item_id` ascending (D10) | `updated_at`, `desc` (an FG item without recipe sorts by its own `updated_at`) |
| List | `start_month`, `start_year`, `horizon` | 1–12; 2000–2100; 1–12, at least 4 in effect | the current UTC month, 4 |
| Component detail | `start_month`, `start_year`, `horizon` | as the list | as the list |
| Lookup | `search`, `page`, `take`, `recipe_item_id` | `recipe_item_id` (optional) excludes the FG item itself (BR6) | – |

Query values use `zQueryNumber` from `@erp/shared`, not `z.coerce`. The list calculates the "Sales" block only when `recipe_state` is not `without_recipe`, as the legacy list does.

## Response bodies

| Endpoint | `data` |
|---|---|
| List | `items[]`: `item_id`, `sku`, `name`, `unit`, `status`, `description`, `line_count`, `lines[]` (`component_item_id`, `component_sku`, `component_name`, `component_unit`, `component_type`, `quantity`, `use_size_calc`, `valid`, `invalid_reason`), `updated_by`, `updated_at`, `version`, and `calculation` (below); plus `total`, `page`, `take`, `query` |
| Detail | one list item without `calculation` |
| Save | the detail after the save, with the new `version` |
| Delete | `{ message }` |
| Lookup | `items[]`: `item_id`, `sku`, `name`, `unit`, `type`; plus `total`, `page`, `take` |
| Component detail | `component` (`item_id`, `sku`, `name`, `unit`, `type`, `category`), `period`, `stock`, `total_requirement`, `stock_gap` (each the legacy `available: false` amount while S7 and S8 are open), `affected_fg_count`, `allocations[]` (`item_id`, `sku`, `name`, `history[4]`, `monthly`, `safety_stock`), `totals` (`history[4]`; `monthly` and `safety_stock` unavailable), and `commercial_access` with, when true, `commercial` (supplier name, source, price, currency, category) |

`calculation` keeps the legacy shape so the legacy pills return when S8 and S7 fill the data: `period`, `eligible`, `history[4]` of `{ month, year, amount }` (the "Sales" months; zero for a month without rows), and `forecast` and `safety_stock` as the `amount` union `{ available: false, value: null }` (README BR28). `eligible` is true for an ACTIVE FG item. For another status `eligible` is false and every `amount` is unavailable, which the screen shows as "FG tidak memenuhi syarat" (A8). Each `lines[]` entry has `invalid_reason` (`TRASHED`, `OTHERS`, `NOT_BOUGHT`, or `null`) when `valid` is false (BR11). `quantity` is a JSON number. The commercial block follows README BR28: it appears only when the actor holds the read key of the component type and the supplier keys of item purchase BR8; the controller strips it otherwise (`hasPerm`).

## Save body

`version` (the item `version` the sheet loaded), `description` (optional, at most 500), `items[]` (1–100): `component_item_id`, `quantity`, `use_size_calc` (default false). The body carries no `updated_by`, no status, and no total (S10). A repeated `component_item_id` is allowed (BR35). A body over 512 KiB answers 413.

## CSV and import format

| Part | Rule |
|---|---|
| Required headers | `FG SKU`, `RM SKU`, `QUANTITY`, `USE SIZE CALC` (BR21). Compared trimmed and in upper case. A missing or a duplicate header refuses the file. `FG CODE` and `RM BARCODE` are not accepted |
| Ignored headers | `DESCRIPTION`, `FG NAME`, `FG UNIT`, `RM NAME`, `RM UNIT`, and any other header, as the legacy parser (`import-parse.shared.ts:44-52`) |
| `QUANTITY` | digits with a dot and at most 6 decimals, in the range of BR3 |
| `USE SIZE CALC` | exactly `TRUE` or `FALSE` |
| Group key | the trimmed `FG SKU` (at most 255 characters; a longer or empty one is an orphan row error) |
| Limits | 10 MiB, 50,000 data rows, a CSV record of at most 102,400 characters |

The default CSV export has the eight columns of the table above, so a new export imports again. A cell that starts with `=`, `+`, `-`, `@`, tab, or CR is escaped by the shared report serializer (S18, AB2). The SKU rule (item parent BR4) keeps such a character out of a SKU, and the L322 data check found none in the legacy codes, so the import needs no decoder for the legacy marker `'ERP-TEXT:`.

Row result in the preview:

| Result | When |
|---|---|
| `valid` | the group has no error; the row can write |
| `warning` | a pair line (`FG SKU` = `RM SKU`, FG item with the setting on, BR29); the group stays valid |
| `skipped` | any other error of the group (BR17, BR18, BR34): unknown or excluded FG item, not an FG item, unknown or not eligible component, bad quantity or flag, own-item line of an FG item with the setting off, a loop |

Preview response fields (names for the contract, README ARC answer 14): `import_id`, `payload_hash`, `total_fg`, `total_rows`, `valid_fg`, `invalid_fg`, `orphan_rows`, `warning_rows`, `rows[]` (`row_number`, `fg_sku`, `rm_sku`, `quantity_text`, `use_size_calc_text`, `status`, `errors[]`, `warnings[]`), `groups[]`, `orphan_errors[]`. The fingerprint `payload_hash` is a SHA-256 over JSON tuples of the resolved group (`fg_item_id`, `fg_sku`, the lines as `[component_item_id, component_sku, quantity, use_size_calc, row_number]`, `errors`, `warnings`) and the orphan errors, never over a delimited text (L267).

## Import status

| Field | Meaning |
|---|---|
| `import_id`, `state` | `queued`, `active`, `completed`, `failed` |
| `progress`, `attempts_made`, `failed_reason` | 0–100; BullMQ attempts; set when `state` is `failed` |
| `result.total_fg`, `result.total_rows` | groups and rows in the file |
| `result.created`, `result.replaced`, `result.appended`, `result.skipped_fg` | groups per outcome |
| `result.rows_applied`, `result.rows_skipped` | rows per outcome |
| `result.not_created_pair_only` | recipes not created because the file had only the pair line (BR29) |
| `result.groups[]` | per group: `fg_sku`, `outcome` (`created`, `replaced`, `appended`, `skipped`), `row_count`, `reasons[]`, `warnings[]` |
| `result.orphan_errors[]` | rows without a usable `FG SKU` |

## Error cases

| Status | `code` | When |
|---|---|---|
| 400 | `INVALID_RECIPE_COMPONENT` | A line of a save has a component that is unknown, in Trash, Others on, an FG item with the setting off, or the FG item itself. Message "Satu atau lebih bahan baku tidak ditemukan atau tidak valid" (the legacy text, README AC8). `details.lines[]`: `index`, `reason` (`UNKNOWN`, `TRASHED`, `OTHERS`, `NOT_BOUGHT`, `SELF`) (BR6, BR11) |
| 400 | `RECIPE_LOOP` | A save closes a loop. Message "Resep berputar: A → B → A". `details.chain[]`: the SKUs (BR34) |
| 400 | `INVALID_CSV_FORMAT` | Import header errors, empty file, malformed CSV (BR21) |
| 400 | `REPORT_TOO_LARGE` | A report that would emit more than 50,000 rows (BR15, S18; the shared `assertReportSize`) |
| 404 | `ITEM_NOT_FOUND` | `item_id` unknown, an RM item, in Trash, or `NEW_LAUNCHING` (BR5); a delete of a missing recipe ("Resep belum ada") |
| 403 | `FORBIDDEN` | `DELETE /api/app/item/fg/:id` with `delete_recipe` by an actor without `production:recipe:write`. Message "Tidak memiliki izin untuk menghapus resep produk ini." (BR36). The check runs before any write |
| 404 | `IMPORT_SESSION_NOT_FOUND` | A foreign or expired import session (BR20) |
| 409 | `STALE_VERSION` | The save sent an old `version` (BR33); the Trash with `delete_recipe` sent an old `version` (BR36) |
| 409 | `CONFLICT` | The Trash with `delete_recipe` of an item that is already in Trash (the existing message "Item sudah ada di Trash"); a report selection that changed; an import execute with another mode; a parallel write that the lock order cannot serialize |
| 409 | `COMPONENT_USED_IN_RECIPE` | Turning the setting off on a component of a live recipe (BR30). `details.used_in[]` (at most 20): `sku`, `recipes[]` (FG SKUs, at most 20), `recipes_total` |
| 409 | `ITEM_HAS_RECIPE` | Permanent delete of an FG item that has a recipe (BR26). Message "Item tidak dapat dihapus permanen karena masih memiliki resep" |
| 409 | `ITEM_IN_RECIPE` | Permanent delete of an item that is a component. `details.recipes[]`, `recipes_total` (BR26). Message "Item tidak dapat dihapus permanen karena dipakai di resep" |
| 409 | `CONFLICT` | Permanent delete refused by any other foreign key. Message "Item tidak dapat dihapus permanen karena masih dipakai data lain". It replaces the old mapping of every refusal to `ITEM_HAS_ISSUANCE` (BR26) |
| 413 | `PAYLOAD_TOO_LARGE` | A save body over 512 KiB; an import file over 10 MiB or 50,000 rows; a report body over 16 MiB |
| 422 | `VALIDATION_ERROR` | A field fails the shared schema (a quantity out of range, a `status` of `NEW_LAUNCHING`, an empty `items`, a body without `version`; a Trash with `delete_recipe` and no `version`, or with `version` and no `delete_recipe`) |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-30 | New endpoints above; new permission keys `production:recipe:read` and `production:recipe:write`; item permanent delete gains 409 `ITEM_HAS_RECIPE` and `ITEM_IN_RECIPE`; Clean Trash `skipped` counts recipe reasons too; the item edit, the bulk set, and the item import gain 409 `COMPONENT_USED_IN_RECIPE`; the FG Trash gains the query fields `delete_recipe` and `version` and the 403; the FG list and detail gain `recipe_line_count` | no (additive; new paths only, H06) | implemented |
