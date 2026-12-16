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
  never carries a copied attribute (BR3, AB1); the schema is strict.
- A member BOM line is `{ item_id, quantity, unit_id | null }`, the item recipe line shape of F1
  (`packages/shared/src/production/recipe/`). `use_size_calc` leaves (ID3).
- Breaking for the web only (H06). No integration endpoint reads Prodev.

## Endpoints (changed)

| Method | Path | Change | Permission | Errors added | Status |
|---|---|---|---|---|---|
| GET | `/projections`, `/projections/:id` | rows of item members only (BR1); members carry `item_id`, `sku`, `name`, reference `item_id`, `sku`, `name`, `fg_created` | `prodev:read` | – | planned |
| POST | `/projections` | members per Contract rule; creates FG items (BR3), item params, item recipe lines (BR7), sales copy from item issuance (BR6) | `prodev:manage` | 400 SKU taken or repeated (row path, BR4) | planned |
| PUT | `/projections/:id` | same; a removed created member moves its item to Trash (BR17) | `prodev:manage` | same | planned |
| DELETE | `/projections/:id` | each created item moves to Trash (BR17) | `prodev:manage` | – | planned |
| GET | `/fg-options` | rows of reference FG items with suggested `sku` (BR4) | `prodev:manage` | – | planned |
| GET | `/adoptable-groups` | groups of `NEW_LAUNCHING` FG items (BR5) | `prodev:manage` | – | planned |
| GET | `/reference-groups`, `/reference-groups/:id/members` | ACTIVE FG items (BR2); sales from item issuance | `prodev:manage` | – | planned |
| GET | `/reference-items/:item_id/recipe` | renamed from `/reference-fg/:fg_slug/bom`; recipe lines with units; 400 over 200 lines (unchanged) | `prodev:manage` | 404 not an ACTIVE FG item | planned |
| GET | `/component-options` | renamed from `/rm-options`; items that the item recipe accepts as a component (the `production/recipe` component lookup rule), with `uom` and unit options | `prodev:manage` | – | planned |
| GET | `/projections/:id/sales`, `/bom`, `/forecast` | item identity | `prodev:read` | – | planned |
| PATCH | `/projections/:id/forecast` | body `item_id` replaces `fg_slug` | `prodev:manage` | – | planned |
| GET | `/projections/:id/recommendation` | rows per component item (BR10, ID5); `search` = SKU or name | `prodev:read` | – | planned |
| PUT | `/projections/:id/recommendation/corrections` | rows by `item_id` | `prodev:manage` | 404 unknown item | planned |
| POST, DELETE | `/projections/:id/work-orders` | rows by `item_id`; item Work Orders (BR11) | `prodev:manage` | – | planned |
| POST | `/projections/:id/finish` | sets member items ACTIVE (BR15) | `prodev:finish` | – | planned |

## Changes in other modules

| Endpoint or reader | Change | Breaking (H06) | Status |
|---|---|---|---|
| Item FG edit, bulk status, Trash, FG Builder recipe step (`/api/app/item/fg/...`) | 409 `CONFLICT` "Item dikelola Prodev" for a member of an `OPEN` Projection when the write changes status, Others, Trash, Forecast Group, role, or recipe (BR14) | no (new error case) | planned |
| Item FG detail | additive `prodev_projection: { id, name } \| null` for the note "Dikelola Prodev" | no (additive) | planned |
| Production recipe save, delete, import (`/api/app/production/recipe/...`) | 409 for an `OPEN` member; the import marks that row as an error (BR14) | no | planned |
| Forecast Settings groups | the OPEN-group guard reads item members (BR14) | no | planned |
| Forecast RM list, detail, reports | `prodev_reservation` and the finished supply on item rows (BR13) | no (values) | planned |
| Purchase candidates, buckets, `po/prodev-sources` | Prodev item Work Orders are candidates; the label reads member item names (BR12, BR19) | no (values) | planned |
