# 0028 Outlets as item stock locations

Status: Accepted (user start bundle, 2026-12-06; implemented on `feature/item-stock-outlet`). As built: the old `source_warehouse` and `destination_warehouse` response fields stay non-null and carry the outlet ref for an outlet end (`api.md` → S7f); the outlet side has no "Tugas Saya" step (`flow.md` → S7f); the outlet adjust has no notes (ARC fix 1).
Module docs: [item-stock](../modules/warehouse/item-stock/README.md) (BR76–BR87), [data](../modules/warehouse/item-stock/data.md), [api](../modules/warehouse/item-stock/api.md), [flow](../modules/warehouse/item-stock/flow.md), [ui](../modules/warehouse/item-stock/ui.md). Builds on ADR 0023 (live balance), ADR 0025 (transfer reservations), ADR 0027 (RETURN).

## Context

S7f makes every live outlet an FG item stock location with GOOD and RETURN (README BR76). Goods reach an outlet and leave it only by the S7c1 item transfer (BR77, BR78). Today every item stock table and `stock_transfers` reference `warehouses` with NOT NULL columns (`schema.prisma:4131`, `:4159`, `:4224`, `:1609-1610`). About 25 modules read `warehouses` for options, scopes (`warehouse:read:<slug>`), and stock roles.

## Decision

1. **A second location column, not a Warehouse row per outlet.** `item_stock_balances`, `item_stock_movements`, and `item_stock_condition_documents` get a nullable `outlet_id` (FK `outlets`, Restrict). `warehouse_id` becomes nullable. A CHECK keeps exactly one of the two (`num_nonnulls(warehouse_id, outlet_id) = 1`).
2. **Outlet rows are FG, GOOD or RETURN.** A CHECK on balances and movements refuses an outlet row with another item type or condition. A reservation at an outlet is allowed on RETURN only.
3. **Uniqueness per location kind.** The existing unique keys on `warehouse_id` stay. New unique keys on `outlet_id` mirror them. Postgres treats NULLs as distinct, so each key covers only its own location kind.
4. **Transfers get outlet ends.** `stock_transfers` gets nullable `source_outlet_id` and `destination_outlet_id`; the two Warehouse columns become nullable. CHECKs: exactly one source and one destination; at most one outlet end; an outlet end only on an ITEM transfer. "Dalam Perjalanan" stays the system Warehouse for every in-transit step.
5. **Direction by the outlet end.** An outlet destination is a "Kiriman" (GOOD lines only, route `outlet_warehouses(outlet = destination, warehouse = source)`). An outlet source is a "Retur" (RETURN lines only, route `outlet_warehouses(outlet = source, warehouse = destination)`). The service checks the line conditions; a CHECK cannot read the header.
6. **One transfer resource, side check by key.** The transfer endpoints accept the Warehouse transfer keys or `outlet:item-stock:transfer`. The service allows an outlet-key actor only the outlet side: a Retur draft, edit, cancel, send, and the receipt of a Kiriman. The Warehouse side keeps the Warehouse scope (ADR 0008).
7. **Ledger key.** The item ledger key holds `warehouse_id` or `outlet_id`. The caller locks Warehouses, then outlets (`FOR SHARE`, id order), then items. Outlets have no freeze and no role.
8. **Keys.** `outlet:item-stock:read`, `:write`, `:return`, `:transfer`. Roles with `outlet:stock:read` get `outlet:item-stock:read` by a grant migration; no write key is granted.
9. **S7e receipts retire.** POST `/fg/outlet-return` answers 409 `STOCK_OUTLET_RETURN_RETIRED`. Reads and reversals stay (BR83).

## Consequences

- Readers that join `warehouses` on `warehouse_id` skip outlet rows with no change. Code that types `warehouse_id` as a string must handle null; the typecheck lists each site.
- Transfer code in purchase, QC, and the old transfer paths reads nullable Warehouse columns. Their transfers always have both Warehouses, so a narrow helper asserts that.
- Outlet item stock never meets the old outlet rows of `fg_stocks` (BR21). POS and e-commerce writers join in S11.

## Alternatives

| Option | Why not |
|---|---|
| A `warehouses` row with a new role per outlet | No item column changes, but every Warehouse reader (options, scopes, PO and QC selects, integration API, opname) must filter the new role. A missed filter leaks outlets silently; the typecheck finds none |
| A generic `stock_locations` table | Rewrites every item FK and every reader for two location kinds. Too large for one slice |
| Separate outlet balance, movement, and transfer tables | Duplicates the ledger, the Kartu Stok, and the S7c1 transfer flow |

## Sources

- README → Codebase findings → S7f (Dynamics 365 store transfers, Oracle Retail store returns).
