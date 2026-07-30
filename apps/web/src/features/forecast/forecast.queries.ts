import { queryOptions } from "@tanstack/react-query";
import * as forecastService from "./forecast.service";
import type { QueryForecastDTO } from "@erp/shared/forecast/forecast.schema";

export const forecastKeys = {
    all: ["forecast"] as const,
    list: (params: QueryForecastDTO) => [...forecastKeys.all, "list", params] as const,
    setting: () => [...forecastKeys.all, "settings"] as const,
    runStatus: (jobId: string) => [...forecastKeys.all, "run", jobId] as const,
};

export function getCurrentPeriod(now: Date = new Date()): { month: number; year: number } {
    return { month: now.getMonth() + 1, year: now.getFullYear() };
}

export function normalizeForecastQuery(
    params: QueryForecastDTO,
    now: Date = new Date(),
): QueryForecastDTO {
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

export const forecastQueries = {
    list: (params: QueryForecastDTO) =>
        queryOptions({
            queryKey: forecastKeys.list(params),
            queryFn: () => forecastService.list(params),
        }),
    setting: () =>
        queryOptions({
            queryKey: forecastKeys.setting(),
            queryFn: () => forecastService.getSetting(),
        }),
    runStatus: (jobId: string) =>
        queryOptions({
            queryKey: forecastKeys.runStatus(jobId),
            queryFn: () => forecastService.getRunStatus(jobId),
            refetchInterval: (query) => {
                const state = query.state.data?.state;
                return state === "completed" || state === "failed" ? false : 1500;
            },
        }),
};
