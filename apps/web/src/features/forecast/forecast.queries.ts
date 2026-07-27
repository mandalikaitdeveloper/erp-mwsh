import { queryOptions } from "@tanstack/react-query";
import * as forecastService from "./forecast.service";
import type { QueryForecastDTO } from "@erp/shared/forecast/forecast.schema";

export const forecastKeys = {
    all: ["forecast"] as const,
    list: (params: QueryForecastDTO) => [...forecastKeys.all, "list", params] as const,
    setting: () => [...forecastKeys.all, "settings"] as const,
};

export function normalizeForecastQuery(
    params: QueryForecastDTO,
    now: Date = new Date(),
): QueryForecastDTO {
    return {
        ...params,
        page: params.page ?? 1,
        take: params.take ?? 25,
        sortBy: params.sortBy ?? "code",
        sortOrder: params.sortOrder ?? "asc",
        horizon: params.horizon ?? 12,
        start_month: params.start_month ?? now.getMonth() + 1,
        start_year: params.start_year ?? now.getFullYear(),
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
};
