import { env } from "../../../../config/env.js";
import { loadOutletSalesWindow } from "../../../../lib/outlet-sales-window.js";
import { sumOutletSafetyStock } from "../../../../lib/outlet-safety-stock.js";
import { shiftMonth } from "./forecast.period.utils.js";
import type { ForecastReadDb } from "./forecast.db.shared.js";

// Mirrors forecast_settings.outlet_service_level @default(80).
export const DEFAULT_OUTLET_SERVICE_LEVEL = 80;

/**
 * Live display only: weekly Outlet Sales of M−1 (Monday–Sunday weeks owned by that month),
 * all valid outlets, Z from the service level (the settings read of the safety context passes it; absent → this
 * function reads `forecast_settings.outlet_service_level` itself, until T10 makes it required). Per outlet × product:
 * ROUND(sample SD of weekly totals × Z), summed over outlets (same as the Outlet Safety Stock
 * spreadsheet). No Sales file for M−1 → empty map.
 */
export const loadForecastOutletSafetyStock = async (
    db: Pick<ForecastReadDb, "outlet" | "forecastSetting">,
    year: number,
    month: number,
    outletServiceLevel?: number,
): Promise<Map<string, number>> => {
    // Deployments without Outlet JSON keep their existing Forecast behavior.
    if (!(process.env.OUTLET_JSON_STORAGE_DIR ?? env.OUTLET_JSON_STORAGE_DIR).trim()) return new Map();
    const serviceLevel = outletServiceLevel ?? await (async () => {
        const setting = await db.forecastSetting.findUnique({ where: { id: 1 }, select: { outlet_service_level: true } });
        return setting ? Number(setting.outlet_service_level) : DEFAULT_OUTLET_SERVICE_LEVEL;
    })();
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
    // Only codes belonging to the selected Forecast FGs are projected by callers.
    return sumOutletSafetyStock(window.weeks, window.rows, validOutlets,
        new Set(window.rows.map(row => row.product_code)), serviceLevel);
};
