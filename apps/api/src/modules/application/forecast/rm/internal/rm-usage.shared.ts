import type { PrismaClient } from "@prisma/client";
import type { ForecastRmPeriod } from "./rm-forecast.types.shared.js";
import { fetchItemBomUsageMap, type ItemBomUsageDb } from "./rm-forecast.bom.shared.js";
import { fetchItemIssuanceMap } from "./rm-forecast.issuance.shared.js";

// One RM in one month: the RM Issuance part and the BOM part (BR8). The parts stay apart for the
// Riwayat Pemakaian tooltip; the usage total is their sum.
export type RmUsageParts = { rm_issuance: number; bom_usage: number };

export const rmUsageTotal = (parts: RmUsageParts | undefined): number =>
    parts ? parts.rm_issuance + parts.bom_usage : 0;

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
