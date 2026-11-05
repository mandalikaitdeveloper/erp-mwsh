import type { PrismaClient } from "@prisma/client";
import type { ForecastRmPeriod } from "./rm-forecast.types.shared.js";
import { FORECAST_ELIGIBLE_FG_STATUSES } from "../../internal/forecast.types.shared.js";

export type BomExplodeDb = Pick<PrismaClient, "fGRecipeItem" | "fGIssuance">;

// Explodes actual FG issuance through the recipe (BOM) so that RM demand is
// derived from what FGs actually consumed. Output map keys use the same
// `rm_id|year|month` shape as RMIssuance.groupBy, only the source differs —
// the engine's rawHistory and the read-only "Riwayat Pemakaian" / safety avg
// columns all read from here.
export const fetchBomSalesMap = async (
    db: BomExplodeDb,
    rmIds: string[],
    periods: ForecastRmPeriod[],
): Promise<Map<string, number>> => {
    const map = new Map<string, number>();
    if (rmIds.length === 0 || periods.length === 0) return map;

    const recipeItems = await db.fGRecipeItem.findMany({
        where: {
            rm_id: { in: rmIds },
            recipe: { fg: { deleted_at: null, status: { in: [...FORECAST_ELIGIBLE_FG_STATUSES] } } },
        },
        select: {
            rm_id: true,
            fg_id: true,
            quantity: true,
            use_size_calc: true,
            recipe: { select: { fg: { select: { size: { select: { size: true } } } } } },
        },
    });
    if (recipeItems.length === 0) return map;

    const fgIds = [...new Set(recipeItems.map((item) => item.fg_id))];
    const issuanceRows = await db.fGIssuance.groupBy({
        by: ["fg_id", "year", "month"] as ["fg_id", "year", "month"],
        _sum: { qty: true },
        where: {
            fg_id: { in: fgIds },
            OR: periods.map((period) => ({
                year: period.year,
                month: period.month,
            })),
        },
    });
    const issuanceByFgPeriod = new Map<string, number>();
    for (const row of issuanceRows) {
        issuanceByFgPeriod.set(`${row.fg_id}|${row.year}|${row.month}`, Number(row._sum.qty ?? 0));
    }

    for (const period of periods) {
        for (const item of recipeItems) {
            const fgQty = issuanceByFgPeriod.get(`${item.fg_id}|${period.year}|${period.month}`) ?? 0;
            if (fgQty <= 0) continue;
            const sizeMultiplier = item.use_size_calc ? (item.recipe.fg.size?.size ?? 1) : 1;
            const rmQty = fgQty * Number(item.quantity) * sizeMultiplier;
            const key = `${item.rm_id}|${period.year}|${period.month}`;
            map.set(key, (map.get(key) ?? 0) + rmQty);
        }
    }
    return map;
};
