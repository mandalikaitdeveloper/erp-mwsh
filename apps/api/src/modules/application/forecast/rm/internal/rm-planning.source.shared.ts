import type { BomPeriod } from "../../recipe/recipe-bom.shared.js";
import { loadItemBomNeeds, type ItemBomNeed } from "../../recipe/recipe-bom.item.shared.js";
import { loadForecastSafetySettings } from "../../internal/forecast.safety-scope.shared.js";
import { shiftMonth } from "../../internal/forecast.period.utils.js";
import type { ForecastRmReadDb } from "./rm-forecast.db.shared.js";
import { fetchPlannedItems } from "./rm-planning.item-scope.shared.js";

/**
 * Need source of the item planning (docs/modules/forecast/rm-items BR4–BR7, BR18, BR22). It returns one entry per item
 * with a need source, in the item unit:
 * - FG Forecast active (FG_BOM, S3b-1): the item BOM projection, for a component of an ACTIVE FG recipe or an FG item
 *   with "Rencanakan Pembelian".
 * - FG Forecast inactive (RM_ENGINE, S3b-2): the stored `rm_forecasts` row of each planned item and month (the final
 *   value; 0 without a row). Every planned item has an entry, so a planned item without a row reads need 0.
 */
export type ItemPlanningNeed = ItemBomNeed;

export type PlanningSourceOptions = {
    /** Recommendation Sementara: the BOM reads Forecast FG Sementara (no Toko and Gudang, Top 6 safety boost). FG mode only. */
    temporaryView?: boolean;
    /** The FG Forecast mode, when the caller read the settings already (one settings read per request). */
    fgForecastActive?: boolean;
    /** RM_ENGINE only: read these planned items instead of every planned item (the detail read). */
    itemIds?: readonly string[];
};

export type RmPlanningSourcePeriod = { month: number; year: number; horizon: number };

/**
 * `horizon` is the number of months to read. The caller passes the read horizon (at least 2), so the two-month
 * comparison always has data.
 */
export const loadItemPlanningSource = async (
    db: ForecastRmReadDb,
    period: RmPlanningSourcePeriod,
    options: PlanningSourceOptions = {},
): Promise<Map<string, ItemPlanningNeed>> => {
    const bomPeriod: BomPeriod = { start_month: period.month, start_year: period.year, horizon: Math.max(period.horizon, 2) };
    const fgForecastActive = options.fgForecastActive ?? (await loadForecastSafetySettings(db)).fgForecastActive;
    if (fgForecastActive) return loadItemBomNeeds(db, bomPeriod, { temporaryView: options.temporaryView === true });
    return loadStoredEngineNeeds(db, bomPeriod, options.itemIds);
};

/** The stored RM engine need of the planned items: the item `rm_forecasts` rows only (BR3), never an old RM row. */
const loadStoredEngineNeeds = async (
    db: ForecastRmReadDb,
    period: BomPeriod,
    itemIds: readonly string[] | undefined,
): Promise<Map<string, ItemPlanningNeed>> => {
    const months = Array.from({ length: period.horizon }, (_, index) => shiftMonth(period.start_year, period.start_month, index));
    const planned = await fetchPlannedItems(db, itemIds ? { needItemIds: new Set(itemIds) } : {});
    const plannedIds = new Set(planned.map((item) => item.id));
    if (plannedIds.size === 0) return new Map();
    const rows = await db.rMForecast.findMany({
        where: { item_id: itemIds ? { in: [...itemIds] } : { not: null }, OR: months.map((month) => ({ year: month.year, month: month.month })) },
        select: { item_id: true, year: true, month: true, final_forecast: true },
    });
    const finalByKey = new Map(rows.flatMap((row) => (row.item_id === null ? [] : [[`${row.item_id}|${row.year}|${row.month}`, row.final_forecast.toNumber()] as const])));
    const result = new Map<string, ItemPlanningNeed>();
    for (const itemId of plannedIds) {
        result.set(itemId, {
            monthly: months.map((month) => ({ month: month.month, year: month.year, value: finalByKey.get(`${itemId}|${month.year}|${month.month}`) ?? 0 })),
            safety: 0,
        });
    }
    return result;
};

/** The need of one month of an item, in the item unit; 0 when the item has no entry. */
export const needOfMonth = (need: ItemPlanningNeed | undefined, index: number): number => need?.monthly[index]?.value ?? 0;
