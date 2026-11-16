import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { NotFoundError } from "../../../../lib/errors.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import type {
    QueryOutletStockDTO,
    QueryOutletStockDetailDTO,
    ResponseOutletStockDTO,
    ResponseOutletStockDetailDTO,
} from "./stock.schema.js";
import { formatPeriodMonth, likePattern, resolvePeriodMonth } from "./stock.utils.js";

type BalanceKey = "good_qty" | "reject_qty" | "physical_qty" | "available_qty";
// SUM over Int qty can exceed int4, so Postgres returns bigint (Prisma: BigInt).
type BigBalances = { total_qty: bigint; good_qty: bigint; reject_qty: bigint };
type SummaryRow = Omit<ResponseOutletStockDTO, "total_qty" | BalanceKey> & BigBalances;

// Outlet FG balances: physical = GOOD + REJECT; available = GOOD (an outlet is an operational location).
const toBalances = (row: BigBalances): Pick<ResponseOutletStockDTO, "total_qty" | BalanceKey> => {
    const physical = toSafeNumber(row.total_qty);
    const good = toSafeNumber(row.good_qty);
    return { total_qty: physical, good_qty: good, reject_qty: toSafeNumber(row.reject_qty), physical_qty: physical, available_qty: good };
};
type CountRow = { total: number };

// Numbers above 2^53 cannot round-trip through JSON numbers; fail loudly instead of corrupting.
function toSafeNumber(value: bigint): number {
    if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
        throw new Error("Total qty melebihi batas angka aman");
    }
    return Number(value);
}

const SUMMARY_SORT: Record<QueryOutletStockDTO["sortBy"], Prisma.Sql> = {
    code: Prisma.sql`o.code`,
    name: Prisma.sql`o.name`,
    sku_count: Prisma.sql`sku_count`,
    total_qty: Prisma.sql`total_qty`,
    last_updated_at: Prisma.sql`last_updated_at`,
};

const direction = (order: "asc" | "desc") => (order === "desc" ? Prisma.sql`DESC` : Prisma.sql`ASC`);

function outletWhere(query: QueryOutletStockDTO): Prisma.Sql {
    const conditions: Prisma.Sql[] = [Prisma.sql`o.deleted_at IS NULL`];
    if (query.search) {
        const pattern = likePattern(query.search);
        conditions.push(Prisma.sql`(o.code ILIKE ${pattern} OR o.name ILIKE ${pattern})`);
    }
    if (query.type) conditions.push(Prisma.sql`o.type = ${query.type}::"OutletType"`);
    return Prisma.join(conditions, " AND ");
}

export const list = async (
    query: QueryOutletStockDTO,
): Promise<PaginatedResponse<ResponseOutletStockDTO, QueryOutletStockDTO>> => {
    const { skip, take } = GetPagination(query.page, query.take);
    const period = resolvePeriodMonth(query.period_month);
    const where = outletWhere(query);
    const nulls = query.sortBy === "last_updated_at" ? Prisma.sql`NULLS LAST` : Prisma.empty;

    const [items, counts] = await Promise.all([
        prisma.$queryRaw<SummaryRow[]>`
            -- The rows of the exact period month only (rm-stock BR10); a month without a row reads 0.
            WITH latest AS (
                SELECT s.item_id, s.location_id, s.stock_condition, s.qty, s.updated_at
                FROM item_stocks s
                JOIN items f ON f.id = s.item_id AND f.deleted_at IS NULL
                JOIN finish_good_details d ON d.item_id = f.id AND d.removed_at IS NULL
                WHERE s.period_month = ${period}
                  AND s.location_id IN (SELECT id FROM outlets WHERE deleted_at IS NULL)
            ), per_fg AS (
                SELECT location_id, item_id,
                       SUM(qty) AS physical,
                       COALESCE(SUM(qty) FILTER (WHERE stock_condition = 'GOOD'), 0) AS good,
                       COALESCE(SUM(qty) FILTER (WHERE stock_condition = 'REJECT'), 0) AS reject,
                       MAX(updated_at) AS updated_at
                FROM latest
                GROUP BY location_id, item_id
            ), agg AS (
                SELECT location_id,
                       COUNT(*) FILTER (WHERE physical > 0)::int AS sku_count,
                       COALESCE(SUM(physical), 0)::bigint AS total_qty,
                       COALESCE(SUM(good), 0)::bigint AS good_qty,
                       COALESCE(SUM(reject), 0)::bigint AS reject_qty,
                       MAX(updated_at) AS last_updated_at
                FROM per_fg
                GROUP BY location_id
            )
            SELECT o.slug, o.code, o.name, o.type::text AS type,
                   COALESCE(a.sku_count, 0)::int AS sku_count,
                   COALESCE(a.total_qty, 0)::bigint AS total_qty,
                   COALESCE(a.good_qty, 0)::bigint AS good_qty,
                   COALESCE(a.reject_qty, 0)::bigint AS reject_qty,
                   a.last_updated_at
            FROM outlets o
            LEFT JOIN agg a ON a.location_id = o.id
            WHERE ${where}
            ORDER BY ${SUMMARY_SORT[query.sortBy]} ${direction(query.sortOrder)} ${nulls}, o.code ASC
            LIMIT ${take} OFFSET ${skip}
        `,
        prisma.$queryRaw<CountRow[]>`SELECT COUNT(*)::int AS total FROM outlets o WHERE ${where}`,
    ]);

    return {
        items: items.map((row) => ({ ...row, ...toBalances(row) })),
        total: counts[0]?.total ?? 0,
        page: query.page,
        take,
        query,
    };
};

type DetailItemRow = Omit<ResponseOutletStockDetailDTO["items"][number], "qty" | BalanceKey> & { qty: bigint; good_qty: bigint; reject_qty: bigint };
type DetailSummaryRow = Omit<ResponseOutletStockDetailDTO["summary"], "total_qty" | BalanceKey> & BigBalances;

const DETAIL_SORT: Record<QueryOutletStockDetailDTO["sortBy"], Prisma.Sql> = {
    code: Prisma.sql`f.sku`,
    name: Prisma.sql`f.name`,
    qty: Prisma.sql`l.qty`,
    updated_at: Prisma.sql`l.updated_at`,
};

export const detail = async (
    slug: string,
    query: QueryOutletStockDetailDTO,
): Promise<ResponseOutletStockDetailDTO> => {
    const outlet = await prisma.outlet.findFirst({
        where: { slug, deleted_at: null },
        select: { id: true, slug: true, code: true, name: true, type: true },
    });
    if (!outlet) throw new NotFoundError("Outlet tidak ditemukan");

    const { skip, take } = GetPagination(query.page, query.take);
    const period = resolvePeriodMonth(query.period_month);
    const latest = Prisma.sql`
        conditions AS (
            SELECT s.item_id, s.stock_condition, s.qty, s.updated_at
            FROM item_stocks s
            JOIN items f ON f.id = s.item_id AND f.deleted_at IS NULL
            JOIN finish_good_details d ON d.item_id = f.id AND d.removed_at IS NULL
            WHERE s.location_id = ${outlet.id} AND s.period_month = ${period}
        ), latest AS (
            SELECT item_id,
                   SUM(qty)::bigint AS qty,
                   COALESCE(SUM(qty) FILTER (WHERE stock_condition = 'GOOD'), 0)::bigint AS good_qty,
                   COALESCE(SUM(qty) FILTER (WHERE stock_condition = 'REJECT'), 0)::bigint AS reject_qty,
                   MAX(updated_at) AS updated_at
            FROM conditions
            GROUP BY item_id
        )`;
    const conditions: Prisma.Sql[] = [Prisma.sql`TRUE`];
    // BR19 (stock documents): hide only zero rows; a negative balance stays visible.
    if (!query.include_zero) conditions.push(Prisma.sql`l.qty <> 0`);
    if (query.search) {
        const pattern = likePattern(query.search);
        conditions.push(Prisma.sql`(f.sku ILIKE ${pattern} OR f.name ILIKE ${pattern})`);
    }
    const where = Prisma.join(conditions, " AND ");

    const [summaryRows, items, counts] = await Promise.all([
        prisma.$queryRaw<DetailSummaryRow[]>`
            WITH ${latest}
            SELECT COUNT(*) FILTER (WHERE qty > 0)::int AS sku_count,
                   COALESCE(SUM(qty), 0)::bigint AS total_qty,
                   COALESCE(SUM(good_qty), 0)::bigint AS good_qty,
                   COALESCE(SUM(reject_qty), 0)::bigint AS reject_qty,
                   MAX(updated_at) AS last_updated_at
            FROM latest
        `,
        prisma.$queryRaw<DetailItemRow[]>`
            WITH ${latest}
            SELECT f.slug AS fg_slug, f.sku AS fg_code, f.name AS fg_name,
                   c.name AS category_name, z.size AS size, u.name AS unit_name,
                   l.qty, l.good_qty, l.reject_qty, l.updated_at
            FROM latest l
            JOIN items f ON f.id = l.item_id
            JOIN finish_good_details d ON d.item_id = f.id
            LEFT JOIN item_categories c ON c.id = f.category_id
            LEFT JOIN finish_good_sizes z ON z.id = d.size_id
            LEFT JOIN units u ON u.id = f.unit_id
            WHERE ${where}
            ORDER BY ${DETAIL_SORT[query.sortBy]} ${direction(query.sortOrder)}, f.sku ASC
            LIMIT ${take} OFFSET ${skip}
        `,
        prisma.$queryRaw<CountRow[]>`
            WITH ${latest}
            SELECT COUNT(*)::int AS total
            FROM latest l
            JOIN items f ON f.id = l.item_id
            WHERE ${where}
        `,
    ]);

    const summaryRow = summaryRows[0];
    return {
        outlet: { slug: outlet.slug, code: outlet.code, name: outlet.name, type: outlet.type },
        period_month: formatPeriodMonth(period),
        summary: summaryRow
            ? { ...summaryRow, ...toBalances(summaryRow) }
            : { sku_count: 0, ...toBalances({ total_qty: 0n, good_qty: 0n, reject_qty: 0n }), last_updated_at: null },
        items: items.map((item) => {
            const { total_qty: qty, ...balances } = toBalances({ total_qty: item.qty, good_qty: item.good_qty, reject_qty: item.reject_qty });
            return { ...item, qty, ...balances };
        }),
        total: counts[0]?.total ?? 0,
        page: query.page,
        take,
    };
};
