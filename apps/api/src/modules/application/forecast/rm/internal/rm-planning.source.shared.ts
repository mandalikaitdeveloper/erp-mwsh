import type { Prisma } from "@prisma/client";
import {
    BOM_ELIGIBLE_FG_STATUSES,
    loadBomProjection,
    type BomFgProjectionEntry,
} from "../../recipe/recipe-bom.shared.js";
import {
    accumulateBomAllocation,
    convertFgAllocation,
    createBomTotals,
    type BomLine,
    type BomTotals,
} from "../../recipe/recipe-bom.utils.js";
import { shiftMonth } from "../../internal/forecast.period.utils.js";
import type { ForecastRmReadDb } from "./rm-forecast.db.shared.js";

export type RmPlanningSourcePeriod = { month: number; year: number; horizon: number };

export type RmPlanningSourceEntry = {
    /** Per-month material demand (Decimal, floored per recipe line, then summed). */
    monthly: Prisma.Decimal[];
    /** Material safety stock derived from the FG actual-sales safety. */
    safety: Prisma.Decimal;
    outletSafety: Prisma.Decimal;
};

type GroupedRecipeLine = { fg_id: string; rm_id: string; lines: BomLine[] };

/**
 * Active-mode material demand: derive RM need from FG production requirements
 * using the same Recipes projection/allocation/conversion semantics. Never
 * recomputes FG allocation or Safety — reuses `loadBomProjection` and the
 * recipe conversion helpers.
 */
export const loadRmPlanningSource = async (
    db: ForecastRmReadDb,
    rmIds: string[],
    period: RmPlanningSourcePeriod,
    outletSafetyStock?: ReadonlyMap<string, number>,
): Promise<Map<string, RmPlanningSourceEntry>> => {
    const result = new Map<string, RmPlanningSourceEntry>();
    if (rmIds.length === 0) return result;

    const recipeItems = await db.fGRecipeItem.findMany({
        where: {
            rm_id: { in: rmIds },
            recipe: {
                fg: {
                    deleted_at: null,
                    status: { in: [...BOM_ELIGIBLE_FG_STATUSES] },
                },
            },
        },
        select: { fg_id: true, rm_id: true, quantity: true, use_size_calc: true },
    });
    if (recipeItems.length === 0) return result;

    const groups = new Map<string, GroupedRecipeLine>();
    for (const item of recipeItems) {
        const groupKey = `${item.fg_id}|${item.rm_id}`;
        const group =
            groups.get(groupKey) ?? { fg_id: item.fg_id, rm_id: item.rm_id, lines: [] };
        group.lines.push({
            quantity: item.quantity.toString(),
            use_size_calc: item.use_size_calc,
        });
        groups.set(groupKey, group);
    }

    const readHorizon = Math.max(period.horizon, 2);
    const fgIds = [...new Set(recipeItems.map((item) => item.fg_id))];
    const projection = await loadBomProjection(db, fgIds, {
        start_month: period.month,
        start_year: period.year,
        horizon: readHorizon,
    }, outletSafetyStock);

    const monthlyPeriods = Array.from({ length: readHorizon }, (_, index) =>
        shiftMonth(period.year, period.month, index),
    );
    const totalsByRm = new Map<string, BomTotals>();

    for (const group of groups.values()) {
        const entry: BomFgProjectionEntry | undefined = projection.get(group.fg_id);
        if (!entry) continue;
        const allocation = convertFgAllocation(group.lines, entry.projection, entry.size);
        const totals = totalsByRm.get(group.rm_id) ?? createBomTotals([], monthlyPeriods);
        accumulateBomAllocation(totals, group.fg_id, allocation);
        totalsByRm.set(group.rm_id, totals);
    }

    for (const [rmId, totals] of totalsByRm) {
        result.set(rmId, {
            monthly: totals.monthly.map((month) => month.known),
            safety: totals.safety_stock.known,
            outletSafety: totals.safety_stock_outlet.known,
        });
    }
    return result;
};
