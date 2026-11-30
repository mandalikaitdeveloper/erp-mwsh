import { Prisma, type ItemType, type StockCondition } from "@prisma/client";
import { likePattern } from "../../stock/stock.utils.js";
import type { QueryItemStockDTO, QueryItemStockSummaryDTO } from "./stock.schema.js";

// Read SQL of Daftar and Ringkasan (docs/modules/warehouse/item-stock/flow.md → Reads). The statements read the item
// stock tables and the Warehouse table only (BR21). They show live items (BR40) and live Warehouses only. The caller
// passes the client, so only the service imports config/prisma (arch D1). Each statement count is fixed per request
// (D09): the service never runs one statement per row.

export type ItemStockReadClient = Pick<Prisma.TransactionClient, "$queryRaw">;

// A Daftar filter keeps the balance rows that match it (AC63). The filter restricts the balances and the totals.
export type ItemStockBalanceFilter = {
    locationSlug: string | undefined;
    condition: StockCondition | undefined;
};

// D05: every sort key maps to a fixed SQL fragment. No other value reaches SQL.
export const ITEM_STOCK_LIST_SORT: Record<QueryItemStockDTO["sortBy"], Prisma.Sql> = {
    sku: Prisma.sql`i.sku`,
    name: Prisma.sql`i.name`,
    total_qty: Prisma.sql`COALESCE(t.total_qty, 0)`,
};

export const ITEM_STOCK_SUMMARY_SORT: Record<QueryItemStockSummaryDTO["sortBy"], Prisma.Sql> = {
    sku: Prisma.sql`i.sku`,
    name: Prisma.sql`i.name`,
};

const direction = (order: "asc" | "desc") => (order === "desc" ? Prisma.sql`DESC` : Prisma.sql`ASC`);

// Live items of one type, with the search of SKU or name (api.md → Request rules).
const itemWhere = (itemType: ItemType, search: string | undefined): Prisma.Sql => {
    const text = search
        ? Prisma.sql`AND (i.sku ILIKE ${likePattern(search)} OR i.name ILIKE ${likePattern(search)})`
        : Prisma.empty;
    return Prisma.sql`i.type = ${itemType}::"ItemType" AND i.deleted_at IS NULL ${text}`;
};

// Balance rows of one exact month in live Warehouses, narrowed by the filter.
const balanceWhere = (period: Date, filter: ItemStockBalanceFilter): Prisma.Sql => {
    const location = filter.locationSlug ? Prisma.sql`AND w.slug = ${filter.locationSlug}` : Prisma.empty;
    const condition = filter.condition ? Prisma.sql`AND b.stock_condition = ${filter.condition}::"StockCondition"` : Prisma.empty;
    return Prisma.sql`b.period_month = ${period}::date AND w.deleted_at IS NULL ${location} ${condition}`;
};

const hasFilter = (filter: ItemStockBalanceFilter): boolean => Boolean(filter.locationSlug || filter.condition);

// One row per item with its totals of the month. `positive_rows` counts the matching rows above 0.
const monthTotals = (period: Date, filter: ItemStockBalanceFilter): Prisma.Sql => Prisma.sql`
    WITH month_totals AS (
        SELECT b.item_id,
               COALESCE(SUM(b.qty), 0) AS total_qty,
               COUNT(*) FILTER (WHERE b.qty > 0) AS positive_rows
        FROM item_stock_balances b
        JOIN warehouses w ON w.id = b.warehouse_id
        WHERE ${balanceWhere(period, filter)}
        GROUP BY b.item_id
    )`;

// Items that a Daftar view shows. With a filter, an item shows only when a matching row is above 0 (AC63).
const listFrom = (itemType: ItemType, search: string | undefined, filter: ItemStockBalanceFilter): Prisma.Sql => Prisma.sql`
    FROM items i
    LEFT JOIN month_totals t ON t.item_id = i.id
    WHERE ${itemWhere(itemType, search)}
    ${hasFilter(filter) ? Prisma.sql`AND COALESCE(t.positive_rows, 0) > 0` : Prisma.empty}`;

export type ItemStockListScope = {
    itemType: ItemType;
    period: Date;
    search: string | undefined;
    filter: ItemStockBalanceFilter;
};

export type ItemStockPageInput = ItemStockListScope & {
    sortBy: QueryItemStockDTO["sortBy"];
    sortOrder: "asc" | "desc";
    skip: number;
    take: number;
};

export type ItemStockPageRow = { item_id: string; sku: string; name: string };

export async function readItemStockPage(client: ItemStockReadClient, input: ItemStockPageInput): Promise<ItemStockPageRow[]> {
    return client.$queryRaw<ItemStockPageRow[]>`
        ${monthTotals(input.period, input.filter)}
        SELECT i.id AS item_id, i.sku, i.name
        ${listFrom(input.itemType, input.search, input.filter)}
        ORDER BY ${ITEM_STOCK_LIST_SORT[input.sortBy]} ${direction(input.sortOrder)}, i.sku ASC, i.id ASC
        LIMIT ${input.take} OFFSET ${input.skip}`;
}

export async function countItemStock(client: ItemStockReadClient, scope: ItemStockListScope): Promise<number> {
    const rows = await client.$queryRaw<Array<{ total: number }>>`
        ${monthTotals(scope.period, scope.filter)}
        SELECT COUNT(*)::int AS total
        ${listFrom(scope.itemType, scope.search, scope.filter)}`;
    return rows[0]?.total ?? 0;
}

export type ItemStockPageBalanceRow = {
    item_id: string;
    location_slug: string;
    location_name: string;
    good_txt: string;
    hold_txt: string;
    reject_txt: string;
};

// The balances of the page items, one row per item and Warehouse. An empty page reads nothing (Prisma.join needs a value).
export async function readItemStockPageBalances(
    client: ItemStockReadClient,
    period: Date,
    itemIds: string[],
    filter: ItemStockBalanceFilter,
): Promise<ItemStockPageBalanceRow[]> {
    if (itemIds.length === 0) return [];
    return client.$queryRaw<ItemStockPageBalanceRow[]>`
        SELECT b.item_id, w.slug AS location_slug, w.name AS location_name,
               COALESCE(SUM(b.qty) FILTER (WHERE b.stock_condition = 'GOOD'), 0)::text AS good_txt,
               COALESCE(SUM(b.qty) FILTER (WHERE b.stock_condition = 'HOLD'), 0)::text AS hold_txt,
               COALESCE(SUM(b.qty) FILTER (WHERE b.stock_condition = 'REJECT'), 0)::text AS reject_txt
        FROM item_stock_balances b
        JOIN warehouses w ON w.id = b.warehouse_id
        WHERE ${balanceWhere(period, filter)} AND b.item_id IN (${Prisma.join(itemIds)})
        GROUP BY b.item_id, w.id, w.slug, w.name
        ORDER BY w.name ASC, w.slug ASC`;
}

export type ItemStockLastBalanceRow = {
    item_id: string;
    has_period_row: boolean;
    prev_period: Date | null;
    prev_total_txt: string | null;
};

// For each page item: whether the month has a row in a live Warehouse, and the carried balance of the earlier months.
// Each row holds the balance of its month, carried forward by the ledger. The latest row of each Warehouse and
// condition before the month gives that carried balance. The sum of those rows is the last balance (AC8, BR7, BR48).
export async function readItemStockLastBalances(
    client: ItemStockReadClient,
    period: Date,
    itemIds: string[],
): Promise<ItemStockLastBalanceRow[]> {
    if (itemIds.length === 0) return [];
    return client.$queryRaw<ItemStockLastBalanceRow[]>`
        SELECT i.id AS item_id,
               EXISTS (
                   SELECT 1 FROM item_stock_balances x
                   JOIN warehouses xw ON xw.id = x.warehouse_id AND xw.deleted_at IS NULL
                   WHERE x.item_id = i.id AND x.period_month = ${period}::date
               ) AS has_period_row,
               prev.period_month AS prev_period,
               prev.total_txt AS prev_total_txt
        FROM items i
        LEFT JOIN LATERAL (
            SELECT MAX(l.period_month) AS period_month, SUM(l.qty)::text AS total_txt
            FROM (
                SELECT DISTINCT ON (b.warehouse_id, b.stock_condition) b.period_month, b.qty
                FROM item_stock_balances b
                JOIN warehouses w ON w.id = b.warehouse_id AND w.deleted_at IS NULL
                WHERE b.item_id = i.id AND b.period_month < ${period}::date
                ORDER BY b.warehouse_id, b.stock_condition, b.period_month DESC
            ) l
            HAVING SUM(l.qty) > 0
        ) prev ON TRUE
        WHERE i.id IN (${Prisma.join(itemIds)})`;
}

// Ringkasan: the page of live items of one type (no balance filter; the summary shows every live item).
export async function readItemStockSummaryPage(
    client: ItemStockReadClient,
    input: { itemType: ItemType; search: string | undefined; sortBy: QueryItemStockSummaryDTO["sortBy"]; sortOrder: "asc" | "desc"; skip: number; take: number },
): Promise<ItemStockPageRow[]> {
    return client.$queryRaw<ItemStockPageRow[]>`
        SELECT i.id AS item_id, i.sku, i.name
        FROM items i
        WHERE ${itemWhere(input.itemType, input.search)}
        ORDER BY ${ITEM_STOCK_SUMMARY_SORT[input.sortBy]} ${direction(input.sortOrder)}, i.sku ASC, i.id ASC
        LIMIT ${input.take} OFFSET ${input.skip}`;
}

export async function countItemStockSummary(
    client: ItemStockReadClient,
    itemType: ItemType,
    search: string | undefined,
): Promise<number> {
    const rows = await client.$queryRaw<Array<{ total: number }>>`
        SELECT COUNT(*)::int AS total
        FROM items i
        WHERE ${itemWhere(itemType, search)}`;
    return rows[0]?.total ?? 0;
}

export type ItemStockMonthRow = {
    item_id: string;
    period_month: Date;
    total_txt: string;
    available_txt: string;
    good_txt: string;
    hold_txt: string;
    reject_txt: string;
};

// The month rows of the range for the page items. A month without a row is absent here; the service fills it with 0 (BR7).
// Tersedia leaves out the QC Warehouse (BR10). Fisik is every condition of every live Warehouse.
export async function readItemStockMonths(
    client: ItemStockReadClient,
    from: Date,
    to: Date,
    itemIds: string[],
): Promise<ItemStockMonthRow[]> {
    if (itemIds.length === 0) return [];
    return client.$queryRaw<ItemStockMonthRow[]>`
        SELECT b.item_id, b.period_month,
               COALESCE(SUM(b.qty), 0)::text AS total_txt,
               COALESCE(SUM(b.qty) FILTER (WHERE b.stock_condition = 'GOOD' AND w.stock_role <> 'QC_INCOMING'), 0)::text AS available_txt,
               COALESCE(SUM(b.qty) FILTER (WHERE b.stock_condition = 'GOOD'), 0)::text AS good_txt,
               COALESCE(SUM(b.qty) FILTER (WHERE b.stock_condition = 'HOLD'), 0)::text AS hold_txt,
               COALESCE(SUM(b.qty) FILTER (WHERE b.stock_condition = 'REJECT'), 0)::text AS reject_txt
        FROM item_stock_balances b
        JOIN warehouses w ON w.id = b.warehouse_id
        WHERE w.deleted_at IS NULL
          AND b.period_month BETWEEN ${from}::date AND ${to}::date
          AND b.item_id IN (${Prisma.join(itemIds)})
        GROUP BY b.item_id, b.period_month`;
}
