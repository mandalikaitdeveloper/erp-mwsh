# Prodev on items (S9a) — API

Delta on [Prodev api](../api.md). After the contract lock, the source of truth is `@erp/shared`
(`packages/shared/src/prodev/`) and the route files. Permissions, limits, and error cases of the old file stay unless a
row below changes them. Base path `/api/app/prodev`.

## Contract rule

- An item is named by `item_id` (UUID) in each body, query, and path (precedent: rm-items api → Contract rule). It
  replaces `fg_slug`, `reference_fg_slug`, `rm_slug`, and the path params `:fg_slug`.
- A response names an item with `item_id`, `sku`, `name`, and, for a material, `item_type` (`FG` or `RM`) and `uom`.
  `fg_code`, `fg_name`, `rm_code`, `rm_name`, `barcode`, and every `*_slug` field leave (BR19, ID4).
- A new member is sent as `{ sku, reference_item_id }`; an adopted member as `{ item_id, reference_item_id }`. The body
  never carries a copied attribute (BR3, AB1); the schema is strict. The group part keeps `gender` (Step 1, BR3).
- A member BOM line is the item recipe line input of F1: `{ component_item_id, quantity, unit_id | null,
  use_size_calc }` (`packages/shared/src/production/recipe/recipe.schema.ts:29-34`), at most
  `PRODUCTION_RECIPE_MAX_LINES` (100) lines per member (BR7, ID7).
- Breaking for the web only (H06). No integration endpoint reads Prodev.
- Every `/projections/:id…` route and the Prodev sign-off routes treat a Projection without item members as unknown:
  404 (BR1, AC28).

## Endpoints (changed)

| Method | Path | Change | Permission | Errors added | Status |
|---|---|---|---|---|---|
| GET | `/projections`, `/projections/:id` | rows of item members only (BR1); members carry `item_id`, `sku`, `name`, reference `item_id`, `sku`, `name`, `fg_created`; the detail keeps `gender` | `prodev:read` | 404 old Projection | implemented |
| POST | `/projections` | members per Contract rule; creates FG items in one batch (BR3), item params, item recipe lines (BR7), sales copy from item issuance (BR6) | `prodev:manage` | 400 SKU taken or repeated (row path, BR4); 400 recipe over 100 lines | implemented |
| PUT | `/projections/:id` | same; a removed created member moves its item to Trash (BR17) | `prodev:manage` | same; 404 old Projection | implemented |
| DELETE | `/projections/:id` | each created item moves to Trash (BR17) | `prodev:manage` | 404 old Projection | implemented |
| GET | `/fg-options` | rows of reference FG items with suggested `sku` (BR4) and `reference_size` (Step 2 preview) | `prodev:manage` | – | implemented |
| GET | `/adoptable-groups` | groups of `NEW_LAUNCHING` FG items (BR5); a group that any Projection uses, old or new, is not adoptable (`prodev_projections.forecast_group_id` is unique) | `prodev:manage` | – | implemented |
| GET | `/reference-groups`, `/reference-groups/:id/members` | ACTIVE FG items (BR2); sales from item issuance; members keep `gender` (Step 1 default) and add `size` | `prodev:manage` | – | implemented |
| GET | `/reference-items/:item_id/recipe` | renamed from `/reference-fg/:fg_slug/bom`; recipe lines with units and `use_size_calc`; 400 over 100 lines | `prodev:manage` | 404 not an ACTIVE FG item | implemented |
| GET | `/component-options` | renamed from `/rm-options`; items that the item recipe accepts as a component (the `production/recipe` component lookup rule), with `uom` and unit options | `prodev:manage` | – | implemented |
| GET | `/projections/:id/sales`, `/bom`, `/forecast` | item identity | `prodev:read` | 404 old Projection | implemented |
| PATCH | `/projections/:id/forecast` | body `item_id` replaces `fg_slug` | `prodev:manage` | 404 old Projection | implemented |
| POST | `/projections/:id/run`, `/finish` | item members; finish sets member items ACTIVE (BR15) | `prodev:manage`, `prodev:finish` | 404 old Projection | implemented |
| GET | `/projections/:id/recommendation` | rows per component item (BR10, ID5); `search` = SKU or name | `prodev:read` | 404 old Projection | implemented |
| PUT | `/projections/:id/recommendation/corrections` | rows by `item_id` | `prodev:manage` | 404 unknown item or old Projection | implemented |
| POST, DELETE | `/projections/:id/work-orders` | rows by `item_id`; item Work Orders (BR11) | `prodev:manage` | 404 old Projection | implemented |
| GET, POST | `/projections/:id/sign-off…` | content over item Work Orders and corrections (BR18) | unchanged | 404 old Projection | implemented |

## Changes in other modules

| Endpoint or reader | Change | Breaking (H06) | Status |
|---|---|---|---|
| Item FG edit, bulk status, `PATCH /api/app/item/fg/others`, Trash (`trashItem`, `trashItemWithRecipe`), FG Builder recipe step | 409 `CONFLICT` "Item dikelola Prodev" for a member of an `OPEN` Projection when the write changes status, Others, Trash, Forecast Group, role, or recipe (BR14) | no (new error case) | implemented |
| FG item import (preview and execute) | a row that changes such a field of an `OPEN` member gets the result `error` with the reason (BR14) | no | implemented |
| Item FG detail | additive `prodev_projection: { id, name } \| null` for the note "Dikelola Prodev" | no (additive) | implemented |
| Item permanent delete (`item/item-trash.service.ts` `HAS_FORECAST_SQL`) | counts Prodev member rows (`item_id` and `reference_item_id`) and corrections as history: 409 `ITEM_HAS_FORECAST` | no | implemented |
| Production recipe save, delete, import (`/api/app/production/recipe/...`) | 409 for an `OPEN` member, checked before `requireFgRecipeTarget` (else 404); the import marks that row as an error (BR14) | no | implemented |
| Forecast Settings groups | the OPEN-group guard reads item members (BR14); the group delete stays refused while any `prodev_projections` row uses the group | no | implemented |
| Forecast RM list, detail, reports | `prodev_reservation` and the finished supply on item rows (BR13), quantities in the item unit | no (values) | implemented |
| `POST /api/app/forecast/rm/workorder/:item_id/approve` | stays GENERAL only (`approveItemWorkOrder`, `forecast/rm/rm-forecast.service.ts:441-454`) | no | implemented |
| Purchase candidates (list, approvers, bulk approve, add-to-draft), `po/prodev-sources` | Prodev item Work Orders are candidates; `work_order_source` per row; no correction on a Prodev row; the label holds member SKUs in `fg_names` (BR12, BR19) | no (values) | implemented |

## Records

The path and field renames above update the Postman collection (`module-documentation` → ERP records) in the records task of the plan.
