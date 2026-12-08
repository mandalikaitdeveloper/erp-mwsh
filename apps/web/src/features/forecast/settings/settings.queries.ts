import { queryOptions } from "@tanstack/react-query";
import * as settingsService from "./settings.service";
import type {
    QueryForecastGroupDTO,
} from "@erp/shared/forecast/settings/group.schema";
import type { QueryForecastItemOptionDTO } from "@erp/shared/forecast/settings/item-option.schema";
import type { QueryForecastPercentageDTO } from "@erp/shared/forecast/settings/percentage.schema";
import type { QueryForecastHistoryDTO } from "@erp/shared/forecast/settings/history.schema";

export const settingsKeys = {
    all: ["forecast", "settings"] as const,
    global: () => [...settingsKeys.all, "global"] as const,
    groups: (params: QueryForecastGroupDTO) => [...settingsKeys.all, "groups", params] as const,
    group: (id: string) => [...settingsKeys.all, "group", id] as const,
    itemOptions: (params: QueryForecastItemOptionDTO) => [...settingsKeys.all, "itemOptions", params] as const,
    percentages: (params: QueryForecastPercentageDTO) => [...settingsKeys.all, "percentages", params] as const,
    history: (params: QueryForecastHistoryDTO) => [...settingsKeys.all, "history", params] as const,
};

export const settingsQueries = {
    // Shared by every user (horizon, Safety Stock Gudang, method): always stale, so each page load
    // re-reads the saved values instead of serving another user's edit from the 15-minute cache.
    global: () =>
        queryOptions({
            queryKey: settingsKeys.global(),
            queryFn: () => settingsService.getGlobalSettings(),
            staleTime: 0,
        }),
    groups: (params: QueryForecastGroupDTO) =>
        queryOptions({
            queryKey: settingsKeys.groups(params),
            queryFn: () => settingsService.listGroups(params),
        }),
    group: (id: string) =>
        queryOptions({
            queryKey: settingsKeys.group(id),
            queryFn: () => settingsService.getGroup(id),
        }),
    itemOptions: (params: QueryForecastItemOptionDTO) =>
        queryOptions({
            queryKey: settingsKeys.itemOptions(params),
            queryFn: () => settingsService.listItemOptions(params),
        }),
    percentages: (params: QueryForecastPercentageDTO) =>
        queryOptions({
            queryKey: settingsKeys.percentages(params),
            queryFn: () => settingsService.getPercentages(params),
        }),
    history: (params: QueryForecastHistoryDTO) =>
        queryOptions({
            queryKey: settingsKeys.history(params),
            queryFn: () => settingsService.listHistory(params),
        }),
};
