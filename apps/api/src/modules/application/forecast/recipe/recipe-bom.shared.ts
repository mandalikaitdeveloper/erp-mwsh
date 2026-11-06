import type { ForecastReadDb } from "../internal/forecast.db.shared.js";
import {
  buildForecastResponse,
  buildSalesHistoryMap,
  type ForecastRow,
} from "../internal/forecast.mapper.utils.js";
import { shiftMonth } from "../internal/forecast.period.utils.js";
import { loadForecastOutletSafetyStock } from "../internal/forecast.outlet-safety-stock.shared.js";
import { loadOpeningFgStock } from "../internal/forecast.stock.shared.js";
import {
  FG_SELECT,
  FORECAST_ELIGIBLE_FG_STATUSES,
  makeZeroSalesHistory,
  type ForecastPeriod,
} from "../internal/forecast.types.shared.js";
import { allocateBomForecast, calculateBomSafety } from "../../../../lib/planning/recipe-bom.utils.js";
import type { BomAmount, BomFgProjection, BomProjectionMonth } from "../../../../lib/planning/recipe-bom.utils.js";

export type BomPeriod = { start_month: number; start_year: number; horizon: number };

export type BomFgProjectionEntry = {
  size: number | null;
  projection: BomFgProjection;
};

// BOM and RM planning count the same FG statuses as Forecast FG. NEW_LAUNCHING stays out until Prodev.
export const BOM_ELIGIBLE_FG_STATUSES = FORECAST_ELIGIBLE_FG_STATUSES;
const HISTORY_MONTHS = 4;

export const loadBomProjection = async (
  db: ForecastReadDb,
  fgIds: string[],
  period: BomPeriod,
  outletSafetyStock?: ReadonlyMap<string, number>,
  /** FG that return the gross forecast (no opening FG stock allocation); every other FG returns the net forecast. */
  grossFgIds?: ReadonlySet<string>,
): Promise<Map<string, BomFgProjectionEntry>> => {
  if (fgIds.length === 0) return new Map();

  const months: ForecastPeriod[] = Array.from({ length: period.horizon }, (_, index) =>
    shiftMonth(period.start_year, period.start_month, index));
  const historyPeriods: ForecastPeriod[] = Array.from({ length: HISTORY_MONTHS }, (_, index) =>
    shiftMonth(period.start_year, period.start_month, index - HISTORY_MONTHS));

  const fgs = await db.finishGood.findMany({
    where: {
      id: { in: fgIds },
      deleted_at: null,
      status: { in: [...BOM_ELIGIBLE_FG_STATUSES] },
    },
    select: { ...FG_SELECT, is_others: true },
  });
  if (fgs.length === 0) return new Map();

  const eligibleIds = fgs.map((fg) => fg.id);
  const windowPeriods = months.map((month) => ({ year: month.year, month: month.month }));

  const [forecasts, openingStockByFg, issuanceRows, outletSafety] = await Promise.all([
    db.forecast.findMany({
      where: {
        fg_id: { in: eligibleIds },
        OR: windowPeriods.map((month) => ({ year: month.year, month: month.month })),
      },
    }),
    loadOpeningFgStock(db, eligibleIds, period.start_month, period.start_year),
    db.fGIssuance.groupBy({
      by: ["fg_id", "year", "month"] as ["fg_id", "year", "month"],
      _sum: { qty: true },
      where: {
        fg_id: { in: eligibleIds },
        OR: historyPeriods.map((month) => ({ year: month.year, month: month.month })),
      },
    }),
    outletSafetyStock === undefined ? loadForecastOutletSafetyStock(db, period.start_year, period.start_month) : Promise.resolve(outletSafetyStock),
  ]);

  const forecastsByFg = new Map<string, ForecastRow[]>();
  for (const forecast of forecasts) {
    const rows = forecastsByFg.get(forecast.fg_id) ?? [];
    rows.push(forecast);
    forecastsByFg.set(forecast.fg_id, rows);
  }
  const historyByFg = buildSalesHistoryMap(eligibleIds, historyPeriods, issuanceRows);

  const result = new Map<string, BomFgProjectionEntry>();
  for (const fg of fgs) {
    const history = historyByFg.get(fg.id) ?? makeZeroSalesHistory(HISTORY_MONTHS);
    const projected = buildForecastResponse(
      fg,
      months,
      forecastsByFg.get(fg.id) ?? [],
      new Map(),
      history,
      openingStockByFg.get(fg.id) ?? 0,
    );
    const grossForecast = projected.monthly_data.map(month => month.gross_forecast ?? 0);
    // A stored forecast can be negative (legacy rows); clamp it like allocateStock does on the net path.
    const net = grossFgIds?.has(fg.id) ? grossForecast.map((value) => Math.max(0, value)) : allocateBomForecast(grossForecast, openingStockByFg.get(fg.id) ?? 0);
    const forecast: BomProjectionMonth[] = projected.monthly_data.map((month, index) => ({
      month: month.month,
      year: month.year,
      amount: { available: true, value: net[index] ?? 0 },
    }));
    const historyAmounts: BomProjectionMonth[] = history.map((entry) => ({
      month: entry.month,
      year: entry.year,
      amount: { available: true, value: entry.actual_sales },
    }));
    const safetyStock: BomAmount = { available: true, value: calculateBomSafety(
      history.map(entry => entry.actual_sales), Number(fg.forecast_param?.safety_percentage ?? 0), fg.is_others,
    ) };
    result.set(fg.id, {
      size: fg.size?.size ?? null,
      projection: { history: historyAmounts, forecast, safety_stock: safetyStock,
        safety_stock_outlet: { available: true, value: outletSafety.get(fg.code) ?? 0 } },
    });
  }
  return result;
};
