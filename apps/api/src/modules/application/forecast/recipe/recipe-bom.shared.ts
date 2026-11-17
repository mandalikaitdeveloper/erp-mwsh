import type { ForecastReadDb } from "../internal/forecast.db.shared.js";
import {
  buildForecastResponse,
  buildSalesHistoryMap,
  NO_SAFETY_ADDITION,
  resolveFgSafetyAddition,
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
  /** Source and window of `projection.safety_stock` on this read; the screens build their help text from it. */
  safety: Pick<BomSafetyMode, "source" | "windowMonths">;
  /**
   * Only for an FG in `pairedGrossFgIds` (paired-fg-stock PS4a): the gross forecast clamped at 0, from the same
   * projection as `projection.forecast`, so both carry the same safety addition and share `projection.safety_stock`.
   */
  grossForecast?: BomProjectionMonth[];
};

/** Source of the BOM safety line, chosen by `forecast_settings.fg_forecast_active`. */
export type BomSafetyMode = {
  /** FORECAST: FC Safety of Forecast FG. AVG_SALES: mean issuance of `windowMonths` × FG safety percentage. */
  source: "FORECAST" | "AVG_SALES";
  windowMonths: number;
  warehousePercentage: number;
};

const DEFAULT_SAFETY_WINDOW_MONTHS = 4;

export const loadBomSafetyMode = async (db: Pick<ForecastReadDb, "forecastSetting">): Promise<BomSafetyMode> => {
  const setting = await db.forecastSetting.findUnique({
    where: { id: 1 },
    select: { fg_forecast_active: true, safety_window_months: true, warehouse_safety_stock_percentage: true },
  });
  return {
    source: (setting?.fg_forecast_active ?? true) ? "FORECAST" : "AVG_SALES",
    windowMonths: setting?.safety_window_months ?? DEFAULT_SAFETY_WINDOW_MONTHS,
    warehousePercentage: setting?.warehouse_safety_stock_percentage ?? 0,
  };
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
  /** PS1 FG (paired-fg-stock PS4a): they keep the net forecast and also return `grossForecast`. */
  pairedGrossFgIds?: ReadonlySet<string>,
): Promise<Map<string, BomFgProjectionEntry>> => {
  if (fgIds.length === 0) return new Map();

  const months: ForecastPeriod[] = Array.from({ length: period.horizon }, (_, index) =>
    shiftMonth(period.start_year, period.start_month, index));
  const mode = await loadBomSafetyMode(db);
  // The response shows HISTORY_MONTHS; the AVG_SALES safety can need a longer issuance window.
  const issuanceMonths = mode.source === "AVG_SALES" ? Math.max(HISTORY_MONTHS, mode.windowMonths) : HISTORY_MONTHS;
  const historyPeriods: ForecastPeriod[] = Array.from({ length: issuanceMonths }, (_, index) =>
    shiftMonth(period.start_year, period.start_month, index - issuanceMonths));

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

  const [forecasts, openingStockByFg, issuanceRows, outletSafety, safetyRows] = await Promise.all([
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
    mode.source === "FORECAST"
      ? db.fGSafetyStock.findMany({
          where: { fg_id: { in: eligibleIds }, month: period.start_month, year: period.start_year },
          select: { fg_id: true, safety_stock_quantity: true },
        })
      : Promise.resolve([]),
  ]);
  const fcSafetyByFg = new Map(safetyRows.map((row) => [row.fg_id, Number(row.safety_stock_quantity)]));

  const forecastsByFg = new Map<string, ForecastRow[]>();
  for (const forecast of forecasts) {
    const rows = forecastsByFg.get(forecast.fg_id) ?? [];
    rows.push(forecast);
    forecastsByFg.set(forecast.fg_id, rows);
  }
  const historyByFg = buildSalesHistoryMap(eligibleIds, historyPeriods, issuanceRows);

  const result = new Map<string, BomFgProjectionEntry>();
  for (const fg of fgs) {
    const issuance = historyByFg.get(fg.id) ?? makeZeroSalesHistory(issuanceMonths);
    const history = issuance.slice(-HISTORY_MONTHS);
    const fgForecasts = forecastsByFg.get(fg.id) ?? [];
    // Anchor group members (gross FG) get no Safety Stock Toko and Gudang in RM planning. Every other FG follows
    // the shared decision: only a regular FG with a PERCENTAGE M1 row gets them (method-scope BR3, BR4).
    const m1Row = fgForecasts.find((row) => row.month === period.start_month && row.year === period.start_year);
    const safetyAddition = grossFgIds?.has(fg.id)
      ? NO_SAFETY_ADDITION
      : resolveFgSafetyAddition({ isOthers: fg.is_others, m1ModelUsed: m1Row?.model_used }, fg.code, issuance.at(-1)?.actual_sales ?? 0, outletSafety, mode.warehousePercentage);
    const projected = buildForecastResponse(
      fg,
      months,
      fgForecasts,
      new Map(),
      history,
      openingStockByFg.get(fg.id) ?? 0,
      safetyAddition,
    );
    const grossForecast = projected.monthly_data.map(month => month.gross_forecast ?? 0);
    // A stored forecast can be negative (legacy rows); clamp it like allocateStock does on the net path.
    const net = grossFgIds?.has(fg.id) ? grossForecast.map((value) => Math.max(0, value)) : allocateBomForecast(grossForecast, openingStockByFg.get(fg.id) ?? 0);
    const toMonths = (amounts: number[]): BomProjectionMonth[] => projected.monthly_data.map((month, index) => ({
      month: month.month,
      year: month.year,
      amount: { available: true, value: amounts[index] ?? 0 },
    }));
    const forecast = toMonths(net);
    const grossForecastMonths = pairedGrossFgIds?.has(fg.id) ? toMonths(grossForecast.map((value) => Math.max(0, value))) : undefined;
    const historyAmounts: BomProjectionMonth[] = history.map((entry) => ({
      month: entry.month,
      year: entry.year,
      amount: { available: true, value: entry.actual_sales },
    }));
    // A MODEL forecast already holds FC Safety inside Forecast M1 (the engine adds the safety ratio to
    // the actionable month), so the safety line would count it twice. PERCENTAGE and Others keep it apart.
    const safetyInsideM1 = !fg.is_others && m1Row !== undefined && m1Row.model_used !== "PERCENTAGE";
    // Whole FG units, like the Safety Stock FC cell of Forecast FG; the recipe conversion rounds the same way.
    // An FG Others has no safety line in either FG Forecast state (BR4); its stored % Safety stays unread.
    const safetyValue = fg.is_others
      ? 0
      : mode.source === "FORECAST"
        ? (safetyInsideM1 ? 0 : Math.round(fcSafetyByFg.get(fg.id) ?? 0))
        : calculateBomSafety(issuance.map(entry => entry.actual_sales), Number(fg.forecast_param?.safety_percentage ?? 0), false, mode.windowMonths);
    const safetyStock: BomAmount = { available: true, value: safetyValue };
    // Safety Stock Toko and Gudang are inside Forecast M1, so the projection carries no outlet line.
    result.set(fg.id, {
      size: fg.size?.size ?? null,
      projection: { history: historyAmounts, forecast, safety_stock: safetyStock },
      safety: { source: mode.source, windowMonths: mode.windowMonths },
      ...(grossForecastMonths && { grossForecast: grossForecastMonths }),
    });
  }
  return result;
};
