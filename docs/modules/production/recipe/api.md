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

## F1 delta — unit on recipe lines (ARC, 2026-12-07)

Requirements: README BR37–BR48. Status of every row: implemented ([plan](../../../plans/2026-12-07-item-recipe-line-unit.md)). All changes are additive (H06): no path, key, or success shape is removed. The response schemas are not `.strict()`, so an old client ignores the new fields.

### Changed endpoints

| Method | Path | Change |
|---|---|---|
| PUT | `/api/app/production/recipe/:item_id` | A line of `items[]` takes `unit_id` (whole number above 0, nullable, optional). Absent or null means the item unit. A `unit_id` equal to the component's item unit is stored as the item unit (null). A `unit_id` outside the component's unit options answers 400 `INVALID_RECIPE_UNIT` (BR37, BR38) |
| GET | `/api/app/production/recipe` | Each line gains `unit_id`, `unit`, `quantity_in_item_unit` (BR39). No `unit_options` in the list |
| GET | `/api/app/production/recipe/:item_id` and the save response | Each line gains `unit_id`, `unit`, `quantity_in_item_unit`, and `unit_options[]` (BR43) |
| GET | `/api/app/production/recipe/lookup/components` | Each item gains `unit_options[]` (BR43) |
| POST | `/api/app/production/recipe/report/csv`, `/report/print` | Two new report column keys, `unit` (`UNIT`) and `quantity_item_unit` (`QUANTITY RM UNIT`). The default column order is `FG SKU`, `FG NAME`, `FG UNIT`, `RM SKU`, `RM NAME`, `RM UNIT`, `QUANTITY`, `UNIT`, `QUANTITY RM UNIT`, `USE SIZE CALC` (BR44) |
| POST | `/api/app/production/recipe/import/preview`, `GET …/preview/:import_id` | The optional header `UNIT`; `rows[]` gains `unit_text` (the trimmed cell, empty when absent). The header `QUANTITY RM UNIT` is ignored (BR45) |
| POST | `/api/app/production/recipe/import/execute` | No change in the body; the worker re-checks the unit (BR45) |
| PUT | `/api/app/master/unit-conversion/:id` | 409 `UNIT_IN_RECIPE_LINE` when the new levels drop a unit that a recipe line uses (BR46) |
| PUT | `/api/app/item/rm/:id`, `/api/app/item/fg/:id` | 409 `UNIT_IN_RECIPE_LINE` when the new `unit_conversion_id` (null or another conversion) lacks a unit that a recipe line of this item uses (BR47). The FG Builder uses the FG route |

### New fields

| Field | Type on the wire | Meaning |
|---|---|---|
| `unit_id` (line, response) | integer or null | null = the item unit (BR37) |
| `unit` (line, response) | string | the name of the line unit; equals `component_unit` when `unit_id` is null |
| `quantity_in_item_unit` (line, response) | decimal string, at most 6 decimals, no trailing zeros | BR39; the server rounds the exact value half-up (`formatRatio`). It can be `"0"` for a very small value (A-F1-3) |
| `unit_options[]` | `{ unit_id: integer, name: string, ratio: { n: string, d: string } }` | the item unit first (`ratio` 1/1), then the other units of the component's conversion in tree order. `ratio` = item units per one of this unit, as an exact fraction of two digit strings (the bigint numerator and denominator, reduced). A component without a conversion has one option |

The client computes the sheet preview as `quantity × n ÷ d` with the shared fraction helper (`packages/shared/src/lib/unit-ratio.ts`), so the preview equals the server value (AC98).

### Import `UNIT` cell

| Cell | Result |
|---|---|
| column absent, or an empty cell | the item unit (BR45) |
| a name that equals, trimmed and case-insensitive, the `name` of one of the component's `unit_options` | that unit; the item unit is stored as null |
| anything else | row error "Satuan '<cell>' tidak ada di konversi <RM SKU>"; the group is skipped (BR17) |

The snapshot line of a group (`groups[].items[]`) gains the resolved `unit_id` (null = the item unit). The fingerprint `payload_hash` hashes the group line tuples (`import.service.ts:69-81`); each tuple becomes `[component_item_id, rm_sku, quantity, unit_id, use_size_calc, row_number]` (L267). So a `UNIT` edit that resolves to another unit gives a new hash. A `UNIT` cell that fails adds a row error to `groups[].errors`, which the hash already covers. Two cells that resolve to the same unit (`pcs ktp`, `PCS KTP`) give the same hash, because the import writes the same line. `rows[].unit_text` is display data only, as `quantity_text`.

### New error cases

| Status | `code` | When |
|---|---|---|
| 400 | `INVALID_RECIPE_UNIT` | A save line has a `unit_id` outside its component's unit options (BR38). Message "Satuan tidak ada di konversi bahan". `details.lines[]`: `index`. The component check (`INVALID_RECIPE_COMPONENT`) runs first |
| 409 | `UNIT_IN_RECIPE_LINE` | A conversion edit (BR46) or an item edit (BR47) would drop a unit that a recipe line uses. Message "Satuan <names> masih dipakai di resep: <FG SKUs>. Ubah baris resep itu dulu." `details.units[]`: `unit_id`, `name`, `recipes[]` (FG SKUs, at most 20), `recipes_total`. Recipes of FG items in Trash count (A-F1-2) |

### Contract changes (F1)

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-07 | Line `unit_id` in the save body (optional); line `unit_id`, `unit`, `quantity_in_item_unit` in every read; `unit_options[]` in the detail, the save response, and the lookup; report keys `unit`, `quantity_item_unit`; import `UNIT` and `rows[].unit_text`; 400 `INVALID_RECIPE_UNIT`; 409 `UNIT_IN_RECIPE_LINE` on the conversion edit and the item edit | no (additive) | implemented |

## F2 delta — step "Resep" in the item FG Builder (ARC, 2026-12-07)

Requirements: README BR27, BR49–BR55. Status of every row: implemented ([plan](../../../plans/2026-12-07-item-fg-builder-recipe.md)). All changes are additive (H06): one optional request field on two existing endpoints. No new path, no new key, no new response field. The Builder reads the recipe with the existing `GET /api/app/production/recipe/:item_id`.

### Changed endpoints

| Method | Path | Change |
|---|---|---|
| POST | `/api/app/item/fg` | Optional body field `recipe`. Absent: no recipe is written (today's behavior). Present: the FG item, the new RM items, and the recipe save in one transaction (BR27). `recipe` with zero lines is refused (422); the Builder sends no `recipe` for an empty create step (BR50) |
| PUT | `/api/app/item/fg/:id` | Optional body field `recipe`. Absent: the recipe stays (AC45, AC74). Present: it replaces the description and all lines (BR9, BR50). One save increments the item `version` once (BR53) |

### Body field `recipe` (`@erp/shared` item schema, composed from the production line schema)

| Field | Type on the wire | Rule |
|---|---|---|
| `recipe.description` | string or null, at most 500 | as the recipe save (BR9) |
| `recipe.items[]` | 1 to `PRODUCTION_RECIPE_MAX_LINES` lines; strict | as the recipe save (BR9, BR35) |
| line, existing component | `{ component_item_id, quantity, unit_id?, use_size_calc }` | the production `RecipeLineInputSchema` unchanged (BR6, BR37, BR38) |
| line, new RM item | `{ new_item: { sku, name, category, unit }, quantity, use_size_calc }`; strict, no `unit_id` and no `component_item_id` | `new_item` picks the four fields of the RM create schema (BR51). The line unit is the new item unit; a sent `unit_id` fails the strict schema (422) |
| new items in one save | – | `new_item.sku` unique in the save and different from the FG `sku` (create); `new_item.name` unique in the save, trimmed and case-insensitive. A repeat answers 422 at the path of the second line (`recipe.items.<i>.new_item.sku` or `.name`) |

### Permission checks (controller, before any write)

| Body | Needs | Else |
|---|---|---|
| no `recipe` | `item:fg:write` (route) | 403 |
| `recipe` | also `production:recipe:write` | 403, nothing saved (AC72, AB17) |
| a line with `new_item` | also `item:rm:write` | 403, nothing saved (AC111, AB24) |

### Error cases (F2)

The errors of the recipe save apply with the same `code` and message. `details.lines[].index` is the index in `recipe.items[]`.

| Status | `code` | When |
|---|---|---|
| 400 | `INVALID_RECIPE_COMPONENT` | an existing-component line fails BR6 (AC116, AB13) |
| 400 | `INVALID_RECIPE_UNIT` | an existing-component line has a unit outside its options (BR38) |
| 400 | `RECIPE_LOOP` | edit only: the new lines close a loop (AC115). A new FG item cannot close a loop: no recipe holds it yet |
| 409 | `SKU_TAKEN` | the FG `sku` or a `new_item.sku` belongs to another item, live or in Trash. `details[]` keeps today's issue shape (`item.shared.ts:122-125`) with `path` `["sku"]` or `["recipe", "items", <i>, "new_item", "sku"]`, one issue per taken SKU (AC55, AB26) |
| 409 | `STALE_VERSION` | edit only: the sent `version` is old (AC75) |
| 422 | `VALIDATION_ERROR` | schema: zero lines, a repeat new SKU or name, a tampered new line, `recipe` with the status NEW_LAUNCHING at path `recipe` (AC110, AC112, AC119, AB25) |

### Response line `id` (F2, live QA)

Every recipe line in the list, the detail, and the save response gains `id` (integer, the `production_recipe_lines.id`, optional in the schema). The web keys line rows by it (FT08): two lines of one component (BR35) need distinct keys. Additive (H06).

### Contract changes (F2)

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-12-07 | Response recipe lines gain an optional `id`; optional `recipe` on `POST /api/app/item/fg` and `PUT /api/app/item/fg/:id`; the item create and update request schemas gain it; the 409 `SKU_TAKEN` issue `path` can name a recipe line | no | [plan](../../../plans/2026-12-07-item-fg-builder-recipe.md) |

## Contract changes

| Date | Change | Breaking (H06) | Plan |
|---|---|---|---|
| 2026-11-30 | New endpoints above; new permission keys `production:recipe:read` and `production:recipe:write`; item permanent delete gains 409 `ITEM_HAS_RECIPE` and `ITEM_IN_RECIPE`; Clean Trash `skipped` counts recipe reasons too; the item edit, the bulk set, and the item import gain 409 `COMPONENT_USED_IN_RECIPE`; the FG Trash gains the query fields `delete_recipe` and `version` and the 403; the FG list and detail gain `recipe_line_count` | no (additive; new paths only, H06) | implemented |
