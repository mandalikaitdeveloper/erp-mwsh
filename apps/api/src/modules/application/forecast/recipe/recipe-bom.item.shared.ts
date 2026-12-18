import { Prisma } from "@prisma/client";
import { unitOptionsFor, type RatioText } from "@erp/shared/lib/unit-ratio";
import type { ForecastReadDb } from "../internal/forecast.db.shared.js";
import {
  boostedSafetyStockQuantity,
  buildForecastResponse,
  hasPercentageMonthWithin,
  NO_SAFETY_ADDITION,
  resolveScopedSafetyAddition,
  type ForecastRow,
} from "../internal/forecast.mapper.utils.js";
import { fetchSalesHistory } from "../internal/forecast.read.shared.js";
import { shiftMonth } from "../internal/forecast.period.utils.js";
import {
  effectiveIsOthers,
  hasTemporarySafetyBoost,
  loadForecastItemSafetyContext,
  loadForecastSafetySettings,
  maxSalesWindow,
  resolveSafetyScope,
} from "../internal/forecast.safety-scope.shared.js";
import { loadLiveItemStock } from "../internal/forecast.stock.shared.js";
import {
  FORECAST_ELIGIBLE_ITEM_STATUS,
  ITEM_SELECT,
  makeZeroSalesHistory,
  toSelectedItem,
  type ForecastPeriod,
} from "../internal/forecast.types.shared.js";
import { allocateBomForecast, bomDecimalToNumber, itemBomProduct } from "../../../../lib/planning/recipe-bom.utils.js";
import { fetchItemOpenPoQuantityMap } from "../rm/internal/rm-open-po.shared.js";
import { resolveModelSafety, type BomPeriod, type FcSafetyRow } from "./recipe-bom.shared.js";

// The item BOM projection (S3b-1, docs/modules/forecast/rm-items BR4–BR7, BR18). It sits beside the legacy
// `loadBomProjection` (FG and RM keyed, kept for Prodev and Discontinue, N4) and shares its helpers. FG mode only:
// with FG Forecast inactive the projection is empty.

export type ItemBomMonth = { month: number; year: number; value: number };
export type ItemBomNeed = {
  /** One entry per month of the period, in the component item unit. */
  monthly: ItemBomMonth[];
  /** Σ FG safety line × recipe line, plus the item's own FG safety line when it is an FG item (BR6). */
  safety: number;
};
export type ItemBomOptions = {
  /** Recommendation Sementara: no Safety Stock Toko and Gudang, and the Top 6 safety boost (BR18). */
  temporaryView?: boolean;
};

const HISTORY_MONTHS = 4;

type RecipeLineRow = {
  recipe_item_id: string;
  component_item_id: string;
  quantity: Prisma.Decimal;
  use_size_calc: boolean;
  unit_id: number | null;
  component_unit_id: number;
  component_conversion_id: number | null;
};
type LevelRow = {
  conversion_id: number;
  parent_unit_id: number;
  parent_quantity: Prisma.Decimal;
  child_unit_id: number;
  child_quantity: Prisma.Decimal;
};

const ITEM_RATIO: RatioText = { n: "1", d: "1" };

/** Lines of every recipe of the FG items, in one statement (D09). Only the lines of live FG items are read. */
const readRecipeLines = (db: Pick<ForecastReadDb, "$queryRaw">, fgItemIds: string[]): Promise<RecipeLineRow[]> => db.$queryRaw<RecipeLineRow[]>`
  SELECT l.recipe_item_id, l.component_item_id, l.quantity, l.use_size_calc, l.unit_id,
         c.unit_id AS component_unit_id, c.unit_conversion_id AS component_conversion_id
  FROM production_recipe_lines l
  JOIN items c ON c.id = l.component_item_id
  WHERE l.recipe_item_id = ANY(${fgItemIds}::text[])
  ORDER BY l.id ASC`;

/** The fields of a recipe line that decide its line unit to item unit ratio. */
export type RatioLine = Pick<RecipeLineRow, "unit_id" | "component_unit_id" | "component_conversion_id">;

export const readLevels = (db: Pick<ForecastReadDb, "$queryRaw">, conversionIds: number[]): Promise<LevelRow[]> => db.$queryRaw<LevelRow[]>`
  SELECT conversion_id, parent_unit_id, parent_quantity, child_unit_id, child_quantity
  FROM unit_conversion_levels
  WHERE conversion_id = ANY(${conversionIds}::int[])
  ORDER BY conversion_id ASC, id ASC`;

/** Ratio of every unit of every conversion to the item unit, through the shared `unitOptionsFor` (N5). Key: conversion id, then unit id. */
export const conversionRatios = (lines: readonly RatioLine[], levels: readonly LevelRow[]): Map<number, Map<number, RatioText>> => {
  const levelsOf = new Map<number, LevelRow[]>();
  for (const level of levels) levelsOf.set(level.conversion_id, [...(levelsOf.get(level.conversion_id) ?? []), level]);
  const result = new Map<number, Map<number, RatioText>>();
  for (const line of lines) {
    const id = line.component_conversion_id;
    if (id === null || result.has(id)) continue;
    const options = unitOptionsFor({ id: line.component_unit_id, name: "" }, {
      base_unit: { id: line.component_unit_id, name: "" },
      levels: (levelsOf.get(id) ?? []).map((level) => ({
        parent_unit: { id: level.parent_unit_id, name: "" },
        parent_quantity: level.parent_quantity.toFixed(),
        child_unit: { id: level.child_unit_id, name: "" },
        child_quantity: level.child_quantity.toFixed(),
      })),
    });
    result.set(id, new Map(options.map((option) => [option.unit_id, option.ratio])));
  }
  return result;
};

/** The line unit to item unit ratio. A stored unit is always in its conversion (recipe BR46); a miss is an internal error. */
export const lineRatio = (line: RatioLine, ratios: Map<number, Map<number, RatioText>>): RatioText => {
  if (line.unit_id === null || line.unit_id === line.component_unit_id) return ITEM_RATIO;
  const ratio = line.component_conversion_id === null ? undefined : ratios.get(line.component_conversion_id)?.get(line.unit_id);
  if (!ratio) throw new Error(`Recipe line unit ${line.unit_id} is not a unit of its component`);
  return ratio;
};

const zero = (): Prisma.Decimal => new Prisma.Decimal(0);

type Accumulator = { monthly: Prisma.Decimal[]; safety: Prisma.Decimal };

/**
 * Item need per month and safety line for the item planning of RM Recommendation (FG mode).
 *
 * - A component item (RM or FG) gets Σ over ACTIVE FG items of the FG forecast after the FG stock allocation × the recipe
 *   line in the component unit (BR4, BR7), and Σ FG safety line × the same line (BR6).
 * - An FG item with "Rencanakan Pembelian" adds its own gross forecast and its own safety line (BR5, BR6).
 * - Such an item passes down its need after its stock and its own open PO, never below 0 (Q31, S12c-1 T8e).
 *
 * The result holds every component and every flagged FG item; the caller keeps the items of its scope. The magnitude guard
 * of the BOM (400 above `Number.MAX_SAFE_INTEGER`) runs on every result number (BR7).
 */
export const loadItemBomNeeds = async (
  db: ForecastReadDb,
  period: BomPeriod,
  options: ItemBomOptions = {},
): Promise<Map<string, ItemBomNeed>> => {
  const temporaryView = options.temporaryView === true;
  const settings = await loadForecastSafetySettings(db);
  if (!settings.fgForecastActive) return new Map();

  const months: ForecastPeriod[] = Array.from({ length: period.horizon }, (_, index) =>
    shiftMonth(period.start_year, period.start_month, index));
  const issuanceMonths = Math.max(HISTORY_MONTHS, maxSalesWindow(settings));
  const anchor: ForecastPeriod = { year: period.start_year, month: period.start_month };

  // FG items that can need or use something: a recipe with lines, or the flag.
  const fgs = await db.item.findMany({
    where: {
      type: "FG",
      deleted_at: null,
      status: FORECAST_ELIGIBLE_ITEM_STATUS,
      OR: [{ plan_purchase: true }, { recipes: { some: { lines: { some: {} } } } }],
    },
    select: { ...ITEM_SELECT, is_others: true, plan_purchase: true },
  });
  if (fgs.length === 0) return new Map();
  const fgItems = fgs.map((row) => ({ ...toSelectedItem(row), is_others: row.is_others, plan_purchase: row.plan_purchase }));
  const fgIds = fgItems.map((fg) => fg.id);
  const windowPeriods = months.map((month) => ({ year: month.year, month: month.month }));

  const [forecasts, stockByItem, safetyRows, sales, lines, openPoByItem] = await Promise.all([
    db.forecast.findMany({ where: { item_id: { in: fgIds }, OR: windowPeriods } }),
    loadLiveItemStock(db, fgIds),
    db.fGSafetyStock.findMany({
      where: { item_id: { in: fgIds }, month: period.start_month, year: period.start_year },
      select: { item_id: true, safety_stock_quantity: true, safety_stock_ratio: true, additional_ratio: true, avg_forecast: true },
    }),
    fetchSalesHistory(db, fgIds, period.start_year, period.start_month, issuanceMonths),
    readRecipeLines(db, fgIds),
    // Q31: only a flagged FG item buys its own supply, so only its open PO nets the need it passes down.
    fetchItemOpenPoQuantityMap(db, fgItems.filter((fg) => fg.plan_purchase).map((fg) => fg.id)),
  ]);
  const conversionIds = [...new Set(lines.flatMap((line) => (line.component_conversion_id === null ? [] : [line.component_conversion_id])))];
  const ratios = conversionRatios(lines, conversionIds.length > 0 ? await readLevels(db, conversionIds) : []);

  const fcSafetyByItem = new Map<string, FcSafetyRow & { avg_forecast: Prisma.Decimal | null }>(
    safetyRows.flatMap((row) => (row.item_id === null ? [] : [[row.item_id, row] as const])),
  );
  const forecastsByItem = new Map<string, ForecastRow[]>();
  for (const forecast of forecasts) {
    if (forecast.item_id === null) continue;
    const rows = forecastsByItem.get(forecast.item_id) ?? [];
    rows.push(forecast);
    forecastsByItem.set(forecast.item_id, rows);
  }

  // Ranks and Toko load only when an item can use them: a Percentage row on a regular item (BR6, BR8, BR13), or the Sementara boost.
  const candidates = fgItems.filter((fg) => {
    const rows = forecastsByItem.get(fg.id) ?? [];
    const m1Row = rows.find((row) => row.month === period.start_month && row.year === period.start_year);
    return !effectiveIsOthers(fg, m1Row) && rows.some((row) => row.model_used === "PERCENTAGE");
  });
  const context = candidates.length > 0 || temporaryView
    ? await loadForecastItemSafetyContext(db, anchor, candidates.map((fg) => fg.sku), {
        settings,
        withRanks: true,
        // Sementara reads no Toko: an empty map skips the load.
        ...(temporaryView && { outletSafetyStock: new Map<string, number>() }),
      })
    : undefined;

  const needs = new Map<string, Accumulator>();
  const accumulator = (itemId: string): Accumulator => {
    const found = needs.get(itemId);
    if (found) return found;
    const created = { monthly: months.map(zero), safety: zero() };
    needs.set(itemId, created);
    return created;
  };
  const linesByFg = new Map<string, RecipeLineRow[]>();
  for (const line of lines) linesByFg.set(line.recipe_item_id, [...(linesByFg.get(line.recipe_item_id) ?? []), line]);

  for (const fg of fgItems) {
    const issuance = sales.get(fg.id) ?? makeZeroSalesHistory(issuanceMonths);
    const history = issuance.slice(-HISTORY_MONTHS);
    const fgForecasts = forecastsByItem.get(fg.id) ?? [];
    const m1Row = fgForecasts.find((row) => row.month === period.start_month && row.year === period.start_year);
    const fcSafety = fcSafetyByItem.get(fg.id);
    // rm-model-safety BR1: not Others, and a Model M1 row (not Percentage).
    const modelSafety = !fg.is_others && m1Row !== undefined && m1Row.model_used !== "PERCENTAGE"
      ? resolveModelSafety(m1Row, fcSafety)
      : undefined;
    const scope = context ? resolveSafetyScope(fg.forecast_param?.forecast_group?.id, context) : undefined;
    const safetyAddition = temporaryView || !context || !scope
      ? NO_SAFETY_ADDITION
      : resolveScopedSafetyAddition({
          gate: { isOthers: effectiveIsOthers(fg, m1Row), hasPercentageMonth: hasPercentageMonthWithin(months, fgForecasts, scope.applicationMonths) },
          scope,
          fgCode: fg.sku,
          sales: issuance.map((entry) => entry.actual_sales),
          outletSafetyStock: context.outletSafetyStock,
        });
    const stock = stockByItem.get(fg.id) ?? 0;
    const projected = buildForecastResponse(fg, months, fgForecasts, new Map(), history, stock, safetyAddition);
    // BR3 of rm-model-safety: the M1 read replaces the gross M1 once; the allocation starts from it.
    const gross = projected.monthly_data.map((month, index) => (index === 0 && modelSafety ? modelSafety.m1Read : month.gross_forecast ?? 0));
    // Q31: the open PO of a flagged FG item covers its months in order, after its stock, before the need goes to its components.
    const net = allocateBomForecast(gross, stock + (fg.plan_purchase ? openPoByItem.get(fg.id) ?? 0 : 0));

    // An FG Others has no safety line; a Model M1 row with a non-first month keeps its FC Safety inside M1 only when no model line exists.
    const safetyInsideM1 = !fg.is_others && m1Row !== undefined && m1Row.model_used !== "PERCENTAGE";
    const boosted = temporaryView && !!fcSafety && !!context
      && hasTemporarySafetyBoost(fg.forecast_param?.forecast_group?.id, fg.forecast_param?.forecast_role, context.ranks);
    const safetyPercentage = m1Row?.status === "FINALIZED" && m1Row.safety_percentage_snapshot != null
      ? Number(m1Row.safety_percentage_snapshot) : Number(fg.forecast_param?.safety_percentage ?? 0);
    const percentageSafety = fcSafety && boosted ? boostedSafetyStockQuantity(fcSafety, safetyPercentage) : Number(fcSafety?.safety_stock_quantity ?? 0);
    const safetyLine = fg.is_others ? 0 : modelSafety ? modelSafety.safetyLine : safetyInsideM1 ? 0 : Math.round(percentageSafety);

    if (fg.plan_purchase) {
      // BR5, BR6: the item's own gross forecast and its own safety line.
      const own = accumulator(fg.id);
      gross.forEach((value, index) => { own.monthly[index] = (own.monthly[index] ?? zero()).add(Math.max(0, Math.round(value))); });
      own.safety = own.safety.add(safetyLine);
    }
    const size = fg.size?.size ?? null;
    for (const line of linesByFg.get(fg.id) ?? []) {
      const target = accumulator(line.component_item_id);
      const ratio = lineRatio(line, ratios);
      const quantity = line.quantity.toFixed();
      net.forEach((value, index) => {
        target.monthly[index] = (target.monthly[index] ?? zero()).add(itemBomProduct(value, quantity, ratio, line.use_size_calc, size));
      });
      target.safety = target.safety.add(itemBomProduct(safetyLine, quantity, ratio, line.use_size_calc, size));
    }
  }

  const result = new Map<string, ItemBomNeed>();
  for (const [itemId, entry] of needs) {
    result.set(itemId, {
      monthly: months.map((month, index) => ({ month: month.month, year: month.year, value: bomDecimalToNumber(entry.monthly[index] ?? zero()) })),
      safety: bomDecimalToNumber(entry.safety),
    });
  }
  return result;
};
