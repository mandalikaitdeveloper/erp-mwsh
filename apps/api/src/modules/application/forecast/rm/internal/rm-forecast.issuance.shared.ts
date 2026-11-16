import type { PrismaClient } from "@prisma/client";
import type { ForecastRmPeriod } from "./rm-forecast.types.shared.js";

export type DirectIssuanceDb = Pick<PrismaClient, "itemIssuance">;

// An item's own issuance, summed over every channel (`item_issuances`, IM8). Others RM have no
// recipe, so their usage is this issuance; an item with the FG role adds its own sales to the usage
// the recipes of other FG give it (flow.md#rm-planning). Output keys use the same `rm_id|year|month`
// shape as fetchBomSalesMap so the sources merge into one usage map.
export const fetchDirectIssuanceMap = async (
    db: DirectIssuanceDb,
    rmIds: string[],
    periods: ForecastRmPeriod[],
): Promise<Map<string, number>> => {
    const map = new Map<string, number>();
    if (rmIds.length === 0 || periods.length === 0) return map;

    const rows = await db.itemIssuance.groupBy({
        by: ["item_id", "year", "month"] as ["item_id", "year", "month"],
        _sum: { qty: true },
        where: {
            item_id: { in: rmIds },
            OR: periods.map((period) => ({
                year: period.year,
                month: period.month,
            })),
        },
    });
    for (const row of rows) {
        map.set(`${row.item_id}|${row.year}|${row.month}`, Number(row._sum.qty ?? 0));
    }
    return map;
};
