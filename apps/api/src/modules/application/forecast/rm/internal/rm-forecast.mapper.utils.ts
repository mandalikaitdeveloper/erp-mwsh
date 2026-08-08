import type { Prisma } from "@prisma/client";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import type {
    ForecastRmPeriod,
    SalesHistoryTuple,
    SelectedRM,
    RecipeExplosionRow,
} from "./rm-forecast.types.shared.js";

export type RMForecastRow = Prisma.RMForecastGetPayload<object>;
export type RMSafetyStockRow = Prisma.RMSafetyStockGetPayload<object> | null;

type IssuanceGroupRow = {
    rm_id: string;
    year: number;
    month: number;
    _sum: { qty: number | Prisma.Decimal | null };
};

export const buildSalesHistoryMap = (
    rmIds: string[],
    periods: [ForecastRmPeriod, ForecastRmPeriod, ForecastRmPeriod],
    rows: IssuanceGroupRow[],
): Map<string, SalesHistoryTuple> => {
    const result = new Map<string, SalesHistoryTuple>();
    const byRm = new Map<string, Map<string, number>>();
    for (const r of rows) {
        const inner = byRm.get(r.rm_id) ?? new Map<string, number>();
        inner.set(`${r.year}|${r.month}`, Number(r._sum.qty ?? 0));
        byRm.set(r.rm_id, inner);
    }
    for (const rmId of rmIds) {
        const inner = byRm.get(rmId) ?? new Map<string, number>();
        const [p0, p1, p2] = periods;
        result.set(rmId, [
            { month: p0.month, year: p0.year, actual_sales: inner.get(`${p0.year}|${p0.month}`) ?? 0 },
            { month: p1.month, year: p1.year, actual_sales: inner.get(`${p1.year}|${p1.month}`) ?? 0 },
            { month: p2.month, year: p2.year, actual_sales: inner.get(`${p2.year}|${p2.month}`) ?? 0 },
        ]);
    }
    return result;
};

export function buildForecastRmResponse(
    rm: SelectedRM,
    monthsWindow: { month: number; year: number }[],
    rmForecasts: RMForecastRow[],
    ssByPeriod: Map<string, RMSafetyStockRow>,
    salesHistory: SalesHistoryTuple,
    currentStock: number,
    leadTime: number | null,
    recipeExplosion: RecipeExplosionRow,
    recipeSafetyStockAvg: number,
): ResponseForecastRmDTO {
    const monthly_data: ResponseForecastRmDTO["monthly_data"] = monthsWindow.map((m) => {
        const f = rmForecasts.find((x) => x.month === m.month && x.year === m.year);
        const ss = ssByPeriod.get(`${m.month}|${m.year}`);
        const baseFc = Number(f?.base_forecast ?? 0);
        const perMonthAddRatio = Number(f?.additional_ratio ?? 0);
        const ssRatio = ss ? Number(ss.safety_stock_ratio) : 0;
        const addSsRatio = ss ? Number(ss.additional_ratio) : 0;
        const isActionable =
            f?.is_actionable ??
            (m.month === monthsWindow[0]!.month && m.year === monthsWindow[0]!.year);
        const finalFc: number | null = f
            ? Number(f.final_forecast)
            : (() => {
                  const previewRatio = (isActionable ? ssRatio + addSsRatio : 0) + perMonthAddRatio;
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
        };
    });

    const totalForecast = monthly_data.reduce((sum, m) => sum + (m.final_forecast ?? 0), 0);
    const anchorSs = ssByPeriod.get(`${monthsWindow[0]!.month}|${monthsWindow[0]!.year}`);
    const anchorForecast = rmForecasts.find(
        (x) => x.month === monthsWindow[0]!.month && x.year === monthsWindow[0]!.year,
    );
    const safetyStockQty = anchorSs ? Number(anchorSs.safety_stock_quantity) : 0;
    const addSsRatioTop = anchorSs ? Number(anchorSs.additional_ratio) : 0;

    return {
        rm_slug: rm.slug,
        rm_code: rm.barcode,
        rm_name: rm.name,
        z_value: Number(rm.forecast_param?.z_value ?? 1.65),
        lead_time: leadTime,
        current_stock: currentStock,
        need_produce: anchorForecast
            ? Number(anchorForecast.need_produce)
            : anchorSs
              ? Number(anchorSs.need_produce)
              : 0,
        total_forecast: totalForecast,
        safety_stock: safetyStockQty,
        total_demand: totalForecast + safetyStockQty,
        add_ss_ratio: addSsRatioTop,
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
        recipe_forecast_needed: recipeExplosion.forecast_needed,
        recipe_recommendation_qty: Math.max(0, recipeExplosion.forecast_needed - currentStock),
        recipe_safety_stock_avg: recipeSafetyStockAvg,
        recipe_source_fg_count: recipeExplosion.source_fg_count,
    };
}
