import type { PrismaClient } from "@prisma/client";
import type { ForecastRmPeriod } from "./rm-forecast.types.shared.js";

export type DirectIssuanceDb = Pick<PrismaClient, "rMIssuance">;

// Others RM have no recipe: their usage is the RM issuance itself, summed over
// every channel. Output keys use the same `rm_id|year|month` shape as
// fetchBomSalesMap so both sources merge into one usage map.
export const fetchDirectIssuanceMap = async (
    db: DirectIssuanceDb,
    rmIds: string[],
    periods: ForecastRmPeriod[],
): Promise<Map<string, number>> => {
    const map = new Map<string, number>();
    if (rmIds.length === 0 || periods.length === 0) return map;

    const rows = await db.rMIssuance.groupBy({
        by: ["rm_id", "year", "month"] as ["rm_id", "year", "month"],
        _sum: { qty: true },
        where: {
            rm_id: { in: rmIds },
            OR: periods.map((period) => ({
                year: period.year,
                month: period.month,
            })),
        },
    });
    for (const row of rows) {
        map.set(`${row.rm_id}|${row.year}|${row.month}`, Number(row._sum.qty ?? 0));
    }
    return map;
};
