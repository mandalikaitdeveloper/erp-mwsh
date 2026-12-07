# Master unit conversion — API

Base path: `/api/app/master/unit-conversion`. Contract: `packages/shared/src/master/unit-conversion/`
(Zod schemas and DTOs; the backend re-exports them). Every route sits behind `authenticate` and
`requireActive` (`app.routes.ts:19`). Responses use the `sendSuccess` envelope. Every write logs
its activity (`logActivity`), with the old and the new values on an edit (BR9).

## Endpoints

| Method and path | Purpose | Permission | Consumer (`ui.md`) | Rules |
|---|---|---|---|---|
| `GET /` | List conversions | none: global lookup read (user Q14); the route file joins `GLOBAL_LOOKUP_READ_ROUTES` in `scripts/check-security-quality.ts` | tab Konversi; item "Konversi" select | BR17 |
| `GET /:id` | One conversion with its levels and its unit values | `requireAnyPerm(master:unit:read, item:fg:write, item:rm:write)` (A6, user 2026-12-01) | Konversi side panel; item unit lines | BR5, BR16 |
| `GET /:id/convert` | "Cek hitung" | `master:unit:read` | Konversi side panel | BR5, BR6, BR15 |
| `POST /` | Create | `master:unit:create` | Konversi side panel "Tambah" | BR1–BR4, BR18 |
| `PUT /:id` | Replace name, base unit, and levels | `master:unit:update` | Konversi side panel "Simpan" | BR1–BR4, BR9–BR11, BR18; D12 |
| `DELETE /:id` | Delete | `master:unit:delete` | tab Konversi "Hapus" | BR12 |

Changed endpoints in other modules (implemented: the contract lock 971a65c6e added the optional fields to `packages/shared/src/item/item.schema.ts`; T10 fills them):

| Method and path | Change | Rules |
|---|---|---|
| `POST /api/app/item/fg`, `POST /api/app/item/rm` | Body gains optional `unit_conversion_id` (integer or null; default null) | BR7, BR8 |
| `PUT /api/app/item/fg/:id`, `PUT /api/app/item/rm/:id` | Body gains optional `unit_conversion_id`: omitted keeps the stored value, null clears it, an id sets it | BR7, BR14 |
| Item reads (`GET /api/app/item/{fg,rm}`, `GET /:id`) | Response gains optional `unit_conversion` (`id`, `name`) or null | BR16 |
| Item import (`/api/app/item/{fg,rm}/import`) | A row that changes the unit of an item with a conversion of another base unit is a row error | BR14 |
| `DELETE /api/app/master/unit/:id`, bulk delete | 409 also when an item or a conversion uses the unit; never 500 | BR13 |

## Shapes (names only; Zod is the source)

### `GET /`

Query: `search` (trimmed, at most 100), `base_unit_id` (optional), `page`, `take` (at most 100),
with the list window (`withListWindow`, ADR 0013). Sort: `name`, then `id`.

Item: `id`, `name`, `base_unit` (`id`, `name`), `unit_count`, `item_count`, `updated_at`.
Paged envelope (`zPaginated`). The web list reads it as infinite scroll (`nextListPage`).

The counts go beyond "name and base unit" (user Q14). They hold no personal or business data.
The user confirmed this with A6 in the start bundle (2026-12-01).

### `GET /:id`

`id`, `name`, `base_unit` (`id`, `name`), `levels[]` (`parent_unit` (`id`, `name`),
`parent_quantity`, `child_unit` (`id`, `name`), `child_quantity`) in row order, `units[]` (`unit`
(`id`, `name`), `value_in_base`: decimal string with at most 6 decimals), `item_count`,
`version`, `updated_by`, `updated_at`. `units[]` lists every unit except the base unit, in tree
order (depth first, row order).

### `GET /:id/convert`

Query: `quantity` (above 0, at most 1,000,000,000, at most 6 decimals), `from_unit_id`,
`to_unit_id`. Response: `quantity`, `from_unit`, `to_unit`, `value` (decimal string, 6 decimals
at most). A unit outside the conversion → 422 `VALIDATION_ERROR` on that field, "Satuan tidak
ada di konversi ini" (BR6).

### `POST /` and `PUT /:id`

Body (strict): `name`, `base_unit_id`, `levels[]` (0–19 rows: `parent_unit_id`,
`parent_quantity`, `child_unit_id`, `child_quantity`); `PUT` adds `version`. A body field that
the server computes (`value_in_base`, `units`) → 422 (AB7).

| Case | Status |
|---|---|
| Schema error, bounds, repeated child, child = parent, child = base | 422, `details` per field (`levels.<i>.<field>`) |
| Parent not in the conversion (orphan row, BR10) | 422 on `levels.<i>.parent_unit_id` |
| Unknown unit id | 422 on the field |
| Same name (case-insensitive) | 409 on `name` |
| `PUT`: stale `version` | 409 `STALE_VERSION` |
| `PUT`: base unit change while an item uses the conversion | 409 on `base_unit_id` (BR11) |
| Not found | 404 |

### `DELETE /:id`

204 or the envelope with `deleted: 1`, as the unit delete. 409 "Konversi masih digunakan oleh
<n> item" while an item uses it (BR12).

## Contract compatibility (H06)

Additive. New module contract; the item request gains an optional field, the item response an
optional field. No field is removed or renamed. The unit delete keeps its shape; only the 409
covers more cases.

## F1 delta (2026-12-07)

| Method | Path | Change | Status |
|---|---|---|---|
| PUT | `/api/app/master/unit-conversion/:id` | 409 `UNIT_IN_RECIPE_LINE` when the new levels drop a unit that a recipe line uses (BR19; recipe BR46). Shape: [recipe api.md → F1 delta](../../production/recipe/api.md) | implemented (F1, [plan](../../../plans/2026-12-07-item-recipe-line-unit.md)) |
