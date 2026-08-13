import { queryOptions } from "@tanstack/react-query";
import * as forecastRmService from "./rm.service";
import type { ForecastRmWorkOrderQueryDTO, QueryForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";

export const forecastRmKeys = {
    all: ["forecast-rm"] as const,
    list: (params: QueryForecastRmDTO) => [...forecastRmKeys.all, "list", params] as const,
    runStatus: (jobId: string) => [...forecastRmKeys.all, "run", jobId] as const,
    workOrders: (params: ForecastRmWorkOrderQueryDTO) => [...forecastRmKeys.all, "workorders", params] as const,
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
        page: params.page ?? 1,
        take: params.take ?? 25,
        sortBy: params.sortBy ?? "code",
        sortOrder: params.sortOrder ?? "asc",
        horizon: params.horizon ?? 4,
        start_month: params.start_month ?? current.month,
        start_year: params.start_year ?? current.year,
    };
}

export const forecastRmQueries = {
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
    runStatus: (jobId: string) =>
        queryOptions({
            queryKey: forecastRmKeys.runStatus(jobId),
            queryFn: () => forecastRmService.getRunStatus(jobId),
            refetchInterval: (query) => {
                const state = query.state.data?.state;
                return state === "completed" || state === "failed" ? false : 1500;
            },
        }),
};