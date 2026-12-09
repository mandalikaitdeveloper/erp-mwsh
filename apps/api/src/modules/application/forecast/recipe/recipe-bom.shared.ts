import { Prisma } from "@prisma/client";
import type { ForecastReadDb } from "../internal/forecast.db.shared.js";
import {
  buildForecastResponse,
  buildSalesHistoryMap,
  hasPercentageMonthWithin,
  NO_SAFETY_ADDITION,
  boostedSafetyStockQuantity,
  resolveScopedSafetyAddition,
  type ForecastRow,
} from "../internal/forecast.mapper.utils.js";
import { shiftMonth } from "../internal/forecast.period.utils.js";
import {
  effectiveIsOthers,
  loadForecastSafetyContext,
  loadForecastSafetySettings,
  maxSalesWindow,
  hasTemporarySafetyBoost,
  resolveSafetyScope,
  type ForecastSafetyContext,
  type ForecastSafetySettings,
} from "../internal/forecast.safety-scope.shared.js";
import { loadOpeningFgStock } from "../internal/forecast.stock.shared.js";
import {
  FG_SELECT,
  FORECAST_ELIGIBLE_FG_STATUSES,
  makeZeroSalesHistory,
  type ForecastPeriod,
} from "../internal/forecast.types.shared.js";
import { allocateBomForecast, bomDecimalToNumber, calculateBomSafety } from "../../../../lib/planning/recipe-bom.utils.js";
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
  /** FORECAST: FC Safety of Forecast FG, or the Model safety of `resolveModelSafety`. AVG_SALES: mean issuance of `windowMonths` × FG safety percentage. */
  source: "FORECAST" | "AVG_SALES";
  windowMonths: number;
};

/** The BOM safety mode follows from the settings read of the safety context (flow → One safety context). */
export const deriveBomSafetyMode = (settings: Pick<ForecastSafetySettings, "fgForecastActive" | "safetyWindowMonths">): BomSafetyMode => ({
  source: settings.fgForecastActive ? "FORECAST" : "AVG_SALES",
  windowMonths: settings.safetyWindowMonths,
});

export const loadBomSafetyMode = async (db: Pick<ForecastReadDb, "forecastSetting">): Promise<BomSafetyMode> =>
  deriveBomSafetyMode(await loadForecastSafetySettings(db));

// BOM and RM planning count the same FG statuses as Forecast FG. NEW_LAUNCHING stays out until Prodev.
export const BOM_ELIGIBLE_FG_STATUSES = FORECAST_ELIGIBLE_FG_STATUSES;
const HISTORY_MONTHS = 4;

export type FcSafetyRow = { safety_stock_quantity: Prisma.Decimal; safety_stock_ratio: Prisma.Decimal; additional_ratio: Prisma.Decimal };

/**
 * D07: S and the M1 read need up to 38 significant digits for the column ranges (Base, Final, and % sistem
 * Decimal(18, 2), % manual Decimal(7, 2)). The global Prisma.Decimal keeps 20 and rounds
 * 9,007,199,254,740,991.499954 to …991.5. This clone keeps every digit; the global setting stays.
 */
const PreciseDecimal = Prisma.Decimal.clone({ precision: 40 });

/**
 * rm-model-safety BR2–BR4 for a Model M1 row. On the first month of its run, the safety part
 * S = max(0, Base M1 × (% sistem + % manual) ÷ 100) leaves M1 and becomes the safety line. A later
 * month keeps M1 and takes the Safety FC. No `fg_safety_stocks` row gives S = 0 and a line of 0.
 * S stays a Decimal (D07); the line rounds half up as its own step and passes the BOM guard (BR11)
 * before any number conversion.
 */
export const resolveModelSafety = (m1Row: ForecastRow, safetyRow: FcSafetyRow | undefined): { m1Read: number; safetyLine: number } => {
  const zero = new PreciseDecimal(0);
  const safetyPart = m1Row.is_actionable && safetyRow
    ? PreciseDecimal.max(zero, new PreciseDecimal(m1Row.base_forecast).mul(new PreciseDecimal(safetyRow.safety_stock_ratio).add(safetyRow.additional_ratio)).div(100))
    : zero;
  const line = m1Row.is_actionable ? safetyPart : new PreciseDecimal(safetyRow?.safety_stock_quantity ?? zero);
  const safetyLine = bomDecimalToNumber(line.toDecimalPlaces(0, PreciseDecimal.ROUND_HALF_UP));
  const m1Read = PreciseDecimal.max(zero, new PreciseDecimal(m1Row.final_forecast).sub(safetyPart)).toNumber();
  return { m1Read, safetyLine };
};

export const loadBomProjection = async (
  db: ForecastReadDb,
  fgIds: string[],
  period: BomPeriod,
  outletSafetyStock?: ReadonlyMap<string, number>,
  /** FG that return the gross forecast (no opening FG stock allocation); every other FG returns the net forecast. */
  grossFgIds?: ReadonlySet<string>,
  /** PS1 FG (paired-fg-stock PS4a): they keep the net forecast and also return `grossForecast`. */
  pairedGrossFgIds?: ReadonlySet<string>,
  /**
   * The safety context of the caller's request and anchor period (percentage-settings N5). A given context wins over
   * `outletSafetyStock` and costs no settings read; absent, this call reads the settings once and loads the rest lazily.
   * A caller that read only the settings passes them: the projection then loads ranks and Toko after its candidate check (S22).
   */
  safetyContext?: ForecastSafetyContext | ForecastSafetySettings,
  /** Recommendation Sementara: no Safety Stock Toko and Gudang, and the Top 6 safety boost of Forecast FG Sementara. */
  temporaryView = false,
): Promise<Map<string, BomFgProjectionEntry>> => {
  if (fgIds.length === 0) return new Map();

  const months: ForecastPeriod[] = Array.from({ length: period.horizon }, (_, index) =>
    shiftMonth(period.start_year, period.start_month, index));
  const settings: ForecastSafetySettings = safetyContext ?? await loadForecastSafetySettings(db);
  const mode = deriveBomSafetyMode(settings);
  // The response shows HISTORY_MONTHS; the AVG_SALES safety and the longest Gudang sales window can need a longer issuance window.
  const issuanceMonths = Math.max(HISTORY_MONTHS, maxSalesWindow(settings), mode.source === "AVG_SALES" ? mode.windowMonths : 0);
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

  const [forecasts, openingStockByFg, issuanceRows, safetyRows] = await Promise.all([
    db.forecast.findMany({
      where: {
        fg_id: { in: eligibleIds },
        item_id: null,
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
    mode.source === "FORECAST"
      ? db.fGSafetyStock.findMany({
          where: { fg_id: { in: eligibleIds }, item_id: null, month: period.start_month, year: period.start_year },
          select: { fg_id: true, safety_stock_quantity: true, safety_stock_ratio: true, additional_ratio: true, avg_forecast: true },
        })
      : Promise.resolve([]),
  ]);
  // N3: legacy readers see old rows only (`item_id` NULL), so `fg_id` is set on every row below.
  const fcSafetyByFg = new Map(safetyRows.flatMap((row) => (row.fg_id === null ? [] : [[row.fg_id, row] as const])));

  const forecastsByFg = new Map<string, ForecastRow[]>();
  for (const forecast of forecasts) {
    if (forecast.fg_id === null) continue;
    const rows = forecastsByFg.get(forecast.fg_id) ?? [];
    rows.push(forecast);
    forecastsByFg.set(forecast.fg_id, rows);
  }
  const historyByFg = buildSalesHistoryMap(eligibleIds, historyPeriods, issuanceRows);

  // Ranks and Toko load only when some FG can get an addition: a non-anchor FG with a PERCENTAGE row whose effective
  // classification is regular (BR6, BR8, BR13). Ranks load only when such a candidate has a forecast group (S22).
  const candidates = fgs.filter((fg) => {
    const rows = forecastsByFg.get(fg.id) ?? [];
    const m1Row = rows.find((row) => row.month === period.start_month && row.year === period.start_year);
    return !grossFgIds?.has(fg.id) && !effectiveIsOthers(fg, m1Row) && rows.some((row) => row.model_used === "PERCENTAGE");
  });
  const context = (safetyContext && "ranks" in safetyContext ? safetyContext : undefined) ?? (candidates.length > 0
    ? await loadForecastSafetyContext(db, { year: period.start_year, month: period.start_month }, {
        settings,
        withRanks: candidates.some((fg) => fg.forecast_param?.forecast_group?.id),
        ...(outletSafetyStock !== undefined && { outletSafetyStock }),
      })
    : undefined);

  const result = new Map<string, BomFgProjectionEntry>();
  for (const fg of fgs) {
    const issuance = historyByFg.get(fg.id) ?? makeZeroSalesHistory(issuanceMonths);
    const history = issuance.slice(-HISTORY_MONTHS);
    const fgForecasts = forecastsByFg.get(fg.id) ?? [];
    // Anchor group members (gross FG) get no Safety Stock Toko and Gudang in RM planning. Every other regular FG
    // gets them in each PERCENTAGE month of its forecast rows, not only M1 (method-scope BR3, BR4, BR24, BR26).
    const m1Row = fgForecasts.find((row) => row.month === period.start_month && row.year === period.start_year);
    const fcSafety = fcSafetyByFg.get(fg.id);
    // BR24, BR26: the addition follows every PERCENTAGE month of the projection, not only M1.
    // rm-model-safety BR1: FG Forecast active, not Others, a Model M1 row, and not an anchor member on this read.
    const modelSafety = mode.source === "FORECAST" && !fg.is_others && !grossFgIds?.has(fg.id) && m1Row !== undefined && m1Row.model_used !== "PERCENTAGE"
      ? resolveModelSafety(m1Row, fcSafety)
      : undefined;
    // BR8, BR13: the same scope, sales window, application months, and effective classification as the Forecast FG list.
    const scope = context ? resolveSafetyScope(fg.forecast_param?.forecast_group?.id, context) : undefined;
    const safetyAddition = temporaryView || grossFgIds?.has(fg.id) || !context || !scope
      ? NO_SAFETY_ADDITION
      : resolveScopedSafetyAddition({
          gate: { isOthers: effectiveIsOthers(fg, m1Row), hasPercentageMonth: hasPercentageMonthWithin(months, fgForecasts, scope.applicationMonths) },
          scope,
          fgCode: fg.code,
          sales: issuance.map((entry) => entry.actual_sales),
          outletSafetyStock: context.outletSafetyStock,
        });
    const projected = buildForecastResponse(
      fg,
      months,
      fgForecasts,
      new Map(),
      history,
      openingStockByFg.get(fg.id) ?? 0,
      safetyAddition,
    );
    // BR3: the M1 read replaces the gross M1 once, so the allocation and the PS1 copy both start from it (N2).
    const grossForecast = projected.monthly_data.map((month, index) =>
      index === 0 && modelSafety ? modelSafety.m1Read : month.gross_forecast ?? 0);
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
    // An anchor member with a Model M1 row keeps FC Safety inside its gross M1 (BR8), so its line is 0.
    const safetyInsideM1 = !fg.is_others && m1Row !== undefined && m1Row.model_used !== "PERCENTAGE";
    // Whole FG units, like the Safety Stock FC cell of Forecast FG; the recipe conversion rounds the same way.
    // An FG Others has no safety line in either FG Forecast state (BR4); its stored % Safety stays unread.
    // The FG opening stock does not reduce the safety line (rm-model-safety BR5).
    // Recommendation Sementara: a Top 6 Main Bottle, Vial, or Atomizer FG reads %Safety + 100, like Forecast FG Sementara.
    const boosted = temporaryView && !!fcSafety && !!context
      && hasTemporarySafetyBoost(fg.forecast_param?.forecast_group?.id, fg.forecast_param?.forecast_role, context.ranks);
    const safetyPercentage = m1Row?.status === "FINALIZED" && m1Row.safety_percentage_snapshot != null
      ? Number(m1Row.safety_percentage_snapshot) : Number(fg.forecast_param?.safety_percentage ?? 0);
    const percentageSafety = fcSafety && boosted ? boostedSafetyStockQuantity(fcSafety, safetyPercentage) : Number(fcSafety?.safety_stock_quantity ?? 0);
    const safetyValue = fg.is_others
      ? 0
      : mode.source === "FORECAST"
        ? (modelSafety ? modelSafety.safetyLine : safetyInsideM1 ? 0 : Math.round(percentageSafety))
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
