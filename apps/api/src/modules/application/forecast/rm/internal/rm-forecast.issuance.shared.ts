import type { PrismaClient } from "@prisma/client";
import type { ForecastRmPeriod } from "./rm-forecast.types.shared.js";

export type ItemIssuanceDb = Pick<PrismaClient, "itemIssuance">;

// Item issuance of the planned items (S3b-2 BR23, BR24): the quantity of every channel summed per
// `item_id|year|month`. A month without a row has no entry. One statement for any number of items (D09).
export const fetchItemIssuanceMap = async (
    db: ItemIssuanceDb,
    itemIds: string[],
    periods: ForecastRmPeriod[],
): Promise<Map<string, number>> => {
    const map = new Map<string, number>();
    if (itemIds.length === 0 || periods.length === 0) return map;

    const rows = await db.itemIssuance.groupBy({
        by: ["item_id", "year", "month"] as ["item_id", "year", "month"],
        _sum: { qty: true },
        where: {
            item_id: { in: itemIds },
            OR: periods.map((period) => ({ year: period.year, month: period.month })),
        },
    });
    for (const row of rows) {
        map.set(`${row.item_id}|${row.year}|${row.month}`, Number(row._sum.qty ?? 0));
    }
    return map;
};
