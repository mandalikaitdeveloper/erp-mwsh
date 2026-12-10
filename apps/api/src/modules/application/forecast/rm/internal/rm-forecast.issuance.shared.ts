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
