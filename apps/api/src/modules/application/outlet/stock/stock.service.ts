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
type SummaryRow = Omit<ResponseOutletStockDTO, "total_qty" | BalanceKey> & { total_qty: bigint };

// BRIDGE (S02B → S04): every outlet balance row is GOOD until S04 reads per condition.
const baselineBalances = (qty: number): Pick<ResponseOutletStockDTO, BalanceKey> => ({
    good_qty: qty,
    reject_qty: 0,
    physical_qty: qty,
    available_qty: qty,
});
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
            WITH latest AS (
                SELECT DISTINCT ON (s.fg_id, s.location_id) s.location_id, s.qty, s.updated_at
                FROM fg_stocks s
                JOIN finish_goods f ON f.id = s.fg_id AND f.deleted_at IS NULL
                WHERE s.period_month <= ${period}
                  AND s.location_id IN (SELECT id FROM outlets WHERE deleted_at IS NULL)
                ORDER BY s.fg_id, s.location_id, s.period_month DESC
            ), agg AS (
                SELECT location_id,
                       COUNT(*) FILTER (WHERE qty > 0)::int AS sku_count,
                       COALESCE(SUM(qty) FILTER (WHERE qty > 0), 0)::bigint AS total_qty,
                       MAX(updated_at) AS last_updated_at
                FROM latest
                GROUP BY location_id
            )
            SELECT o.slug, o.code, o.name, o.type::text AS type,
                   COALESCE(a.sku_count, 0)::int AS sku_count,
                   COALESCE(a.total_qty, 0)::bigint AS total_qty,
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
        items: items.map((row) => {
            const totalQty = toSafeNumber(row.total_qty);
            return { ...row, total_qty: totalQty, ...baselineBalances(totalQty) };
        }),
        total: counts[0]?.total ?? 0,
        page: query.page,
        take,
        query,
    };
};

type DetailItemRow = Omit<ResponseOutletStockDetailDTO["items"][number], BalanceKey>;
type DetailSummaryRow = Omit<ResponseOutletStockDetailDTO["summary"], "total_qty" | BalanceKey> & { total_qty: bigint };

const DETAIL_SORT: Record<QueryOutletStockDetailDTO["sortBy"], Prisma.Sql> = {
    code: Prisma.sql`f.code`,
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
        latest AS (
            SELECT DISTINCT ON (s.fg_id) s.fg_id, s.qty, s.updated_at
            FROM fg_stocks s
            JOIN finish_goods f ON f.id = s.fg_id AND f.deleted_at IS NULL
            WHERE s.location_id = ${outlet.id} AND s.period_month <= ${period}
            ORDER BY s.fg_id, s.period_month DESC
        )`;
    const conditions: Prisma.Sql[] = [Prisma.sql`TRUE`];
    if (!query.include_zero) conditions.push(Prisma.sql`l.qty > 0`);
    if (query.search) {
        const pattern = likePattern(query.search);
        conditions.push(Prisma.sql`(f.code ILIKE ${pattern} OR f.name ILIKE ${pattern})`);
    }
    const where = Prisma.join(conditions, " AND ");

    const [summaryRows, items, counts] = await Promise.all([
        prisma.$queryRaw<DetailSummaryRow[]>`
            WITH ${latest}
            SELECT COUNT(*) FILTER (WHERE qty > 0)::int AS sku_count,
                   COALESCE(SUM(qty) FILTER (WHERE qty > 0), 0)::bigint AS total_qty,
                   MAX(updated_at) AS last_updated_at
            FROM latest
        `,
        prisma.$queryRaw<DetailItemRow[]>`
            WITH ${latest}
            SELECT f.slug AS fg_slug, f.code AS fg_code, f.name AS fg_name,
                   c.name AS category_name, z.size AS size, u.name AS unit_name,
                   l.qty, l.updated_at
            FROM latest l
            JOIN finish_goods f ON f.id = l.fg_id
            LEFT JOIN finish_good_categories c ON c.id = f.category_id
            LEFT JOIN finish_good_sizes z ON z.id = f.size_id
            LEFT JOIN units u ON u.id = f.unit_id
            WHERE ${where}
            ORDER BY ${DETAIL_SORT[query.sortBy]} ${direction(query.sortOrder)}, f.code ASC
            LIMIT ${take} OFFSET ${skip}
        `,
        prisma.$queryRaw<CountRow[]>`
            WITH ${latest}
            SELECT COUNT(*)::int AS total
            FROM latest l
            JOIN finish_goods f ON f.id = l.fg_id
            WHERE ${where}
        `,
    ]);

    const summaryRow = summaryRows[0];
    const summaryTotal = summaryRow ? toSafeNumber(summaryRow.total_qty) : 0;
    return {
        outlet: { slug: outlet.slug, code: outlet.code, name: outlet.name, type: outlet.type },
        period_month: formatPeriodMonth(period),
        summary: summaryRow
            ? { ...summaryRow, total_qty: summaryTotal, ...baselineBalances(summaryTotal) }
            : { sku_count: 0, total_qty: 0, ...baselineBalances(0), last_updated_at: null },
        items: items.map((item) => ({ ...item, ...baselineBalances(item.qty) })),
        total: counts[0]?.total ?? 0,
        page: query.page,
        take,
    };
};
