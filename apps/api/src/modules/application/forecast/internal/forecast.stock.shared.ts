import { Prisma } from "@prisma/client";
import type { PrismaClient } from "@prisma/client";
import { monthDate } from "./forecast.period.utils.js";

/**
 * Opening Finished Goods stock for a run/read window: the latest `fg_stocks`
 * snapshot per location at or before the anchor month, summed across
 * locations. Mirrors legacy `loadOpeningFinishedGoodsStock`, which did not
 * require an exact anchor-month row.
 */
export const loadOpeningFgStock = async (
    db: Pick<PrismaClient, "$queryRaw">,
    fgIds: string[],
    month: number,
    year: number,
): Promise<Map<string, number>> => {
    if (fgIds.length === 0) return new Map();
    const rows = await db.$queryRaw<Array<{ fg_id: string; qty: number }>>`
        SELECT latest.fg_id, SUM(latest.qty)::float8 AS qty
        FROM (
            SELECT DISTINCT ON (s.fg_id, s.location_id) s.fg_id, s.qty
            FROM "fg_stocks" AS s
            WHERE s.fg_id IN (${Prisma.join(fgIds)})
              AND s.period_month <= ${monthDate(year, month)}
            ORDER BY s.fg_id, s.location_id, s.period_month DESC
        ) AS latest
        GROUP BY latest.fg_id
    `;
    return new Map(
        rows.map((row) => [row.fg_id, Math.max(0, Number(row.qty))]),
    );
};
