import { Prisma } from "@prisma/client";
import { likeContains } from "../../../../../lib/sql-like.js";
import type { ItemStockReadClient } from "../stock/stock-read.shared.js";

// Read SQL of the outlet item stock (docs/modules/warehouse/item-stock/api.md → S7f delta; README BR76, BR84). The statements read the item
// stock tables, the outlet table, and the item table only (BR21, BR87): the old outlet stock tables never join in. The caller passes the
// client, so only the service imports config/prisma (arch D1). The statement count is fixed per request (D09).

export type OutletStockFilter = { search: string | undefined; outletSlug: string | undefined };

// Live FG items at live outlets. An outlet filter and a search of SKU or name narrow the balance rows.
const viewWhere = (filter: OutletStockFilter): Prisma.Sql => {
    const outlet = filter.outletSlug ? Prisma.sql`AND o.slug = ${filter.outletSlug}` : Prisma.empty;
    const text = filter.search
        ? Prisma.sql`AND (i.sku ILIKE ${likeContains(filter.search)} OR i.name ILIKE ${likeContains(filter.search)})`
        : Prisma.empty;
    return Prisma.sql`o.deleted_at IS NULL AND i.deleted_at IS NULL AND i.type = 'FG'::"ItemType" ${outlet} ${text}`;
};

// One row per outlet and item with an on hand balance above 0 over GOOD and RETURN (BR76). Text keeps the Decimal exact (D07).
// `return_reserved_txt` is the Dipesan of RETURN: a RETURN reservation is the only reservation that an outlet holds (BR78).
const viewRows = (filter: OutletStockFilter): Prisma.Sql => Prisma.sql`
    SELECT o.id AS outlet_id, o.slug AS outlet_slug, o.code AS outlet_code, o.name AS outlet_name,
           i.id AS item_id, i.sku, i.name AS item_name,
           COALESCE(SUM(b.qty) FILTER (WHERE b.stock_condition = 'GOOD'), 0)::text AS good_txt,
           COALESCE(SUM(b.qty) FILTER (WHERE b.stock_condition = 'RETURN'), 0)::text AS return_txt,
           COALESCE(SUM(b.reserved_qty) FILTER (WHERE b.stock_condition = 'RETURN'), 0)::text AS return_reserved_txt
    FROM item_stock_balances b
    JOIN outlets o ON o.id = b.outlet_id
    JOIN items i ON i.id = b.item_id
    WHERE ${viewWhere(filter)}
    GROUP BY o.id, o.slug, o.code, o.name, i.id, i.sku, i.name
    HAVING SUM(b.qty) > 0`;

export type OutletStockRow = {
    outlet_id: string;
    outlet_slug: string;
    outlet_code: string;
    outlet_name: string;
    item_id: string;
    sku: string;
    item_name: string;
    good_txt: string;
    return_txt: string;
    return_reserved_txt: string;
};

// The rows in the screen order: outlet name, then item name, then SKU. The id ends the order, so a page cut never repeats a row.
export async function readOutletStockRows(
    client: ItemStockReadClient,
    filter: OutletStockFilter,
    window: { skip: number; take: number },
): Promise<OutletStockRow[]> {
    return client.$queryRaw<OutletStockRow[]>`
        SELECT v.* FROM (${viewRows(filter)}) v
        ORDER BY lower(v.outlet_name) ASC, v.outlet_slug ASC, lower(v.item_name) ASC, v.sku ASC, v.item_id ASC
        LIMIT ${window.take} OFFSET ${window.skip}`;
}

export async function countOutletStockRows(client: ItemStockReadClient, filter: OutletStockFilter): Promise<number> {
    const rows = await client.$queryRaw<Array<{ total: number }>>`SELECT COUNT(*)::int AS total FROM (${viewRows(filter)}) v`;
    return rows[0]?.total ?? 0;
}

export type OutletCardPlaceRow = { outlet_id: string; slug: string; name: string; qty_txt: string };

/** The live outlets that hold a balance row of the item, in name order, with the item quantity over GOOD and RETURN. */
export async function readItemStockCardOutlets(client: ItemStockReadClient, itemId: string): Promise<OutletCardPlaceRow[]> {
    return client.$queryRaw<OutletCardPlaceRow[]>`
        SELECT o.id AS outlet_id, o.slug, o.name, COALESCE(SUM(b.qty), 0)::text AS qty_txt
        FROM item_stock_balances b
        JOIN outlets o ON o.id = b.outlet_id
        WHERE b.item_id = ${itemId} AND o.deleted_at IS NULL
        GROUP BY o.id, o.slug, o.name
        ORDER BY o.name ASC, o.slug ASC`;
}
