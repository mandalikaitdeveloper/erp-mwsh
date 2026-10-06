import type { ForecastReadDb } from "../internal/forecast.db.shared.js";
import {
  buildForecastResponse,
  buildSalesHistoryMap,
  type ForecastRow,
  type SafetyStockRow,
} from "../internal/forecast.mapper.utils.js";
import { shiftMonth } from "../internal/forecast.period.utils.js";
import { loadOpeningFgStock } from "../internal/forecast.stock.shared.js";
import {
  FG_SELECT,
  FORECAST_ELIGIBLE_FG_STATUSES,
  makeZeroSalesHistory,
  type ForecastPeriod,
} from "../internal/forecast.types.shared.js";
import type { BomAmount, BomFgProjection, BomProjectionMonth } from "./recipe-bom.utils.js";

export type BomPeriod = { start_month: number; start_year: number; horizon: number };

export type BomFgProjectionEntry = {
  size: number | null;
  projection: BomFgProjection;
};

const HISTORY_MONTHS = 4;

export const loadBomProjection = async (
  db: ForecastReadDb,
  fgIds: string[],
  period: BomPeriod,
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
      status: { in: [...FORECAST_ELIGIBLE_FG_STATUSES] },
    },
    select: { ...FG_SELECT },
  });
  if (fgs.length === 0) return new Map();

  const eligibleIds = fgs.map((fg) => fg.id);
  const windowPeriods = months.map((month) => ({ year: month.year, month: month.month }));

  const [forecasts, safetyStocks, openingStockByFg, issuanceRows] = await Promise.all([
    db.forecast.findMany({
      where: {
        fg_id: { in: eligibleIds },
        OR: windowPeriods.map((month) => ({ year: month.year, month: month.month })),
      },
    }),
    db.fGSafetyStock.findMany({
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
  ]);

  const forecastsByFg = new Map<string, ForecastRow[]>();
  for (const forecast of forecasts) {
    const rows = forecastsByFg.get(forecast.fg_id) ?? [];
    rows.push(forecast);
    forecastsByFg.set(forecast.fg_id, rows);
  }
  const safetyByFg = new Map<string, Map<string, SafetyStockRow>>();
  for (const safety of safetyStocks) {
    const rows = safetyByFg.get(safety.fg_id) ?? new Map<string, SafetyStockRow>();
    rows.set(`${safety.month}|${safety.year}`, safety);
    safetyByFg.set(safety.fg_id, rows);
  }
  const historyByFg = buildSalesHistoryMap(eligibleIds, historyPeriods, issuanceRows);

  const result = new Map<string, BomFgProjectionEntry>();
  for (const fg of fgs) {
    const history = historyByFg.get(fg.id) ?? makeZeroSalesHistory(HISTORY_MONTHS);
    const projected = buildForecastResponse(
      fg,
      months,
      forecastsByFg.get(fg.id) ?? [],
      safetyByFg.get(fg.id) ?? new Map(),
      history,
      openingStockByFg.get(fg.id) ?? 0,
    );
    const forecast: BomProjectionMonth[] = projected.monthly_data.map((month) => ({
      month: month.month,
      year: month.year,
      amount: month.status === null
        ? { available: false, value: null }
        : { available: true, value: month.final_forecast ?? 0 },
    }));
    const historyAmounts: BomProjectionMonth[] = history.map((entry) => ({
      month: entry.month,
      year: entry.year,
      amount: { available: true, value: entry.actual_sales },
    }));
    const safetyStock: BomAmount = projected.safety_stock_summary
      ? { available: true, value: projected.safety_stock }
      : { available: false, value: null };
    result.set(fg.id, {
      size: fg.size?.size ?? null,
      projection: { history: historyAmounts, forecast, safety_stock: safetyStock },
    });
  }
  return result;
};
