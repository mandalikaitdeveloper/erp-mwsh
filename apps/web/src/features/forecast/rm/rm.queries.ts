import { queryOptions } from "@tanstack/react-query";
import * as forecastRmService from "./rm.service";
import * as planningService from "./planning.service";
import * as recommendationSettingsService from "./recommendation-settings.service";
import type {
    ForecastRmWorkOrderQueryDTO,
    QueryForecastRmDTO,
    QueryForecastRmOpenPoDTO,
} from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { QueryRmWorkOrderHistoryDTO } from "@erp/shared/forecast/rm/work-order.schema";

// Root key of every forecast RM query. A cache helper addresses it by this constant (FA06).
export const FORECAST_RM_KEY = "forecast-rm";

export const forecastRmKeys = {
    all: [FORECAST_RM_KEY] as const,
    list: (params: QueryForecastRmDTO) => [...forecastRmKeys.all, "list", params] as const,
    runStatus: (jobId: string) => [...forecastRmKeys.all, "run", jobId] as const,
    workOrders: (params: ForecastRmWorkOrderQueryDTO) => [...forecastRmKeys.all, "workorders", params] as const,
    openPo: (item_id: string, params: QueryForecastRmOpenPoDTO) =>
        [...forecastRmKeys.all, "open-po", item_id, params] as const,
    history: (item_id: string, query: QueryRmWorkOrderHistoryDTO) =>
        [...forecastRmKeys.all, "history", item_id, query] as const,
    modelHistory: (item_id: string) => [...forecastRmKeys.all, "model-history", item_id] as const,
    recommendationSettings: () => [...forecastRmKeys.all, "settings"] as const,
};

export function getCurrentPeriod(now: Date = new Date()): { month: number; year: number } {
    return { month: now.getMonth() + 1, year: now.getFullYear() };
}

export function normalizeForecastRmQuery(
    params: QueryForecastRmDTO,
    now: Date = new Date(),
): QueryForecastRmDTO {
    const current = getCurrentPeriod(now);
    return {
        ...params,
        ...(!params.is_others ? { visibility: params.visibility ?? "VISIBLE" } : {}),
        page: params.page ?? 1,
        take: params.take ?? 25,
        sortBy: params.sortBy ?? (params.group ? undefined : "sku"),
        sortOrder: params.sortOrder ?? (params.group ? "desc" : "asc"),
        horizon: params.horizon ?? 4,
        start_month: params.start_month ?? current.month,
        start_year: params.start_year ?? current.year,
        po_months: params.po_months ?? 3,
    };
}

export const forecastRmQueries = {
    bulkMaterials: (params: QueryForecastRmDTO) => {
        const scope = { ...params };
        delete scope.page;
        delete scope.take;
        delete scope.selected_item_ids;
        delete scope.export_columns;
        delete scope.export_mode;
        delete scope.po_months;
        return queryOptions({
            queryKey: [...forecastRmKeys.all, "bulk-materials", scope],
            queryFn: () => planningService.report(scope),
        });
    },
    list: (params: QueryForecastRmDTO) =>
        queryOptions({
            queryKey: forecastRmKeys.list(params),
            queryFn: () => forecastRmService.list(params),
        }),
    workOrders: (params: ForecastRmWorkOrderQueryDTO) =>
        queryOptions({
            queryKey: forecastRmKeys.workOrders(params),
            queryFn: () => forecastRmService.listWorkOrders(params),
        }),
    openPo: (item_id: string, params: QueryForecastRmOpenPoDTO) =>
        queryOptions({
            queryKey: forecastRmKeys.openPo(item_id, params),
            queryFn: () => forecastRmService.listOpenPo(item_id, params),
        }),
    modelHistory: (item_id: string) =>
        queryOptions({
            queryKey: forecastRmKeys.modelHistory(item_id),
            queryFn: () => forecastRmService.getModelHistory(item_id),
            staleTime: 30_000,
        }),
    runStatus: (jobId: string) =>
        queryOptions({
            queryKey: forecastRmKeys.runStatus(jobId),
            queryFn: () => forecastRmService.getRunStatus(jobId),
            refetchInterval: (query) => {
                const state = query.state.data?.state;
                return state === "completed" || state === "failed" ? false : 1500;
            },
        }),
    history: (item_id: string, query: QueryRmWorkOrderHistoryDTO) =>
        queryOptions({
            queryKey: forecastRmKeys.history(item_id, query),
            queryFn: () => forecastRmService.getWorkOrderHistory(item_id, query),
        }),
    // Shared by every user: always stale so each page load re-reads the saved
    // horizons instead of serving another user's edit from the 15-minute cache.
    recommendationSettings: () =>
        queryOptions({
            queryKey: forecastRmKeys.recommendationSettings(),
            queryFn: () => recommendationSettingsService.list(),
            staleTime: 0,
        }),
};
