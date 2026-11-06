import type { Prisma } from "@prisma/client";
import type { ResponseForecastDTO } from "../forecast.schema.js";
import { allocateStock } from "../../../../lib/planning/forecast.stock-allocation.utils.js";
import type {
    ForecastPeriod,
    SalesHistory,
    SelectedFG,
} from "./forecast.types.shared.js";

export type ForecastRow = Prisma.ForecastGetPayload<object>;
export type SafetyStockRow = Prisma.FGSafetyStockGetPayload<object> | null;

type IssuanceGroupRow = {
    fg_id: string;
    year: number;
    month: number;
    _sum: { qty: number | null };
};

export const buildSalesHistoryMap = (
    fgIds: string[],
    periods: ForecastPeriod[],
    rows: IssuanceGroupRow[],
): Map<string, SalesHistory> => {
    const result = new Map<string, SalesHistory>();
    const byFg = new Map<string, Map<string, number>>();
    for (const r of rows) {
        const inner = byFg.get(r.fg_id) ?? new Map<string, number>();
        inner.set(`${r.year}|${r.month}`, Number(r._sum.qty ?? 0));
        byFg.set(r.fg_id, inner);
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

export function buildForecastResponse(
    fg: SelectedFG,
    monthsWindow: { month: number; year: number }[],
    fgForecasts: ForecastRow[],
    ssByPeriod: Map<string, SafetyStockRow>,
    salesHistory: SalesHistory,
    currentStock: number,
    outletSafetyStock = 0,
): ResponseForecastDTO {
    const grossByMonth = monthsWindow.map((m) => {
        const f = fgForecasts.find(
            (x) => x.month === m.month && x.year === m.year,
        );
        const ss = ssByPeriod.get(`${m.month}|${m.year}`);
        const baseFc = Number(f?.base_forecast ?? 0);
        const perMonthAddRatio = Number(f?.additional_ratio ?? 0);
        const ssRatio = ss ? Number(ss.safety_stock_ratio) : 0;
        const addSsRatio = ss ? Number(ss.additional_ratio) : 0;
        const isActionable =
            f?.is_actionable ??
            (m.month === monthsWindow[0]!.month &&
                m.year === monthsWindow[0]!.year);
        // Percentage base is always gross, including historical FINALIZED
        // rows whose final still stores net. MODEL final includes manual edits.
        const gross = f
            ? Number(f.model_used === "PERCENTAGE" ? f.base_forecast : f.final_forecast)
            : (() => {
                  const previewRatio =
                      (isActionable ? ssRatio + addSsRatio : 0) +
                      perMonthAddRatio;
                  return baseFc * (1 + previewRatio / 100);
              })();
        return { f, ssRatio, addSsRatio, baseFc, perMonthAddRatio, isActionable, gross };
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
    const safetyStockQty = anchorSs
        ? Number(anchorSs.safety_stock_quantity)
        : 0;
    const addSsRatioTop = anchorSs ? Number(anchorSs.additional_ratio) : 0;

    return {
        fg_slug: fg.slug,
        fg_code: fg.code,
        fg_name: fg.name,
        fg_category: fg.category?.name ?? null,
        fg_size: fg.size?.size ?? null,
        fg_unit: fg.unit?.name ?? null,
        forecast_group: fg.forecast_param?.forecast_group
            ? {
                  id: fg.forecast_param.forecast_group.id,
                  name: fg.forecast_param.forecast_group.name,
                  role: fg.forecast_param.forecast_role,
              }
            : null,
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
        safety_stock_outlet: outletSafetyStock,
        total_demand: totalForecast + safetyStockQty,
        add_ss_ratio: addSsRatioTop,
        ...(isFinalizedPercentage ? { percentage_snapshot_available: hasPercentageSnapshot } : {}),
        safety_percentage: hasPercentageSnapshot
            ? Number(anchorForecast?.safety_percentage_snapshot)
            : finalizedSafetySnapshot ?? Number(fg.forecast_param?.safety_percentage ?? 0),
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
        safety_stock_summary: anchorSs
            ? {
                  safety_stock_quantity: Number(anchorSs.safety_stock_quantity),
                  safety_stock_ratio: Number(anchorSs.safety_stock_ratio),
                  mean_absolute_error: Number(anchorSs.mean_absolute_error),
                  last_updated: anchorSs.updated_at,
              }
            : null,
    };
}
