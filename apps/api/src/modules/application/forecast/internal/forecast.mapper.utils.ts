import type { Prisma } from "@prisma/client";
import type { ResponseForecastDTO } from "../forecast.schema.js";
import { allocateStock } from "../../../../lib/planning/forecast.stock-allocation.utils.js";
import { positiveSalesWindow, warehouseSafetyStock } from "../../../../lib/planning/forecast.formula.utils.js";
import type {
    ForecastPeriod,
    SalesHistory,
    SelectedFG,
    SelectedItem,
} from "./forecast.types.shared.js";

export type ForecastRow = Prisma.ForecastGetPayload<object>;
export type SafetyStockRow = Prisma.FGSafetyStockGetPayload<object> | null;

// An FG item row (S8) carries `item_id`; the legacy FG rows of the BOM projection carry `fg_id`.
type IssuanceGroupRow = {
    year: number;
    month: number;
    _sum: { qty: unknown };
} & ({ item_id: string } | { fg_id: string });

export const buildSalesHistoryMap = (
    fgIds: string[],
    periods: ForecastPeriod[],
    rows: IssuanceGroupRow[],
): Map<string, SalesHistory> => {
    const result = new Map<string, SalesHistory>();
    const byFg = new Map<string, Map<string, number>>();
    for (const r of rows) {
        const key = "item_id" in r ? r.item_id : r.fg_id;
        const inner = byFg.get(key) ?? new Map<string, number>();
        inner.set(`${r.year}|${r.month}`, Number(r._sum.qty ?? 0));
        byFg.set(key, inner);
    }
    for (const fgId of fgIds) {
        const inner = byFg.get(fgId) ?? new Map<string, number>();
        result.set(
            fgId,
            periods.map((period) => ({
                month: period.month,
                year: period.year,
                actual_sales: inner.get(`${period.year}|${period.month}`) ?? 0,
            })),
        );
    }
    return result;
};

/**
 * Safety Stock Toko and Gudang of one FG. Both are added to the gross of window month k (k = 1 for M1) when k ≤
 * `applicationMonths` and the month row is PERCENTAGE (percentage-settings BR6). The addition runs before the stock allocation.
 */
export type ForecastSafetyAddition = {
    outlet: number;
    warehouse: number;
    warehousePercentage: number;
    applicationMonths: number;
};

/** One scope of the Forecast settings: Top 6 or Lainnya (percentage-settings BR1). */
export type SafetyScopeSettings = {
    percentage: number;
    salesWindowMonths: number;
    applicationMonths: number;
};

export const NO_SAFETY_ADDITION: ForecastSafetyAddition = { outlet: 0, warehouse: 0, warehousePercentage: 0, applicationMonths: 0 };

/** True when a PERCENTAGE row sits in window months k ≤ n. A month without a row still counts as a month (BR6). */
export const hasPercentageMonthWithin = (
    monthsWindow: readonly { month: number; year: number }[],
    fgForecasts: readonly Pick<ForecastRow, "month" | "year" | "model_used">[],
    applicationMonths: number,
): boolean =>
    monthsWindow.slice(0, applicationMonths).some((m) =>
        fgForecasts.some((row) => row.month === m.month && row.year === m.year && row.model_used === "PERCENTAGE"));

/**
 * The one decision for the Toko and Gudang addition of an FG for one read (percentage-settings BR1, BR5, BR6).
 * An FG Others gets none; a regular FG gets them when a PERCENTAGE row sits within its application months.
 * Gudang uses the scope window over `sales` (loaded months, oldest first, last = M−1); Toko is the Outlet Sales
 * value of M−1 and never follows the window. The FG list, the detail, the Need Produce sort, and the BOM projection call it.
 */
export const resolveScopedSafetyAddition = ({ gate, scope, fgCode, sales, outletSafetyStock }: {
    gate: { isOthers: boolean; hasPercentageMonth: boolean };
    scope: SafetyScopeSettings;
    fgCode: string | null;
    sales: readonly number[];
    outletSafetyStock: ReadonlyMap<string, number>;
}): ForecastSafetyAddition => {
    if (gate.isOthers || !gate.hasPercentageMonth) return NO_SAFETY_ADDITION;
    const { sum, count } = positiveSalesWindow(sales, scope.salesWindowMonths);
    return {
        outlet: fgCode ? outletSafetyStock.get(fgCode) ?? 0 : 0,
        warehouse: warehouseSafetyStock(sum, count, scope.percentage),
        warehousePercentage: scope.percentage,
        applicationMonths: scope.applicationMonths,
    };
};

/** The identity fields of the response (BR18). A legacy FG (the BOM projection, until S3b) maps `id` and `code` to them. */
const productIdentity = (fg: SelectedFG | SelectedItem) =>
    "sku" in fg
        ? { item_id: fg.id, sku: fg.sku, name: fg.name }
        : { item_id: fg.id, sku: fg.code, name: fg.name };

// Forecast Sementara: %Safety + 100 percentage points, on read only.
export const TEMPORARY_SAFETY_BOOST_PERCENTAGE = 100;

/**
 * Safety Stock FC of a stored Percentage row with %Safety + 100: stored = avg × p ÷ 100, so the boost adds avg.
 * A row without `avg_forecast` derives avg from the stored quantity and p; with p = 0 it keeps the stored quantity.
 */
export const boostedSafetyStockQuantity = (
    row: Pick<NonNullable<SafetyStockRow>, "safety_stock_quantity" | "avg_forecast">,
    safetyPercentage: number,
): number => {
    const stored = Number(row.safety_stock_quantity);
    const avg = row.avg_forecast != null
        ? Number(row.avg_forecast)
        : safetyPercentage > 0 ? stored * 100 / safetyPercentage : 0;
    return stored + avg * TEMPORARY_SAFETY_BOOST_PERCENTAGE / 100;
};

export function buildForecastResponse(
    fg: SelectedFG | SelectedItem,
    monthsWindow: { month: number; year: number }[],
    fgForecasts: ForecastRow[],
    ssByPeriod: Map<string, SafetyStockRow>,
    salesHistory: SalesHistory,
    currentStock: number,
    safetyAddition: ForecastSafetyAddition = NO_SAFETY_ADDITION,
    isOthers = false,
    forecastGroupRank?: number | null,
    options: { temporarySafetyBoost?: boolean } = {},
): ResponseForecastDTO {
    // Live on read, never stored (BR25): the engines and the write paths keep base and final without it.
    const addition = safetyAddition.outlet + safetyAddition.warehouse;
    const grossByMonth = monthsWindow.map((m, index) => {
        const f = fgForecasts.find(
            (x) => x.month === m.month && x.year === m.year,
        );
        const ss = ssByPeriod.get(`${m.month}|${m.year}`);
        const baseFc = Number(f?.base_forecast ?? 0);
        const perMonthAddRatio = Number(f?.additional_ratio ?? 0);
        // An FG Others reads no stored safety ratio (BR4); the stored rows stay (D1).
        const ssRatio = ss && !isOthers ? Number(ss.safety_stock_ratio) : 0;
        const addSsRatio = ss && !isOthers ? Number(ss.additional_ratio) : 0;
        const isActionable =
            f?.is_actionable ??
            (m.month === monthsWindow[0]!.month &&
                m.year === monthsWindow[0]!.year);
        // Percentage base is always gross, including historical FINALIZED
        // rows whose final still stores net. MODEL final includes manual edits.
        const storedGross = f
            ? Number(f.model_used === "PERCENTAGE" ? f.base_forecast : f.final_forecast)
            : (() => {
                  const previewRatio =
                      (isActionable ? ssRatio + addSsRatio : 0) +
                      perMonthAddRatio;
                  return baseFc * (1 + previewRatio / 100);
              })();
        // BR6: month k = index + 1 gets the addition when k ≤ n and its stored row is PERCENTAGE; a month without a row, a MODEL row, or k > n gets 0.
        const safetyAdditionQty = f?.model_used === "PERCENTAGE" && index < safetyAddition.applicationMonths ? addition : 0;
        // A stored forecast can be negative (legacy rows); the addition starts from 0, like the allocation.
        const gross = safetyAdditionQty > 0 ? Math.max(0, storedGross) + safetyAdditionQty : storedGross;
        return { f, ssRatio, addSsRatio, baseFc, perMonthAddRatio, isActionable, gross, safetyAdditionQty };
    });

    const allocation = allocateStock(
        grossByMonth.map((entry) => entry.gross),
        currentStock,
        monthsWindow,
    );

    const monthly_data: ResponseForecastDTO["monthly_data"] = monthsWindow.map(
        (m, index) => {
            const entry = grossByMonth[index]!;
            return {
                month: m.month,
                year: m.year,
                base_forecast: entry.baseFc,
                gross_forecast: entry.gross,
                safety_addition: entry.safetyAdditionQty,
                final_forecast: allocation.final[index]!,
                trend: entry.f?.trend ?? "STABLE",
                status: entry.f?.status ?? null,
                is_actionable: entry.isActionable,
                additional_ratio: entry.perMonthAddRatio,
                safety_stock_ratio: entry.ssRatio,
                add_ss_ratio: entry.addSsRatio,
                system_ratio: Number(entry.f?.system_ratio ?? 0),
                model_used: entry.f?.model_used ?? null,
                actual_sales: null,
                mape: entry.f?.mape === null || entry.f?.mape === undefined
                    ? null
                    : Number(entry.f.mape),
            };
        },
    );

    const totalForecast = allocation.final.reduce((sum, value) => sum + value, 0);
    const anchorSs = ssByPeriod.get(
        `${monthsWindow[0]!.month}|${monthsWindow[0]!.year}`,
    );
    const anchorForecast = fgForecasts.find(
        (x) =>
            x.month === monthsWindow[0]!.month &&
            x.year === monthsWindow[0]!.year,
    );
    const isFinalizedPercentage = anchorForecast?.model_used === "PERCENTAGE" &&
        anchorForecast.status === "FINALIZED";
    const hasPercentageSnapshot = isFinalizedPercentage &&
        anchorForecast.distribution_percentage_snapshot != null &&
        anchorForecast.safety_percentage_snapshot != null;
    // A FINALIZED anchor freezes %SAFETY for every model (MODEL has no EDAR/
    // ACUAN but still owns its Safety percentage).
    const finalizedSafetySnapshot = anchorForecast?.status === "FINALIZED" &&
        anchorForecast.safety_percentage_snapshot != null
        ? Number(anchorForecast.safety_percentage_snapshot)
        : null;
    const storedSafetyPercentage = hasPercentageSnapshot
        ? Number(anchorForecast?.safety_percentage_snapshot)
        : finalizedSafetySnapshot ?? Number(fg.forecast_param?.safety_percentage ?? 0);
    // Forecast Sementara: a Top 6 Percentage FG reads %Safety + 100 (the caller decides the FG).
    const boosted = options.temporarySafetyBoost === true && !isOthers && !!anchorSs && anchorForecast?.model_used === "PERCENTAGE";
    // An FG Others carries no safety on read (BR4); the stored rows stay (D1).
    const safetyStockQty = anchorSs && !isOthers
        ? boosted ? boostedSafetyStockQuantity(anchorSs, storedSafetyPercentage) : Number(anchorSs.safety_stock_quantity)
        : 0;
    const addSsRatioTop = anchorSs && !isOthers ? Number(anchorSs.additional_ratio) : 0;
    // A MODEL forecast already holds FC Safety inside Forecast M1 (the engine adds the safety ratio to
    // the actionable month), so Total Demand must not add it again. PERCENTAGE and Others keep it apart.
    const safetyInsideM1 = !isOthers && anchorForecast !== undefined && anchorForecast.model_used !== "PERCENTAGE";

    return {
        ...productIdentity(fg),
        category_name: fg.category?.name ?? null,
        size: fg.size?.size ?? null,
        unit_name: fg.unit?.name ?? null,
        forecast_group: fg.forecast_param?.forecast_group
            ? {
                  id: fg.forecast_param.forecast_group.id,
                  name: fg.forecast_param.forecast_group.name,
                  role: fg.forecast_param.forecast_role,
              }
            : null,
        // Set by the list only (BR1-BR3); the detail leaves it out.
        forecast_group_rank: forecastGroupRank,
        z_value: Number(fg.forecast_param?.z_value ?? 1.65),
        lead_time: fg.forecast_param?.lead_time ?? 30,
        current_stock: currentStock,
        // Need Produce and surplus come from the read-time projection, not the
        // stored column, so the display always reflects the current stock.
        need_produce: allocation.needProduce,
        stock_surplus: allocation.surplus,
        stock_covered_until: allocation.coveredUntil,
        total_forecast: totalForecast,
        safety_stock: safetyStockQty,
        safety_stock_outlet: safetyAddition.outlet,
        safety_stock_warehouse: safetyAddition.warehouse,
        safety_stock_warehouse_percentage: safetyAddition.warehousePercentage,
        total_demand: safetyInsideM1 ? totalForecast : totalForecast + safetyStockQty,
        add_ss_ratio: addSsRatioTop,
        ...(isFinalizedPercentage ? { percentage_snapshot_available: hasPercentageSnapshot } : {}),
        // An FG Others reads % Safety 0 and no safety summary (BR4); the stored values stay (D1).
        safety_percentage: isOthers ? 0 : storedSafetyPercentage + (boosted ? TEMPORARY_SAFETY_BOOST_PERCENTAGE : 0),
        distribution_percentage: hasPercentageSnapshot
            ? Number(anchorForecast?.distribution_percentage_snapshot) : Number(fg.forecast_param?.distribution_percentage ?? 0),
        reference_distribution_percentage: hasPercentageSnapshot
            ? anchorForecast?.reference_distribution_percentage_snapshot == null
                ? null : Number(anchorForecast.reference_distribution_percentage_snapshot)
            : fg.forecast_param?.reference_distribution_percentage == null
                ? null : Number(fg.forecast_param.reference_distribution_percentage),
        mape: anchorForecast?.mape === null || anchorForecast?.mape === undefined
            ? null
            : Number(anchorForecast.mape),
        sales_history: salesHistory,
        monthly_data,
        safety_stock_summary: anchorSs && !isOthers
            ? {
                  safety_stock_quantity: safetyStockQty,
                  safety_stock_ratio: Number(anchorSs.safety_stock_ratio),
                  mean_absolute_error: Number(anchorSs.mean_absolute_error),
                  last_updated: anchorSs.updated_at,
              }
            : null,
    };
}
