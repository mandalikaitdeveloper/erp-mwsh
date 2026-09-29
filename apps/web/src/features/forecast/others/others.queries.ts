import { queryOptions } from "@tanstack/react-query";
import * as forecastService from "@/features/forecast/forecast.service";
import { getCurrentPeriod } from "@/features/forecast/forecast.queries";
import type { QueryForecastDTO } from "@erp/shared/forecast/forecast.schema";

// Keep the page namespace distinct from regular FG lists; mutations invalidate both.
export const forecastOthersKeys = {
    all: ["forecast-others"] as const,
    list: (params: QueryForecastDTO) => [...forecastOthersKeys.all, "list", params] as const,
};

// Halaman Others SELALU mengirim is_others: true — tidak ada toggle di UI.
export function normalizeForecastOthersQuery(
    params: QueryForecastDTO,
    now: Date = new Date(),
): QueryForecastDTO {
    const current = getCurrentPeriod(now);
    return {
        ...params,
        is_others: true,
        page: params.page ?? 1,
        take: params.take ?? 25,
        sortBy: params.sortBy ?? "code",
        sortOrder: params.sortOrder ?? "asc",
        horizon: params.horizon ?? 4,
        start_month: params.start_month ?? current.month,
        start_year: params.start_year ?? current.year,
    };
}

export const forecastOthersQueries = {
    list: (params: QueryForecastDTO) =>
        queryOptions({
            queryKey: forecastOthersKeys.list(params),
            queryFn: () => forecastService.list(params),
        }),
};
