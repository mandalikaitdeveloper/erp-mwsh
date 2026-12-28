import type { Prisma } from "@prisma/client";
import type { ResponseForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import { DEFAULT_RM_Z_VALUE } from "@erp/shared/forecast/rm/planning-constants";
import { applyRmForecastBuffer } from "@erp/shared/forecast/rm/buffer.schema";
import {
    NO_RM_FORECAST_BUFFER,
    resolveMonthBufferPercentage,
    type RmForecastBufferContext,
} from "../buffer/buffer.read.shared.js";
import type {
    ForecastRmPeriod,
    SalesHistory,
    SelectedPlanItem,
} from "./rm-forecast.types.shared.js";
import { rmUsageTotal, type RmUsageParts } from "./rm-usage.shared.js";

export type RMForecastRow = Prisma.RMForecastGetPayload<object>;
export type RMSafetyStockRow = Prisma.RMSafetyStockGetPayload<object> | null;

export const buildSalesHistoryMap = (
    rmIds: string[],
    periods: ForecastRmPeriod[],
    usage: Map<string, RmUsageParts>,
): Map<string, SalesHistory> => {
    const result = new Map<string, SalesHistory>();
    for (const rmId of rmIds) {
        result.set(
            rmId,
            periods.map((period) => {
                const parts = usage.get(`${rmId}|${period.year}|${period.month}`);
                return {
                    month: period.month,
                    year: period.year,
                    actual_sales: rmUsageTotal(parts),
                    rm_issuance: parts?.rm_issuance ?? 0,
                    bom_usage: parts?.bom_usage ?? 0,
                };
            }),
        );
    }
    return result;
};

/** One response row of an item (BR19). `rmForecasts` and `ssByPeriod` are the item-keyed `rm_forecasts` and `rm_safety_stocks` rows. */
export function buildForecastRmResponse(
    item: SelectedPlanItem,
    monthsWindow: { month: number; year: number }[],
    rmForecasts: RMForecastRow[],
    ssByPeriod: Map<string, RMSafetyStockRow>,
    salesHistory: SalesHistory,
    currentStock: number,
    leadTime: number | null,
    moq: number,
    recipeSafetyStockAvg: number,
    workOrder: {
        id?: number; version?: number; approved_by?: string | null; approved_at?: Date | null; status: "DRAFT" | "APPROVED"; quantity: Prisma.Decimal;
        /** recommendation-approval BR2, R22: the WO Priority, and the number of its allocation rows (any row counts). */
        priority?: "PRIORITY" | "NON_PRIORITY"; allocation_count?: number;
    } | null = null,
    fgForecastActive = false,
    openPoQuantity = 0,
    openPoMonthly: ResponseForecastRmDTO["open_po_monthly"] = [],
    correction: ResponseForecastRmDTO["recommendation_correction"] = null,
    bufferContext: RmForecastBufferContext = NO_RM_FORECAST_BUFFER,
    workOrderPoGaps: NonNullable<ResponseForecastRmDTO["work_order_po_gaps"]> = [],
    workOrderUnbought: NonNullable<ResponseForecastRmDTO["work_order_unbought"]> = [],
): ResponseForecastRmDTO {
    const effectiveHorizon = Math.min(
        item.forecast_param?.total_need_horizon ?? monthsWindow.length,
        Math.max(monthsWindow.length, 1),
    );
    const safetyPercentage = Number(item.forecast_param?.safety_percentage ?? 0);
    const effectiveSafetyStock = item.is_others
        ? (recipeSafetyStockAvg * safetyPercentage) / 100
        : fgForecastActive
          ? Number(ssByPeriod.get(`${monthsWindow[0]!.month}|${monthsWindow[0]!.year}`)?.safety_stock_quantity ?? 0)
          : recipeSafetyStockAvg;
    const netStock = currentStock - effectiveSafetyStock;
    let cumulativeNeed = 0;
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
        const storedFinal: number = f
            ? Number(f.final_forecast)
            : (() => {
                  const previewRatio = (isActionable ? ssRatio + addSsRatio : 0) + perMonthAddRatio;
                  return baseFc * (1 + previewRatio / 100);
              })();
        // BA3, BA4, BA9: buffer the stored (or preview) value once, with the month's percentage.
        const bufferPercentage = resolveMonthBufferPercentage(bufferContext, f);
        const buffered = applyRmForecastBuffer(storedFinal, baseFc, bufferPercentage);
        const finalFc: number | null = buffered.final;
        cumulativeNeed += finalFc ?? 0;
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
            need_buy: cumulativeNeed > netStock,
            buffer_percentage: bufferPercentage !== null && baseFc !== 0 ? bufferPercentage : null,
            buffer_quantity: buffered.buffer_quantity,
        };
    });

    const totalForecast = monthly_data.reduce((sum, m) => sum + (m.final_forecast ?? 0), 0);
    const anchorSs = ssByPeriod.get(`${monthsWindow[0]!.month}|${monthsWindow[0]!.year}`);
    const anchorForecast = rmForecasts.find(
        (x) => x.month === monthsWindow[0]!.month && x.year === monthsWindow[0]!.year,
    );
    const safetyStockQty = anchorSs ? Number(anchorSs.safety_stock_quantity) : 0;
    const addSsRatioTop = anchorSs ? Number(anchorSs.additional_ratio) : 0;
    const totalNeed = monthly_data
        .slice(0, effectiveHorizon)
        .reduce((sum, month) => sum + (month.final_forecast ?? 0), 0);
    const availableStock = netStock + openPoQuantity;

    // BA7: live need_produce from the buffered M1 final; unchanged without a buffer or when M1 is not actionable.
    const anchorMonthData = monthly_data[0]!;
    const storedNeedProduce = anchorForecast
        ? Number(anchorForecast.need_produce)
        : anchorSs
          ? Number(anchorSs.need_produce)
          : 0;
    const needProduce =
        anchorMonthData.is_actionable && anchorMonthData.buffer_percentage != null
            ? Math.max(0, (anchorMonthData.final_forecast ?? 0) - currentStock)
            : storedNeedProduce;
    const bufferedMonth = monthly_data.find((m) => m.buffer_percentage != null);
    const forecastBuffer =
        !bufferContext.enabled || !bufferedMonth
            ? null
            : bufferContext.active
              ? { name: bufferContext.active.name, percentage: bufferContext.active.percentage }
              : { name: null, percentage: bufferedMonth.buffer_percentage as number };

    return {
        item_id: item.id,
        sku: item.sku,
        name: item.name,
        item_type: item.type,
        uom: item.unit?.name ?? null,
        z_value: Number(item.forecast_param?.z_value ?? DEFAULT_RM_Z_VALUE),
        lead_time: leadTime,
        moq,
        current_stock: currentStock,
        need_produce: needProduce,
        total_forecast: totalForecast,
        safety_stock: safetyStockQty,
        total_demand: totalForecast + safetyStockQty,
        add_ss_ratio: addSsRatioTop,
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
        recipe_safety_stock_avg: recipeSafetyStockAvg,
        effective_safety_stock: effectiveSafetyStock,
        total_need: totalNeed,
        total_need_horizon_effective: effectiveHorizon,
        net_stock: netStock,
        open_po_quantity: openPoQuantity,
        open_po_monthly: openPoMonthly,
        work_order_po_gaps: workOrderPoGaps,
        work_order_unbought: workOrderUnbought,
        available_stock: availableStock,
        recommendation_quantity: Math.max(0, totalNeed - availableStock),
        total_need_horizon: item.forecast_param?.total_need_horizon ?? null,
        safety_percentage: safetyPercentage,
        work_order_status: workOrder?.status ?? null,
        work_order_quantity: workOrder ? Number(workOrder.quantity) : null,
        work_order_id: workOrder?.id ?? null,
        work_order_version: workOrder?.version ?? null,
        work_order_approved_by: workOrder?.approved_by ?? null,
        work_order_approved_at: workOrder?.approved_at ?? null,
        work_order_priority: workOrder?.priority ?? null,
        has_allocation: (workOrder?.allocation_count ?? 0) > 0,
        recommendation_correction: correction,
        forecast_buffer: forecastBuffer,
        is_others: item.is_others,
    };
}
