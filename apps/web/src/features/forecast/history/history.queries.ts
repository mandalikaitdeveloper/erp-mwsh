import { queryOptions } from "@tanstack/react-query";
import { ApiClientError } from "@/lib/api";
import type { QueryForecastHistoryDTO } from "@erp/shared/forecast/history/history.schema";
import type { ForecastArchiveScopeDTO, ForecastHistoryPeriodDTO } from "@erp/shared/forecast/history/history-meta.schema";
import * as historyService from "./history.service";
export const historyKeys = {
    all: ["forecast.history"] as const,
    list: (params: QueryForecastHistoryDTO = {}) => [...historyKeys.all, "list", params] as const,
    period: (params: ForecastHistoryPeriodDTO & { scope: ForecastArchiveScopeDTO }) => [...historyKeys.all, "period", params] as const,
    detail: (archiveId: string) => [...historyKeys.all, "archive", archiveId] as const,
    rows: (archiveId: string, params: QueryForecastHistoryDTO = {}) => [...historyKeys.all, "archive", archiveId, "rows", params] as const,
    row: (archiveId: string, entityKey: string) => [...historyKeys.all, "archive", archiveId, "row", entityKey] as const,
};
export const retryHistory = (failureCount: number, error: unknown): boolean =>
    !(error instanceof ApiClientError && [401, 403, 409, 429].includes(error.status)) && failureCount < 2;
export const historyQueries = {
    list: (params: QueryForecastHistoryDTO = {}) => queryOptions({ queryKey: historyKeys.list(params), queryFn: () => historyService.list(params), retry: retryHistory }),
    period: (params: ForecastHistoryPeriodDTO & { scope: ForecastArchiveScopeDTO }) => queryOptions({ queryKey: historyKeys.period(params), queryFn: () => historyService.period(params), retry: retryHistory, staleTime: 0 }),
    detail: (archiveId: string) => queryOptions({ queryKey: historyKeys.detail(archiveId), queryFn: () => historyService.detail(archiveId), retry: retryHistory, staleTime: Infinity }),
    rows: (archiveId: string, params: QueryForecastHistoryDTO = {}) => queryOptions({ queryKey: historyKeys.rows(archiveId, params), queryFn: () => historyService.rows(archiveId, params), retry: retryHistory, staleTime: Infinity }),
    row: (archiveId: string, entityKey: string) => queryOptions({ queryKey: historyKeys.row(archiveId, entityKey), queryFn: () => historyService.row(archiveId, entityKey), retry: retryHistory, staleTime: Infinity }),
};
