import { env } from "../../../../config/env.js";
import { readPeriodSnapshot } from "../../../../lib/outlet-json-storage.js";
import { sumOutletSafetyStockMonthly } from "../../../../lib/outlet-safety-stock.js";
import { shiftMonth } from "./forecast.period.utils.js";
import type { ForecastReadDb } from "./forecast.db.shared.js";

// Mirrors forecast_settings.sales_history_months @default(3).
const DEFAULT_SALES_HISTORY_MONTHS = 3;
// Mirrors forecast_settings.outlet_service_level @default(80).
const DEFAULT_OUTLET_SERVICE_LEVEL = 80;

/**
 * Live display only: monthly Outlet Sales over the same window as Sales History
 * (`sales_history_months` months ending at M−1), all valid outlets, Z from
 * `forecast_settings.outlet_service_level`.
 * Months without a Sales file are skipped (not counted as zero); when no month
 * has a file the map is empty, and a single month yields 0 (no variance).
 */
export const loadForecastOutletSafetyStock = async (
    db: Pick<ForecastReadDb, "outlet" | "forecastSetting">,
    year: number,
    month: number,
): Promise<Map<string, number>> => {
    // Deployments without Outlet JSON keep their existing Forecast behavior.
    if (!(process.env.OUTLET_JSON_STORAGE_DIR ?? env.OUTLET_JSON_STORAGE_DIR).trim()) return new Map();
    const setting = await db.forecastSetting.findUnique({ where: { id: 1 }, select: { sales_history_months: true, outlet_service_level: true } });
    const months = setting?.sales_history_months ?? DEFAULT_SALES_HISTORY_MONTHS;
    const serviceLevel = setting ? Number(setting.outlet_service_level) : DEFAULT_OUTLET_SERVICE_LEVEL;
    const periods = Array.from({ length: months }, (_, i) => shiftMonth(year, month, -(months - i)));
    const snapshots = await Promise.all(periods.map((period) => readPeriodSnapshot("SALES", period.year, period.month)));
    const monthlyRows = snapshots.flatMap((snapshot) => (snapshot ? [snapshot.rows] : []));
    if (monthlyRows.length === 0) return new Map();
    const codes = [...new Set(monthlyRows.flatMap((rows) => rows.map((row) => row.outlet_code)))];
    const validOutlets = new Set<string>();
    for (let offset = 0; offset < codes.length; offset += 1000) {
        const outlets = await db.outlet.findMany({
            where: { code: { in: codes.slice(offset, offset + 1000) }, deleted_at: null },
            select: { code: true },
        });
        for (const outlet of outlets) validOutlets.add(outlet.code);
    }
    // Only codes belonging to the selected Forecast FGs are projected by callers.
    return sumOutletSafetyStockMonthly(monthlyRows, validOutlets,
        new Set(monthlyRows.flatMap((rows) => rows.map((row) => row.product_code))), serviceLevel);
};
