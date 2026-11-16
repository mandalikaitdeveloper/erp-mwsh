import type { PrismaClient } from "@prisma/client";
import type { ForecastRmPeriod } from "./rm-forecast.types.shared.js";
import { BOM_ELIGIBLE_FG_STATUSES } from "../../recipe/recipe-bom.shared.js";

export type BomExplodeDb = Pick<PrismaClient, "fGRecipeItem" | "itemIssuance" | "item">;

// Usage of an RM item from FG sales (flow.md#rm-planning, "Usage history"): the actual issuance of
// every FG item whose recipe holds the RM, exploded through the recipe (BOM), plus the item's own
// issuance when it also has the FG role (a dual-role item sells itself). A recipe line of an item on
// itself (IM14) adds nothing, so no sale counts twice. Output map keys use the same
// `rm_id|year|month` shape as the direct issuance map; the engine's rawHistory and the read-only
// "Riwayat Pemakaian" / safety avg columns all read from here.
export const fetchBomSalesMap = async (
    db: BomExplodeDb,
    rmIds: string[],
    periods: ForecastRmPeriod[],
): Promise<Map<string, number>> => {
    const map = new Map<string, number>();
    if (rmIds.length === 0 || periods.length === 0) return map;
    const periodFilter = periods.map((period) => ({ year: period.year, month: period.month }));

    const [storedItems, ownFgRoles] = await Promise.all([
        db.fGRecipeItem.findMany({
            where: {
                rm_id: { in: rmIds },
                recipe: { fg: { removed_at: null, item: { deleted_at: null, status: { in: [...BOM_ELIGIBLE_FG_STATUSES] } } } },
            },
            select: {
                rm_id: true,
                fg_id: true,
                quantity: true,
                use_size_calc: true,
                recipe: { select: { fg: { select: { size: { select: { size: true } } } } } },
            },
        }),
        db.item.findMany({
            where: { id: { in: rmIds }, deleted_at: null, fg_detail: { is: { removed_at: null } } },
            select: { id: true },
        }),
    ]);
    const recipeItems = storedItems.filter((item) => item.fg_id !== item.rm_id);
    const ownIds = ownFgRoles.map((row) => row.id);
    if (recipeItems.length === 0 && ownIds.length === 0) return map;

    const fgIds = [...new Set([...recipeItems.map((item) => item.fg_id), ...ownIds])];
    const issuanceRows = await db.itemIssuance.groupBy({
        by: ["item_id", "year", "month"] as ["item_id", "year", "month"],
        _sum: { qty: true },
        where: { item_id: { in: fgIds }, OR: periodFilter },
    });
    const issuanceByItemPeriod = new Map<string, number>();
    for (const row of issuanceRows) {
        issuanceByItemPeriod.set(`${row.item_id}|${row.year}|${row.month}`, Number(row._sum.qty ?? 0));
    }

    for (const period of periods) {
        for (const item of recipeItems) {
            const fgQty = issuanceByItemPeriod.get(`${item.fg_id}|${period.year}|${period.month}`) ?? 0;
            if (fgQty <= 0) continue;
            const sizeMultiplier = item.use_size_calc ? (item.recipe.fg.size?.size ?? 1) : 1;
            const rmQty = fgQty * Number(item.quantity) * sizeMultiplier;
            const key = `${item.rm_id}|${period.year}|${period.month}`;
            map.set(key, (map.get(key) ?? 0) + rmQty);
        }
        // The item's own sales: line multiplier 1 (no recipe line, IM14).
        for (const id of ownIds) {
            const own = issuanceByItemPeriod.get(`${id}|${period.year}|${period.month}`) ?? 0;
            if (own <= 0) continue;
            const key = `${id}|${period.year}|${period.month}`;
            map.set(key, (map.get(key) ?? 0) + own);
        }
    }
    return map;
};
