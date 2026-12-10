import type { PrismaClient } from "@prisma/client";
import type { ForecastRmPeriod } from "./rm-forecast.types.shared.js";
import { fetchBomSalesMap, fetchItemBomUsageMap, type ItemBomUsageDb } from "./rm-forecast.bom.shared.js";
import { fetchDirectIssuanceMap, fetchItemIssuanceMap } from "./rm-forecast.issuance.shared.js";
import { FORECAST_ELIGIBLE_FG_STATUSES } from "../../internal/forecast.types.shared.js";

export type RmUsageDb = Pick<PrismaClient, "fGRecipeItem" | "fGIssuance" | "rMIssuance">;

// One RM in one month: the RM Issuance part and the BOM part (BR8). The parts stay apart for the
// Riwayat Pemakaian tooltip; the usage total is their sum.
export type RmUsageParts = { rm_issuance: number; bom_usage: number };

export const rmUsageTotal = (parts: RmUsageParts | undefined): number =>
    parts ? parts.rm_issuance + parts.bom_usage : 0;

// Which usage parts an RM reads (BR8, BR11). BOM_ONLY: FG Forecast is active. RM_ISSUANCE_AND_BOM:
// FG Forecast is inactive. BOM usage always applies; RM Issuance applies only in the second case.
export type RmUsageSource = "BOM_ONLY" | "RM_ISSUANCE_AND_BOM";

// Maps the FG Forecast mode, read once per request, to its usage source.
export const rmUsageSourceOf = (fgForecastActive: boolean): RmUsageSource =>
    fgForecastActive ? "BOM_ONLY" : "RM_ISSUANCE_AND_BOM";

// One usage source for every RM (BR8, BR11). The caller passes the source it derived from the mode it read
// once for the whole request.
export const resolveRmUsageMap = async (
    db: RmUsageDb,
    rmIds: string[],
    periods: ForecastRmPeriod[],
    source: RmUsageSource,
): Promise<Map<string, RmUsageParts>> => {
    const [bomMap, issuanceMap] = await Promise.all([
        fetchBomSalesMap(db, rmIds, periods),
        source === "BOM_ONLY" ? new Map<string, number>() : fetchDirectIssuanceMap(db, rmIds, periods),
    ]);
    const result = new Map<string, RmUsageParts>();
    for (const rmId of rmIds) {
        for (const period of periods) {
            const key = `${rmId}|${period.year}|${period.month}`;
            result.set(key, {
                rm_issuance: issuanceMap.get(key) ?? 0,
                bom_usage: bomMap.get(key) ?? 0,
            });
        }
    }
    return result;
};

// RM with a recipe line in an ACTIVE or FAVOURITE, non-deleted FG (the BOM-eligible recipe of BR11).
export const fetchBomEligibleRmIds = async (
    db: Pick<PrismaClient, "fGRecipeItem">,
    rmIds: string[],
): Promise<Set<string>> => {
    if (rmIds.length === 0) return new Set();
    const items = await db.fGRecipeItem.findMany({
        where: {
            rm_id: { in: rmIds },
            recipe: { fg: { deleted_at: null, status: { in: [...FORECAST_ELIGIBLE_FG_STATUSES] } } },
        },
        select: { rm_id: true },
    });
    return new Set(items.map((item) => item.rm_id));
};

export type ItemUsageDb = ItemBomUsageDb & Pick<PrismaClient, "item">;

// One planned item in one month: its own item issuance and its usage as a recipe component (S3b-2 BR23, BR24).
// The parts stay apart for the usage history tooltip; the usage total is their sum.
export type ItemUsageParts = { issuance: number; component_usage: number };

export const itemUsageTotal = (parts: ItemUsageParts | undefined): number =>
    parts ? parts.issuance + parts.component_usage : 0;

// Usage per planned item and month, keyed `item_id|year|month` (issuance-mode BR8 on items). A planned item is an
// RM item, or an FG item with "Rencanakan Pembelian", not in Trash (BR22). Every planned item has an entry for
// every period; an item outside the plan has none. The RM issuance part reads the item issuance of every
// channel (BR23, BR24); the component part reads the FG item issuance × the item recipe (BR23).
export const loadItemUsageMap = async (
    db: ItemUsageDb,
    itemIds: string[],
    periods: ForecastRmPeriod[],
): Promise<Map<string, ItemUsageParts>> => {
    const result = new Map<string, ItemUsageParts>();
    if (itemIds.length === 0 || periods.length === 0) return result;

    const planned = await db.item.findMany({
        where: {
            id: { in: itemIds },
            deleted_at: null,
            OR: [{ type: "RM" }, { type: "FG", plan_purchase: true }],
        },
        select: { id: true },
    });
    const plannedIds = planned.map((item) => item.id);
    const [issuanceMap, componentMap] = await Promise.all([
        fetchItemIssuanceMap(db, plannedIds, periods),
        fetchItemBomUsageMap(db, plannedIds, periods),
    ]);
    for (const itemId of plannedIds) {
        for (const period of periods) {
            const key = `${itemId}|${period.year}|${period.month}`;
            result.set(key, { issuance: issuanceMap.get(key) ?? 0, component_usage: componentMap.get(key) ?? 0 });
        }
    }
    return result;
};
