import { skipToken, useQuery } from "@tanstack/react-query";
import type { QueryForecastHistoryDTO } from "@erp/shared/forecast/history/history.schema";
import type { ForecastArchiveScopeDTO, ForecastHistoryPeriodDTO } from "@erp/shared/forecast/history/history-meta.schema";
import { historyQueries } from "./history.queries";
export function useHistory(params: QueryForecastHistoryDTO = {}, allowed = true) {
    const options = historyQueries.list(params);
    return useQuery({ ...options, queryFn: allowed ? options.queryFn : skipToken });
}
export function useHistoryPeriod(params: ForecastHistoryPeriodDTO & { scope: ForecastArchiveScopeDTO }, allowed = true) {
    const options = historyQueries.period(params);
    return useQuery({ ...options, queryFn: allowed ? options.queryFn : skipToken });
}
export function useHistoryDetail(archiveId: string | undefined, allowed = true) {
    const options = historyQueries.detail(archiveId ?? "");
    return useQuery({ ...options, queryFn: allowed && archiveId ? options.queryFn : skipToken });
}
export function useHistoryRows(archiveId: string | undefined, params: QueryForecastHistoryDTO = {}, allowed = true) {
    const options = historyQueries.rows(archiveId ?? "", params);
    return useQuery({ ...options, queryFn: allowed && archiveId ? options.queryFn : skipToken });
}
export function useHistoryRow(archiveId: string | undefined, entityKey: string | undefined, allowed = true) {
    const options = historyQueries.row(archiveId ?? "", entityKey ?? "");
    return useQuery({ ...options, queryFn: allowed && archiveId && entityKey ? options.queryFn : skipToken });
}
