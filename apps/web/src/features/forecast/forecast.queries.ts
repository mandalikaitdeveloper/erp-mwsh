import { queryOptions } from "@tanstack/react-query";
import * as forecastService from "./forecast.service";
import type { QueryForecastDTO } from "@erp/shared/forecast/forecast.schema";

export const forecastQueries = {
    list: (params: QueryForecastDTO) =>
        queryOptions({
            queryKey: ["forecast", params],
            queryFn: () => forecastService.list(params),
        }),
    setting: () =>
        queryOptions({
            queryKey: ["forecast", "settings"],
            queryFn: () => forecastService.getSetting(),
        }),
};
