import type { BomPeriod } from "../../recipe/recipe-bom.shared.js";
import { loadItemBomNeeds, type ItemBomNeed } from "../../recipe/recipe-bom.item.shared.js";
import type { ForecastRmReadDb } from "./rm-forecast.db.shared.js";

/**
 * Need source of the item planning (S3b-1, docs/modules/forecast/rm-items BR4–BR7, BR18): the item BOM projection with
 * FG Forecast active. It returns one entry per item with a need source (a component of an ACTIVE FG recipe, or an FG
 * item with "Rencanakan Pembelian"). With FG Forecast inactive the map is empty; the RM engine source is S3b-2.
 */
export type ItemPlanningNeed = ItemBomNeed;

export type PlanningSourceOptions = {
    /** Recommendation Sementara: the BOM reads Forecast FG Sementara (no Toko and Gudang, Top 6 safety boost). */
    temporaryView?: boolean;
};

export type RmPlanningSourcePeriod = { month: number; year: number; horizon: number };

/**
 * `horizon` is the number of months to read. The caller passes the read horizon (at least 2), so the two-month
 * comparison always has data.
 */
export const loadItemPlanningSource = (
    db: ForecastRmReadDb,
    period: RmPlanningSourcePeriod,
    options: PlanningSourceOptions = {},
): Promise<Map<string, ItemPlanningNeed>> => {
    const bomPeriod: BomPeriod = { start_month: period.month, start_year: period.year, horizon: Math.max(period.horizon, 2) };
    return loadItemBomNeeds(db, bomPeriod, { temporaryView: options.temporaryView === true });
};

/** The need of one month of an item, in the item unit; 0 when the item has no entry. */
export const needOfMonth = (need: ItemPlanningNeed | undefined, index: number): number => need?.monthly[index]?.value ?? 0;
