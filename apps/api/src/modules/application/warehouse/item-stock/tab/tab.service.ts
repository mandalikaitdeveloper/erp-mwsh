import { Prisma, type ItemType, type PrismaClient } from "@prisma/client";
import prisma from "../../../../../config/prisma.js";
import { NotFoundError } from "../../../../../lib/errors.js";
import { GetPagination } from "../../../../../lib/utils/pagination.js";
import { NOT_SYSTEM_WAREHOUSE, scopedSlugWhere, type WarehouseScope } from "../../warehouse.shared.js";
import { likeContains } from "../../../../../lib/sql-like.js";
import { ITEM_STOCK_GROUP_JOINS, ITEM_STOCK_READ_TX, beginItemStockRead, goodReservationOf, itemStockGroupOrder } from "../stock/stock-read.shared.js";
import type { QueryItemStockTabDTO, ResponseItemStockTabDTO } from "./tab.schema.js";

// Detail Gudang tab "Stok" for item stock (docs/modules/warehouse/item-stock-live/api.md → Endpoints, README BR5;
// parent BR24, BR33, BR40). It shows the live balance of one Warehouse, with no month. It reads the item stock tables
// and the items and Warehouse tables only (BR21). Quantities leave the database as text (S12) and become numbers
// here, the same as the item stock lists.
// The tab never filters by Warehouse type: both item types show in every Warehouse (BR27, BR33).
// S7c1 (BR51, BR55): a row also shows Dipesan, Tersedia, and Kurang of GOOD stock in this one Warehouse. The Warehouse
// gives its own values, so there is no sum over Warehouses here. A Warehouse that is not STANDARD shows 0 in all three.

const direction = (order: "asc" | "desc") => (order === "desc" ? Prisma.sql`DESC` : Prisma.sql`ASC`);

const columnOrder = (column: Prisma.Sql) => (order: "asc" | "desc"): Prisma.Sql =>
    Prisma.sql`${column} ${direction(order)}, i.sku ASC, i.id ASC`;

// D05: each sort key maps to a fixed ORDER BY fragment. No other value reaches SQL. `group` is the row order of the
// Forecast FG list (S7c1 decision k): the page statement joins the category and the size for it.
const SORT: Record<QueryItemStockTabDTO["sortBy"], (order: "asc" | "desc") => Prisma.Sql> = {
    group: itemStockGroupOrder,
    sku: columnOrder(Prisma.sql`i.sku`),
    name: columnOrder(Prisma.sql`i.name`),
    good_qty: columnOrder(Prisma.sql`COALESCE(t.good_qty, 0)`),
    hold_qty: columnOrder(Prisma.sql`COALESCE(t.hold_qty, 0)`),
    reject_qty: columnOrder(Prisma.sql`COALESCE(t.reject_qty, 0)`),
    total_qty: columnOrder(Prisma.sql`COALESCE(t.total_qty, 0)`),
    updated_at: columnOrder(Prisma.sql`COALESCE(t.updated_at, i.updated_at)`),
};

// One row per item: its live condition sums of one Warehouse.
const liveRowsCte = (warehouseId: string): Prisma.Sql => Prisma.sql`
    live_rows AS (
        SELECT b.item_id,
               COALESCE(SUM(b.qty) FILTER (WHERE b.stock_condition = 'GOOD'), 0) AS good_qty,
               COALESCE(SUM(b.qty) FILTER (WHERE b.stock_condition = 'HOLD'), 0) AS hold_qty,
               COALESCE(SUM(b.qty) FILTER (WHERE b.stock_condition = 'REJECT'), 0) AS reject_qty,
               COALESCE(SUM(b.qty) FILTER (WHERE b.stock_condition = 'RETURN'), 0) AS return_qty,
               COALESCE(SUM(b.reserved_qty) FILTER (WHERE b.stock_condition = 'GOOD'), 0) AS reserved_qty,
               COALESCE(SUM(b.reserved_qty) FILTER (WHERE b.stock_condition = 'REJECT'), 0) AS reject_reserved_qty,
               COALESCE(SUM(b.reserved_qty) FILTER (WHERE b.stock_condition = 'RETURN'), 0) AS return_reserved_qty,
               COALESCE(SUM(b.qty), 0) AS total_qty,
               MAX(b.updated_at) AS updated_at
        FROM item_stock_balances b
        WHERE b.warehouse_id = ${warehouseId}
        GROUP BY b.item_id
    )`;

type TabFilter = { itemType: ItemType | undefined; search: string | undefined; includeZero: boolean };

// Live items only (BR40). Without include_zero, an item shows when its live total in this Warehouse is not 0.
const tabFrom = (filter: TabFilter, extraJoin: Prisma.Sql = Prisma.empty): Prisma.Sql => Prisma.sql`
    FROM items i
    LEFT JOIN live_rows t ON t.item_id = i.id
    ${extraJoin}
    WHERE i.deleted_at IS NULL
    ${filter.itemType ? Prisma.sql`AND i.type = ${filter.itemType}::"ItemType"` : Prisma.empty}
    ${filter.search
        ? Prisma.sql`AND (i.sku ILIKE ${likeContains(filter.search)} OR i.name ILIKE ${likeContains(filter.search)})`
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
    return_txt: string;
    reserved_txt: string;
    reject_reserved_txt: string;
    return_reserved_txt: string;
    total_txt: string;
    updated_at: Date;
};
type TabTotalsRow = { total: number; total_good: string; total_hold: string; total_reject: string; total_return: string };

const toNumber = (text: string): number => new Prisma.Decimal(text).toNumber();

/**
 * Detail Gudang tab "Stok": one page of the live items of one Warehouse, with the totals of the filtered set (live BR5, BR24, BR40).
 * The Warehouse lookup, the page, and the totals run in one read-only RepeatableRead transaction with a statement_timeout,
 * so they show one committed state (L389, S22).
 * @param db The client for the transaction. Defaults to the module client (A05). Tests pass a counting client (D09).
 * @throws NotFoundError with status 404 when the Warehouse is missing, outside the scope, in Trash, or the system Warehouse (BR24, BR40).
 */
export async function readTab(
    slug: string,
    query: QueryItemStockTabDTO,
    scope: WarehouseScope,
    db: Pick<PrismaClient, "$transaction"> = prisma,
): Promise<ResponseItemStockTabDTO> {
    const filter: TabFilter = { itemType: query.item_type, search: query.search, includeZero: query.include_zero };
    const { skip } = GetPagination(query.page, query.take);

    const { warehouse, rows, totals } = await db.$transaction(async (tx) => {
        await beginItemStockRead(tx, "page");
        // BR24, BR40: a Warehouse outside the scope, in Trash, or the system Warehouse answers like a missing one.
        const found = await tx.warehouse.findFirst({
            where: { AND: [scopedSlugWhere(slug, scope), { deleted_at: null }, NOT_SYSTEM_WAREHOUSE] },
            select: { id: true, slug: true, name: true, stock_role: true },
        });
        if (!found) throw new NotFoundError("Gudang tidak ditemukan");

        const pageRows = await tx.$queryRaw<TabPageRow[]>`
            WITH ${liveRowsCte(found.id)}
            SELECT i.id AS item_id, i.sku, i.name, i.type AS item_type,
                   COALESCE(t.good_qty, 0)::text AS good_txt,
                   COALESCE(t.hold_qty, 0)::text AS hold_txt,
                   COALESCE(t.reject_qty, 0)::text AS reject_txt,
                   COALESCE(t.return_qty, 0)::text AS return_txt,
                   COALESCE(t.reserved_qty, 0)::text AS reserved_txt,
                   COALESCE(t.reject_reserved_qty, 0)::text AS reject_reserved_txt,
                   COALESCE(t.return_reserved_qty, 0)::text AS return_reserved_txt,
                   COALESCE(t.total_qty, 0)::text AS total_txt,
                   COALESCE(t.updated_at, i.updated_at) AS updated_at
            ${tabFrom(filter, ITEM_STOCK_GROUP_JOINS)}
            ORDER BY ${SORT[query.sortBy](query.sortOrder)}
            LIMIT ${query.take} OFFSET ${skip}`;
        // Totals of the filtered set, not of the page.
        const totalRows = await tx.$queryRaw<TabTotalsRow[]>`
            WITH ${liveRowsCte(found.id)}
            SELECT COUNT(*)::int AS total,
                   COALESCE(SUM(COALESCE(t.good_qty, 0)), 0)::text AS total_good,
                   COALESCE(SUM(COALESCE(t.hold_qty, 0)), 0)::text AS total_hold,
                   COALESCE(SUM(COALESCE(t.reject_qty, 0)), 0)::text AS total_reject,
                   COALESCE(SUM(COALESCE(t.return_qty, 0)), 0)::text AS total_return
            ${tabFrom(filter)}`;
        return { warehouse: found, rows: pageRows, totals: totalRows };
    }, ITEM_STOCK_READ_TX);

    const summary = totals[0];
    return {
        warehouse: { slug: warehouse.slug, name: warehouse.name },
        items: rows.map((row) => {
            const standard = warehouse.stock_role === "STANDARD";
            const reservation = goodReservationOf(row.good_txt, row.reserved_txt, standard);
            // S7e (BR72): REJECT and RETURN use the same rule as GOOD for Dipesan and Sisa.
            const reject = goodReservationOf(row.reject_txt, row.reject_reserved_txt, standard);
            const returned = goodReservationOf(row.return_txt, row.return_reserved_txt, standard);
            return {
                item_id: row.item_id,
                sku: row.sku,
                name: row.name,
                item_type: row.item_type,
                good_qty: toNumber(row.good_txt),
                hold_qty: toNumber(row.hold_txt),
                reject_qty: toNumber(row.reject_txt),
                total_qty: toNumber(row.total_txt),
                good_reserved_qty: reservation.reserved.toNumber(),
                good_available_qty: reservation.available.toNumber(),
                good_shortage_qty: reservation.shortage.toNumber(),
                return_qty: toNumber(row.return_txt),
                reject_reserved_qty: reject.reserved.toNumber(),
                reject_available_qty: reject.available.toNumber(),
                return_reserved_qty: returned.reserved.toNumber(),
                return_available_qty: returned.available.toNumber(),
                updated_at: row.updated_at,
            };
        }),
        totals: {
            total_good: toNumber(summary?.total_good ?? "0"),
            total_hold: toNumber(summary?.total_hold ?? "0"),
            total_reject: toNumber(summary?.total_reject ?? "0"),
            total_return: toNumber(summary?.total_return ?? "0"),
        },
        total: summary?.total ?? 0,
        page: query.page,
        take: query.take,
    };
}
