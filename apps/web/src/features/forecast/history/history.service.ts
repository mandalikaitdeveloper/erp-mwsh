import { apiFetch, apiFetchBlob } from "@/lib/api";
import {
    ResponseForecastHistorySchema,
    ResponseForecastHistoryListSchema,
    ResponseForecastHistoryRowsSchema,
    ResponseForecastHistoryRowSchema,
    type QueryForecastHistoryDTO,
    type ResponseForecastHistoryDTO,
    type ResponseForecastHistoryListDTO,
    type ResponseForecastHistoryRowsDTO,
    type ResponseForecastHistoryRowDTO,
} from "@erp/shared/forecast/history/history.schema";
import type { ForecastArchiveScopeDTO, ForecastHistoryPeriodDTO } from "@erp/shared/forecast/history/history-meta.schema";
const BASE = "/forecast/history";
export const list = async (params: QueryForecastHistoryDTO = {}): Promise<ResponseForecastHistoryListDTO> =>
    ResponseForecastHistoryListSchema.parse(await apiFetch<unknown>(BASE, { searchParams: params }));
export const period = async (params: ForecastHistoryPeriodDTO & { scope: ForecastArchiveScopeDTO }): Promise<ResponseForecastHistoryDTO> =>
    ResponseForecastHistorySchema.parse(await apiFetch<unknown>(`${BASE}/period`, { searchParams: params }));
export const detail = async (archiveId: string): Promise<ResponseForecastHistoryDTO> =>
    ResponseForecastHistorySchema.parse(await apiFetch<unknown>(`${BASE}/${encodeURIComponent(archiveId)}`));
export const rows = async (archiveId: string, params: QueryForecastHistoryDTO = {}): Promise<ResponseForecastHistoryRowsDTO> =>
    ResponseForecastHistoryRowsSchema.parse(await apiFetch<unknown>(`${BASE}/${encodeURIComponent(archiveId)}/rows`, { searchParams: params }));
export const row = async (archiveId: string, entityKey: string): Promise<ResponseForecastHistoryRowDTO> =>
    ResponseForecastHistoryRowSchema.parse(await apiFetch<unknown>(`${BASE}/${encodeURIComponent(archiveId)}/rows/${encodeURIComponent(entityKey)}`));
export const exportCsv = (archiveId: string, params: QueryForecastHistoryDTO = {}): Promise<Blob> =>
    apiFetchBlob(`${BASE}/${encodeURIComponent(archiveId)}/export`, { searchParams: params });
