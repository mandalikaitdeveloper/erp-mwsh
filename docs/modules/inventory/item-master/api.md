# Inventory — Item master — API

The wire contract lives in `packages/shared/src/inventory/` after the contract lock. This file names
endpoints, permissions, and error cases. It does not copy Zod fields.

## Kept endpoints, changed behavior

Paths stay (user decisions Q5, Q6). FG endpoints read and write items with an active FG role; RM endpoints
read and write items with an active RM role. An old RM slug of a merged pair resolves through `item_legacy_refs` (IM18).

| Endpoint group | Change | Status |
|---|---|---|
| `/api/app/inventory/fg` list, detail, create, edit, status, bulk status, export, report, forecast eligibility, builder, import, sheet | Read `items` + `finish_good_details`. Response adds `roles` only (IM19). Status uses `ItemStatus` | implemented |
| `/api/app/inventory/rm` list, detail, create, edit, export, report, forecast eligibility, import, sheet | Read `items` + `raw_material_details`. Response adds `roles` and `status`. Supplier, price, and fragrance controls stay (IM19) | implemented |
| `PATCH /api/app/inventory/rm/status/:slug` (new route in the kept RM group) | Body `RequestRMStatusSchema` (`status`: an `ItemStatus`). Route key `inventory:rm:write`; the service also needs the write key of every other active role after the item lock (IM5), as the FG status endpoint. 200; 404 `ITEM_NOT_FOUND`; 403 `ITEM_ROLE_FORBIDDEN`; 409 `PRODEV_OPEN_MEMBER` (IM12) | implemented |
| `/inventory/fg/stock`, `/inventory/rm/stock` | Post and read `item_stocks` through the ledger. Both views map each condition to its own field: GOOD, HOLD, REJECT. The FG stock response gains `hold_qty` (additive); physical = GOOD + HOLD + REJECT; available = GOOD outside QC warehouses. Today FG maps every non-GOOD condition to REJECT (`inventory/fg/stock/stock.service.ts:44-50`) | implemented |
| `/inventory/issuance/fg/*`, `/inventory/issuance/rm/*` | Read and write `item_issuances`; item lock, role check, whole numbers (IM9); the `PENDING` block is removed | implemented |
| `GET /api/app/master/fg-category`, `GET /api/app/master/rm-category` | Both return the one `item_categories` list (global lookup, BSEC001 allowlist) | implemented |

## Permission matrix

The route checks the key of its menu. The service checks the other keys after the item lock (IM4).

| Operation | FG-only item | RM-only item | Dual-role item | General item |
|---|---|---|---|---|
| Read in a menu | menu read key | menu read key | menu read key | `item:read` (Barang Umum) |
| Edit shared fields (name, category, unit, `is_others`) | `fg:write` | `rm:write` | `fg:write` and `rm:write` | `item:write` |
| Edit `sku` | refused (IM1a) | `rm:write`, only while the item never had the FG role | refused (IM1a) | `item:write` |
| Edit role fields | `fg:write` | `rm:write` | the key of that role | — |
| Status, bulk status (IM5) | `fg:write` | `rm:write` | `fg:write` and `rm:write` | `item:write` |
| Add a role | — | `fg:write` (adds FG) | — | refused (IM2) |
| Add a role | `rm:write` (adds RM) | — | — | refused (IM2) |
| Remove a role | — | — | delete key of the removed role | — |
| Trash, restore, clean Trash, force delete (IM5) | `fg:delete` | `rm:delete` | `fg:delete` and `rm:delete` | `item:delete` |
| Import row that creates an item | menu write key | menu write key | — | — (no import) |
| Import row that updates an item | as "Edit" above | as "Edit" above | as "Edit" above | refused (AB18) |
| Import row that adds a role or revives a trashed item | row error unless the actor holds the keys of "Add a role" or "restore" | same | same | refused (AB18) |

FG restore moves from `inventory:fg:write` to `inventory:fg:delete` (`fg.route.ts:121`), so restore matches Trash. Keys are written without the `inventory:` prefix in this table.

## New endpoints

| Method + path | Permission (route) | Success | Purpose | Status |
|---|---|---|---|---|
| `POST /api/app/inventory/fg/:slug/rm-role` | `inventory:rm:write` | 201 | Add or re-activate the RM role | implemented |
| `DELETE /api/app/inventory/fg/:slug/rm-role` | `inventory:rm:delete` | 200 | Soft-remove the RM role | implemented |
| `POST /api/app/inventory/rm/:slug/fg-role` | `inventory:fg:write` | 201 | Add or re-activate the FG role | implemented |
| `DELETE /api/app/inventory/rm/:slug/fg-role` | `inventory:fg:delete` | 200 | Soft-remove the FG role | implemented |

Error cases (codes fixed in the plan, L062): item missing or in Trash (404); role active already (409); last role
(409); a removal guard of [flow.md#roles](flow.md#roles) (409); fractional quantity on FG add (409); missing key
of another role (403); strict body with fields the actor cannot write (422); Prodev guard (409); deadlock or
serialization failure (409, retry).

## Removed endpoints

| Method + path | Replaced by | Status |
|---|---|---|
| `POST /api/app/inventory/fg/:slug/paired-rm` | `POST /inventory/fg/:slug/rm-role` | removed |

## Response changes (breaking, frontend in the same branch, H06)

- FG status values `PENDING` and `FAVOURITE` are gone.
- Pair fields and `count_fg_stock_in_rm_planning` are gone.
- RM responses gain `status`; both gain `roles`.
- FG `code` and RM `barcode` become `sku` in requests, responses, query filters, sort keys, CSV, and print (IM1b). Import accepts the old headers as aliases.
- Quantity fields keep the DTO convention of each endpoint <!-- verify in the contract lock -->.

## Integration API (`/api/integration/v1`)

The wire shape does not change (Q4). The adapter maps:
- An item with an active FG role → the catalog FG shape; the wire `code` = `items.sku`. Status values are a subset of the old ones.
- An item whose FG role has `removed_at`, or a trashed item → a tombstone with `deleted_at` = the later of `items.deleted_at` and `finish_good_details.removed_at` (`src/lib/integration-catalog.ts:38`). Re-adding the role sends the FG again.
- A cleaned or archived FG item, and FG `KA-0.4MM` (written by the backfill) → a tombstone built from the stored catalog snapshot in `item_catalog_tombstones` (IM22), with the same fields, filters, and pagination as a live row. The reader applies the `codes` and `search` filters to the typed tombstone columns, merges live rows and tombstones in keyset order, and then applies the page limit.
- Stock documents resolve `fg_code` to the item whose `sku` equals it, through `item_sku_registry`. They accept every item of IM23: an active or removed FG role, or Trash. A SKU of a cleaned item answers 422, as today. SKUs are never reused (IM1), so the resolution is unique (AC14, AC16). Tombstones never expire, so a client that syncs from any old watermark receives them. A full resync still works as today.
- The incremental-sync timestamp = the latest of `items.updated_at`, `finish_good_details.updated_at`, and `removed_at`.
- Outlet stock (read) lists items with an active FG role.
- Purchase order list and detail (`/api/integration/v1/purchase-orders`, `purchase-order.service.ts:24,84`): the strict wire shape stays (`packages/shared/src/integration/purchase-order/purchase-order.schema.ts:31-47`). The fields read from `rm` today come from the item: `barcode` = `items.sku`, category = the item category name, for RM, FG-only, and general lines alike. Received quantity = QC receipt items for role lines and general receipt items for general lines. Baselines: the T0 fixtures plus new cases for an FG-only, a general, and a mixed PO.
- Stock documents (post) accept every item of IM23, a removed FG role included, and post to its `item_stocks`.

Check (AC8): a saved baseline per endpoint; the post-release response has the same shape; each value equals the baseline or the approved value map (`PENDING`, `FAVOURITE` → `ACTIVE`). The check runs at the release, when the adapter goes live.

## Postman

Add the four role endpoints under `inventory` → `item-master`; mark `paired-rm` removed.

## General items (IM24)

General receipt endpoints: see [flow.md#po-receipt-by-item-kind-im25](flow.md#po-receipt-by-item-kind-im25).

PO line item picker (IM15). The PO line editor needs one paged list of every item kind that a supplier sells; three separate lists cannot be merged and paged in the browser (FU06).

| Method + path | Permission | Success | Status |
|---|---|---|---|
| `GET /api/app/purchase/items/options` (query `supplier_slug`, `search`, `page`, `take` max 100) | any PO category read key (`purchase:po:{fragrance,import,local}:read`), as the PO screens | 200 (paged); 400 `VALIDATION_ERROR` for an invalid query | implemented |

Response: the paged envelope `{ items, total, page, take, query }`. `take` is 100 at most. `page` starts at 1.

Each row: `slug`, `sku`, `name`, `unit`, `item_kind` (`ROLE`, `GENERAL`), `roles`, and the `suppliers[]` price rows with the IM19 filters applied. Live items only; a `DISCONTINUE` item is listed but refused on save (IM15).

Supplier prices of FG-only and general items (IM26). The body reuses `RequestSupplierMaterialsSchema` (at most one preferred); reads apply the IM19 supplier and price filters; writes apply the fragrance guard after the item lock.

| Method + path | Permission | Success | Status |
|---|---|---|---|
| `GET /api/app/inventory/fg/:slug/suppliers` | `inventory:fg:read` | 200 | implemented |
| `PUT /api/app/inventory/fg/:slug/suppliers` | `inventory:fg:write` | 200 | implemented |
| `GET /api/app/purchase/general-items/:slug/suppliers` | `inventory:item:read` | 200 | implemented |
| `PUT /api/app/purchase/general-items/:slug/suppliers` | `inventory:item:write` | 200 | implemented |

RM items keep their supplier rows in the RM create and edit body, as today.

| Method + path | Permission | Success | Status |
|---|---|---|---|
| `GET /api/app/purchase/general-items` | `inventory:item:read` | 200 (paged) | implemented |
| `GET /api/app/purchase/general-items/:slug` | `inventory:item:read` | 200 | implemented |
| `POST /api/app/purchase/general-items` | `inventory:item:write` | 201 | implemented |
| `PATCH /api/app/purchase/general-items/:slug` | `inventory:item:write` | 200 | implemented |
| `PATCH /api/app/purchase/general-items/status/:slug` | `inventory:item:write` | 200 | implemented |
| `DELETE /api/app/purchase/general-items/:slug`, restore, clean Trash | `inventory:item:delete` | 200 | implemented |

Role endpoints answer 404 for a general item, and general endpoints answer 404 for a role item (IM27, AB17). Adding a role to a general item answers 409 (AC20). Each general endpoint tests 401 and 403. The PO line contract references an item id or slug of any kind (IM15). The PO detail returns `item_kind` (`ROLE` or `GENERAL`) and `fg_role`.
