# Item purchase data — API

Delta on the item API of slice 1 ([../api.md](../api.md)). `{type}` is `fg` or `rm`. Every change is additive: a slice 1 client keeps working (H06). Status of every row: implemented ([plan](../../../plans/2026-11-29-item-purchase-data.md)).

H06 check: the new response fields go into `ResponseItemSchema`, a plain `z.object` without `.strict()` (`packages/shared/src/item/item.schema.ts:72`), so a parser of the old shape strips them. H06 forbids a new key only in a `.strict()` response schema. The request bodies stay `.strict()` and get only optional fields. The web track updates `apps/web` in the same branch (DESIGN r1 B1).

## Endpoints

| Method | Path | Change | Permission | Success | Errors | Status |
|---|---|---|---|---|---|---|
| GET | `/api/app/item/{type}` | Rows add `plan_purchase` and the readable `suppliers[]`. New query params `supplier_slug` (both types) and `plan_purchase` (FG only). `search` also matches the name of a readable supplier (BR12) | `item:{type}:read` | 200 | 401, 403, 422 | implemented |
| GET | `/api/app/item/{type}/:id` | Adds `plan_purchase`, the readable `suppliers[]`, and `can_edit_suppliers` | `item:{type}:read` | 200 | 401, 403, 404, 422 | implemented |
| POST | `/api/app/item/{type}` | Body adds `suppliers` (optional, default none) and, for FG, `plan_purchase` (optional, default false) | `item:{type}:write` | 201 | 400, 401, 403, 404, 409, 422 | implemented |
| PUT | `/api/app/item/{type}/:id` | Body adds `suppliers` and, for FG, `plan_purchase`. Both are optional: an omitted field keeps its stored value; `suppliers: []` removes every row | `item:{type}:write` | 200 | 400, 401, 403, 404, 409, 422 | implemented |
| PATCH | `/api/app/item/fg/plan-purchase` | New. Bulk "Rencanakan Pembelian" on or off for 1–500 FG items (BR10). Body `{ ids, plan_purchase }`; response `{ count }`, as bulk Others | `item:fg:write` | 200 | 401, 403, 409, 413, 422 | implemented |

No RM route for the setting: `PATCH /api/app/item/rm/plan-purchase` does not exist (404), and the RM bodies refuse `plan_purchase` with `.strict()` (BR1, AB6).

The supplier picker reads the existing supplier lists: `GET /api/app/suppliers` (`supplier:read`) and the fragrance supplier list (`supplier:fragrance:read`), through `useReadableSupplierOptions` (`apps/web/src/features/suppliers/use.supplier-options.ts:18`). No new lookup endpoint.

## Request fields

| Field | Rule | Source |
|---|---|---|
| `plan_purchase` (FG) | boolean. Create: default false. Edit: omitted keeps the stored value | BR1 |
| `suppliers` | array of 0–5 supplier rows; at most one with `is_preferred` true; no supplier twice (same `supplier_slug`, or the same inline `supplier.name`) | BR3, BR4, A2 |
| `suppliers[].supplier_slug` or `suppliers[].supplier` | one of the two. `supplier`: `name`, `country`, `source`, `currency`, as the RM inline supplier (`SupplierRefSchema`, `packages/shared/src/inventory/rm/rm.schema.ts:16-24`) | BR7 |
| `suppliers[].unit_price` | `UnitPriceSchema` (`packages/shared/src/lib/unit-price.ts:8`) | BR5 |
| `suppliers[].currency` | required `SupplierCurrency` | BR5 |
| `suppliers[].min_buy` | number ≥ 0, at most 2 decimals, nullable, optional | BR5 |
| `suppliers[].lead_time` | whole number ≥ 1, nullable, optional | BR5 |
| `suppliers[].is_preferred` | boolean, default false | BR4 |

Cross-field rules of the FG bodies (contract refinements, 422): `suppliers` with one or more rows needs `plan_purchase` true. On edit this applies when the body sends both fields; the service checks the stored value when the body omits `plan_purchase` (see Errors).

Reuse (AGENTS.md → Coding guidelines 3): the supplier row object of the RM contract moves to `packages/shared/src/suppliers/` as the second use, and `inventory/rm/rm.schema.ts` re-exports it unchanged. The item schema adds its own limit message ("Maksimal 5 supplier per item") and the duplicate refusal (A2). `item/` never imports `inventory/rm/`: that module goes away at the end (T7).

## Response fields

| Field | Shape | Source |
|---|---|---|
| `plan_purchase` | boolean; always false on RM items | `items.plan_purchase` |
| `suppliers[]` | readable rows only (BR8), preferred first, then by supplier name: `supplier_slug`, `supplier_name`, `supplier_country`, `supplier_source`, `supplier_currency`, `currency`, `unit_price`, `min_buy`, `lead_time`, `is_preferred` | `item_suppliers` + `suppliers` `main` had no order; the order is intended (release Q52). |
| `can_edit_suppliers` (detail only) | false when the item has a fragrance row and the actor lacks `supplier:fragrance:read`; true otherwise | BR8 (as RM `can_edit`, `rm.service.ts:61`) |

The list column "Supplier" derives the "Utama" name and the count from `suppliers[]` on the client. A row has at most 5 suppliers, so the list stays one query with an include (no N+1).

## List query (delta)

| Param | Values | Default |
|---|---|---|
| `supplier_slug` | one supplier slug; matches only when the actor can read that supplier (BR8, BR12); an unreadable or unknown slug gives an empty list | – |
| `plan_purchase` | FG only: true or false (`zQueryBool`); an RM request with it answers 422 (`.strict()`) | – |
| `search` | adds the name of a readable supplier to the matched fields (BR12) | – |

## Errors

| Case | Status and code | Rule |
|---|---|---|
| Contract: 6 rows, 2 preferred, a supplier twice, rows with `plan_purchase` false in the same body, a bad price, currency, MOQ, or lead time; `plan_purchase` on an RM body | 422 `VALIDATION_ERROR` with field details | BR1, BR4–BR6, AC2, AC4, AC6–AC9 |
| Edit turns `plan_purchase` off and omits `suppliers` while the item has rows; or edit sends rows and omits `plan_purchase` while it is stored false (the conflict is with stored state) | 409 `ITEM_HAS_SUPPLIERS` | BR6, AC10 |
| Unknown `supplier_slug` | 404 `NOT_FOUND` "Supplier tidak ditemukan" (RM behavior, `rm-write.shared.ts:41`) | BR7 |
| Supplier in Trash | 400 `BAD_REQUEST` "Supplier sudah dihapus, restore dulu via halaman Supplier" (`rm-write.shared.ts:42-45`) | BR7, AC13 |
| Fragrance supplier without `supplier:fragrance:read`: the body adds one, or the item has one and the body sends `suppliers` | 403 `FORBIDDEN` "Tidak memiliki akses untuk mengubah supplier item ini." | BR8, AB1, AC15, AC16 |
| Same actor, the item has a fragrance row, the body omits `suppliers` | 200: the item fields change, the rows stay | BR8 (DESIGN r1 A1) |
| Stale `version` | 409 `STALE_VERSION` | BR13, AC24 |
| Bulk: an id missing, of the other type, or in Trash | 409 `CONFLICT` with `{ skus, missing_ids }`, as bulk Others | BR10, AB4 |
| Bulk off: a selected item has supplier rows | 409 `ITEM_HAS_SUPPLIERS` with `{ skus }` | BR10, AC19 |
| Bulk: more than 500 ids | 422 `VALIDATION_ERROR` | AC20 |

## Activity log

Each create, edit, and bulk change writes `logActivity` in the controller (A04). An edit logs the item fields that changed, then only the supplier rows that changed: `+slug` added, `-slug` removed, `~slug field before→after` for each changed field (BR15, AC27). The platform logger caps the text at 255 characters (`apps/api/src/lib/activity-logger.ts:38`); when the changes do not fit, the text keeps what fits and ends with the count of the other supplier changes (whole-branch CODE review W-B1a-1). Bulk "Rencanakan Pembelian" logs the SKUs and the new value, as bulk Others.

## CSV, print, and Integration API

Unchanged in S2 (BR16). The report column keys `ITEM_FG_REPORT_COLUMN_KEYS` and `ITEM_RM_REPORT_COLUMN_KEYS` and the CSV columns stay as in [../api.md](../api.md#csv-columns). S2B adds the purchase columns.
