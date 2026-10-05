import type { Prisma } from "@prisma/client";
import type { ResponseForecastDTO } from "../forecast.schema.js";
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
): ResponseForecastDTO {
    const monthly_data: ResponseForecastDTO["monthly_data"] = monthsWindow.map((m) => {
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
        const finalFc: number | null = f
            ? Number(f.final_forecast)
            : (() => {
                  const previewRatio =
                      (isActionable ? ssRatio + addSsRatio : 0) +
                      perMonthAddRatio;
                  return baseFc * (1 + previewRatio / 100);
              })();
        return {
            month: m.month,
            year: m.year,
            base_forecast: baseFc,
            final_forecast: finalFc,
            trend: f?.trend ?? "STABLE",
            status: f?.status ?? null,
            is_actionable: isActionable,
            additional_ratio: perMonthAddRatio,
            safety_stock_ratio: ssRatio,
            add_ss_ratio: addSsRatio,
            system_ratio: Number(f?.system_ratio ?? 0),
            model_used: f?.model_used ?? null,
            actual_sales: null,
            mape: f?.mape === null || f?.mape === undefined ? null : Number(f.mape),
        };
    });

    const totalForecast = monthly_data.reduce(
        (sum, m) => sum + (m.final_forecast ?? 0),
        0,
    );
    const anchorSs = ssByPeriod.get(
        `${monthsWindow[0]!.month}|${monthsWindow[0]!.year}`,
    );
    const anchorForecast = fgForecasts.find(
        (x) =>
            x.month === monthsWindow[0]!.month &&
            x.year === monthsWindow[0]!.year,
    );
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
        // Forecast.need_produce is the source of truth (full Mother Formula,
        // manual ratio included); FGSafetyStock's copy is a mirror kept for
        // safety-stock-summary queries, fall back to it only if the anchor's
        // Forecast row doesn't exist yet.
        need_produce: anchorForecast
            ? Number(anchorForecast.need_produce)
            : anchorSs
              ? Number(anchorSs.need_produce)
              : 0,
        total_forecast: totalForecast,
        safety_stock: safetyStockQty,
        total_demand: totalForecast + safetyStockQty,
        add_ss_ratio: addSsRatioTop,
        safety_percentage: Number(fg.forecast_param?.safety_percentage ?? 0),
        distribution_percentage: Number(fg.forecast_param?.distribution_percentage ?? 0),
        reference_distribution_percentage: fg.forecast_param?.reference_distribution_percentage == null
            ? null
            : Number(fg.forecast_param.reference_distribution_percentage),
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
