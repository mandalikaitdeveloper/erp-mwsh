import { env } from "../../../../config/env.js";
import { loadOutletSalesWindow } from "../../../../lib/outlet-sales-window.js";
import { sumOutletSafetyStock } from "../../../../lib/outlet-safety-stock.js";
import { shiftMonth } from "./forecast.period.utils.js";
import type { ForecastReadDb } from "./forecast.db.shared.js";

// Mirrors forecast_settings.outlet_service_level @default(80).
export const DEFAULT_OUTLET_SERVICE_LEVEL = 80;

/**
 * Weekly Outlet Sales of M−1 as Safety Stock Toko by outlet sales code. `wanted` limits the projected codes
 * (undefined = every code of the file, the legacy FG behavior).
 */
const loadOutletSafetyStockByCode = async (
    db: Pick<ForecastReadDb, "outlet">,
    year: number,
    month: number,
    serviceLevel: number,
    wanted: ReadonlySet<string> | undefined,
): Promise<Map<string, number>> => {
    // Deployments without Outlet JSON keep their existing Forecast behavior.
    if (!(process.env.OUTLET_JSON_STORAGE_DIR ?? env.OUTLET_JSON_STORAGE_DIR).trim()) return new Map();
    const period = shiftMonth(year, month, -1);
    const window = await loadOutletSalesWindow(period);
    if (!window) return new Map();
    const codes = [...new Set(window.rows.map(row => row.outlet_code))];
    const validOutlets = new Set<string>();
    for (let offset = 0; offset < codes.length; offset += 1000) {
        const outlets = await db.outlet.findMany({
            where: { code: { in: codes.slice(offset, offset + 1000) }, deleted_at: null },
            select: { code: true },
        });
        for (const outlet of outlets) validOutlets.add(outlet.code);
    }
    const productCodes = new Set(window.rows.map(row => row.product_code).filter(code => !wanted || wanted.has(code)));
    return sumOutletSafetyStock(window.weeks, window.rows, validOutlets, productCodes, serviceLevel);
};

/**
 * Live display only: weekly Outlet Sales of M−1 (Monday–Sunday weeks owned by that month),
 * all valid outlets, Z from the service level (the caller passes the one of its single settings read). Per outlet × product:
 * ROUND(sample SD of weekly totals × Z), summed over outlets (same as the Outlet Safety Stock
 * spreadsheet). No Sales file for M−1 → empty map.
 */
export const loadForecastOutletSafetyStock = (
    db: Pick<ForecastReadDb, "outlet">,
    year: number,
    month: number,
    serviceLevel: number,
): Promise<Map<string, number>> => loadOutletSafetyStockByCode(db, year, month, serviceLevel, undefined);

/**
 * FG item variant (S8 BR9, AC13): the outlet sales code is matched to the item SKU by exact text. The map is keyed by SKU
 * and holds only the SKUs given; an item whose SKU has no outlet sales code reads 0 from the caller.
 */
export const loadForecastItemOutletSafetyStock = (
    db: Pick<ForecastReadDb, "outlet">,
    year: number,
    month: number,
    serviceLevel: number,
    skus: readonly string[],
): Promise<Map<string, number>> => loadOutletSafetyStockByCode(db, year, month, serviceLevel, new Set(skus));
