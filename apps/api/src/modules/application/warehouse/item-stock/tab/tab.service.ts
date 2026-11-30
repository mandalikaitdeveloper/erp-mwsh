import { Prisma, type ItemType } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { NotFoundError } from "../../../../../lib/errors.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import { NOT_SYSTEM_WAREHOUSE, scopedSlugWhere, type WarehouseScope } from "../../warehouse.shared.js";
import { formatPeriodMonth, likePattern, resolvePeriodMonth } from "../../stock/stock.utils.js";
import type { QueryItemStockTabDTO, ResponseItemStockTabDTO } from "./tab.schema.js";

// Detail Gudang tab "Stok" for item stock (docs/modules/warehouse/item-stock/api.md → Tab, BR20, BR24, BR33, BR40).
// It reads the item stock tables and the items and Warehouse tables only (BR21). Quantities leave the database as
// text (S12) and become numbers here, the same as the item stock lists.
// The tab never filters by Warehouse type: both item types show in every Warehouse (BR27, BR33).

// D05: each sort key maps to a fixed SQL fragment. No other value reaches SQL.
const SORT: Record<QueryItemStockTabDTO["sortBy"], Prisma.Sql> = {
    sku: Prisma.sql`i.sku`,
    name: Prisma.sql`i.name`,
    good_qty: Prisma.sql`COALESCE(t.good_qty, 0)`,
    hold_qty: Prisma.sql`COALESCE(t.hold_qty, 0)`,
    reject_qty: Prisma.sql`COALESCE(t.reject_qty, 0)`,
    total_qty: Prisma.sql`COALESCE(t.total_qty, 0)`,
    updated_at: Prisma.sql`COALESCE(t.updated_at, i.updated_at)`,
};

const direction = (order: "asc" | "desc") => (order === "desc" ? Prisma.sql`DESC` : Prisma.sql`ASC`);

// One row per item: its condition sums of one Warehouse in one exact month (BR20).
const monthRowsCte = (warehouseId: string, period: Date): Prisma.Sql => Prisma.sql`
    month_rows AS (
        SELECT b.item_id,
               COALESCE(SUM(b.qty) FILTER (WHERE b.stock_condition = 'GOOD'), 0) AS good_qty,
               COALESCE(SUM(b.qty) FILTER (WHERE b.stock_condition = 'HOLD'), 0) AS hold_qty,
               COALESCE(SUM(b.qty) FILTER (WHERE b.stock_condition = 'REJECT'), 0) AS reject_qty,
               COALESCE(SUM(b.qty), 0) AS total_qty,
               MAX(b.updated_at) AS updated_at
        FROM item_stock_balances b
        WHERE b.warehouse_id = ${warehouseId} AND b.period_month = ${period}::date
        GROUP BY b.item_id
    )`;

type TabFilter = { itemType: ItemType | undefined; search: string | undefined; includeZero: boolean };

// Live items only (BR40). Without include_zero, an item shows when its month total in this Warehouse is not 0.
const tabFrom = (filter: TabFilter): Prisma.Sql => Prisma.sql`
    FROM items i
    LEFT JOIN month_rows t ON t.item_id = i.id
    WHERE i.deleted_at IS NULL
    ${filter.itemType ? Prisma.sql`AND i.type = ${filter.itemType}::"ItemType"` : Prisma.empty}
    ${filter.search
        ? Prisma.sql`AND (i.sku ILIKE ${likePattern(filter.search)} OR i.name ILIKE ${likePattern(filter.search)})`
        : Prisma.empty}
    ${filter.includeZero ? Prisma.empty : Prisma.sql`AND COALESCE(t.total_qty, 0) <> 0`}`;

type TabPageRow = {
    item_id: string;
    sku: string;
    name: string;
    item_type: ItemType;
    good_txt: string;
    hold_txt: string;
    reject_txt: string;
    total_txt: string;
    updated_at: Date;
};
type TabTotalsRow = { total: number; total_good: string; total_hold: string; total_reject: string };

const toNumber = (text: string): number => new Prisma.Decimal(text).toNumber();

/**
 * Detail Gudang tab "Stok": one page of the live items of one Warehouse, with the totals of the filtered set (BR20, BR24, BR40).
 * @param db The client for every read, including the Warehouse lookup. Defaults to the module client (A05). Tests pass a counting client (D09).
 * @throws NotFoundError with status 404 when the Warehouse is missing, outside the scope, in Trash, or the system Warehouse (BR24, BR40).
 */
export async function readTab(
    slug: string,
    query: QueryItemStockTabDTO,
    scope: WarehouseScope,
    db: Pick<Prisma.TransactionClient, "$queryRaw" | "warehouse"> = prisma,
): Promise<ResponseItemStockTabDTO> {
    // BR24, BR40: a Warehouse outside the scope, in Trash, or the system Warehouse answers like a missing one.
    const warehouse = await db.warehouse.findFirst({
        where: { AND: [scopedSlugWhere(slug, scope), { deleted_at: null }, NOT_SYSTEM_WAREHOUSE] },
        select: { id: true, slug: true, name: true },
    });
    if (!warehouse) throw new NotFoundError("Gudang tidak ditemukan");

    const period = resolvePeriodMonth(query.period_month);
    const filter: TabFilter = { itemType: query.item_type, search: query.search, includeZero: query.include_zero };
    const { skip } = GetPagination(query.page, query.take);

    const [rows, totals] = await Promise.all([
        db.$queryRaw<TabPageRow[]>`
            WITH ${monthRowsCte(warehouse.id, period)}
            SELECT i.id AS item_id, i.sku, i.name, i.type AS item_type,
                   COALESCE(t.good_qty, 0)::text AS good_txt,
                   COALESCE(t.hold_qty, 0)::text AS hold_txt,
                   COALESCE(t.reject_qty, 0)::text AS reject_txt,
                   COALESCE(t.total_qty, 0)::text AS total_txt,
                   COALESCE(t.updated_at, i.updated_at) AS updated_at
            ${tabFrom(filter)}
            ORDER BY ${SORT[query.sortBy]} ${direction(query.sortOrder)}, i.sku ASC, i.id ASC
            LIMIT ${query.take} OFFSET ${skip}`,
        // Totals of the filtered set, not of the page.
        db.$queryRaw<TabTotalsRow[]>`
            WITH ${monthRowsCte(warehouse.id, period)}
            SELECT COUNT(*)::int AS total,
                   COALESCE(SUM(COALESCE(t.good_qty, 0)), 0)::text AS total_good,
                   COALESCE(SUM(COALESCE(t.hold_qty, 0)), 0)::text AS total_hold,
                   COALESCE(SUM(COALESCE(t.reject_qty, 0)), 0)::text AS total_reject
            ${tabFrom(filter)}`,
    ]);

    const summary = totals[0];
    return {
        warehouse: { slug: warehouse.slug, name: warehouse.name },
        items: rows.map((row) => ({
            item_id: row.item_id,
            sku: row.sku,
            name: row.name,
            item_type: row.item_type,
            good_qty: toNumber(row.good_txt),
            hold_qty: toNumber(row.hold_txt),
            reject_qty: toNumber(row.reject_txt),
            total_qty: toNumber(row.total_txt),
            updated_at: row.updated_at,
        })),
        totals: {
            total_good: toNumber(summary?.total_good ?? "0"),
            total_hold: toNumber(summary?.total_hold ?? "0"),
            total_reject: toNumber(summary?.total_reject ?? "0"),
        },
        period_month: formatPeriodMonth(period),
        total: summary?.total ?? 0,
        page: query.page,
        take: query.take,
    };
}
