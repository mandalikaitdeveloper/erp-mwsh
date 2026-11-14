# Inventory — Item master — API

The wire contract lives in `packages/shared/src/inventory/` after the contract lock. This file names
endpoints, permissions, and error cases. It does not copy Zod fields.

## Kept endpoints, changed behavior

Paths and permission keys stay (user decisions Q5, Q6). Each FG endpoint reads and writes items with
the FG role; each RM endpoint reads and writes items with the RM role.

| Endpoint group | Permission | Change | Status |
|---|---|---|---|
| `GET/POST /api/app/inventory/fg`, `GET/PATCH/DELETE /:slug`, `/status/:slug`, `/bulk/status`, `/restore/:slug`, `/clean`, `/export*`, `/report/*`, `/forecast-eligibility` | existing `inventory:fg:*` | Read `items` joined to `finish_good_details`. Response adds `roles` (FG, RM) and `rm` fields when the item has the RM role. Status uses `ItemStatus` | planned |
| `GET/POST /api/app/inventory/rm`, `GET/PUT/DELETE /:slug`, `/restore/:slug`, `/force/:slug`, `/clean`, `/export*`, `/report/*`, `/forecast-eligibility` | existing `inventory:rm:*` | Read `items` joined to `raw_material_details`. Response adds `roles`, `status`, and `fg` fields when the item has the FG role | planned |
| `POST /inventory/fg` and `POST /inventory/rm` with the second role ticked | menu write key + write key of the second role (IM6) | Create both role rows in one transaction | planned |
| `/inventory/fg/builder`, `/import`, `/sheet`, `/stock`; `/inventory/rm/import`, `/sheet`, `/stock` | existing keys | Write `items` + role rows; stock goes to `item_stocks` through the ledger (P2) | planned |
| `/inventory/issuance/fg/*`, `/inventory/issuance/rm/*` | existing keys | Read and write `item_issuances`; the `PENDING` block is removed | planned |
| `GET /api/app/master/fg-category`, `GET /api/app/master/rm-category` | none (global lookup, BSEC001 allowlist) | Both return the one `item_categories` list | planned |

Trash, restore, and clean Trash act on the item, so they remove the good from both menus. A user needs the
delete key of every role the item has (IM5 rule applied to Trash). <!-- confirm in DESIGN review -->

## New endpoints

| Method + path | Permission | Success | Purpose | Status |
|---|---|---|---|---|
| `POST /api/app/inventory/fg/:slug/rm-role` | `inventory:rm:write` | 201 | Add the RM role to an item that has the FG role | planned |
| `DELETE /api/app/inventory/fg/:slug/rm-role` | `inventory:rm:delete` | 200 | Remove the RM role | planned |
| `POST /api/app/inventory/rm/:slug/fg-role` | `inventory:fg:write` | 201 | Add the FG role to an item that has the RM role | planned |
| `DELETE /api/app/inventory/rm/:slug/fg-role` | `inventory:fg:delete` | 200 | Remove the FG role | planned |

Error cases (codes fixed in the plan, L062): item missing or in Trash (404); role exists (409); last role (409);
role still referenced (409, IM7); missing permission of the second role (403); strict body with fields of a
role the actor cannot write (422, AB1); a deadlock or serialization failure (409, retry).

## Removed endpoints

| Method + path | Replaced by | Status |
|---|---|---|
| `POST /api/app/inventory/fg/:slug/paired-rm` | `POST /inventory/fg/:slug/rm-role` | planned removal (P5) |

## Response changes (breaking, frontend in the same branch, H06)

- FG status values: `PENDING` and `FAVOURITE` are gone (IM3).
- Pair fields (`paired_rm`, `paired_fg`) and `count_fg_stock_in_rm_planning` are gone.
- RM responses gain `status`.
- Stock quantities are decimal strings or numbers per the current DTO convention of each endpoint <!-- verify in the contract lock -->.

## Integration API (`/api/integration/v1`)

No change on the wire (Q4). The adapter maps:
- `items` + `finish_good_details` → the catalog FG shape. Status values are a subset of the old ones.
- The incremental-sync timestamp = the later of `items.updated_at` and `finish_good_details.updated_at`.
- Outlet stock and stock documents read and post `item_stocks` for items with the FG role.

A saved response fixture per endpoint proves the shape (impact checklist IM-INT-C01, AC8).

## Postman

Add the four role endpoints under `inventory` → `item-master`; mark `paired-rm` removed at P5
(`module-documentation` → ERP records).
