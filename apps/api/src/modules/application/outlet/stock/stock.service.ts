import { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { GetPagination } from "../../../../lib/utils/pagination.js";
import type { PaginatedResponse } from "../../../../types/index.js";
import type { QueryOutletStockDTO, ResponseOutletStockDTO } from "./stock.schema.js";
import { likePattern, resolvePeriodMonth } from "./stock.utils.js";

// SUM over Int qty can exceed int4, so Postgres returns bigint (Prisma: BigInt).
type SummaryRow = Omit<ResponseOutletStockDTO, "total_qty"> & { total_qty: bigint };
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
        items: items.map((row) => ({ ...row, total_qty: toSafeNumber(row.total_qty) })),
        total: counts[0]?.total ?? 0,
        page: query.page,
        take,
        query,
    };
};
