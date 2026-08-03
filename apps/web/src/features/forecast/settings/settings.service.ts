import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type {
    RequestForecastSettingDTO,
    ResponseForecastSettingDTO,
} from "@erp/shared/forecast/settings/settings.schema";
import type {
    QueryForecastGroupDTO,
    RequestForecastGroupDTO,
    ResponseForecastGroupDTO,
    ResponseForecastGroupSummaryDTO,
} from "@erp/shared/forecast/settings/group.schema";
import type {
    QueryForecastFgOptionDTO,
    ResponseForecastFgOptionDTO,
} from "@erp/shared/forecast/settings/fg-option.schema";
import type {
    RequestForecastBootstrapDTO,
    RequestForecastBootstrapCandidateDTO,
    ResponseForecastBootstrapDTO,
    ResponseForecastBootstrapConfirmDTO,
} from "@erp/shared/forecast/settings/bootstrap.schema";
import type {
    QueryForecastPercentageDTO,
    RequestForecastPercentageDTO,
    ResponseForecastPercentageDTO,
} from "@erp/shared/forecast/settings/percentage.schema";
import type {
    QueryForecastHistoryDTO,
    ResponseForecastHistoryDTO,
} from "@erp/shared/forecast/settings/history.schema";

const BASE = "/forecast/settings";

/** Group delete returns a canonical mutation response (spec §10.1). */
export interface SettingsMutationResponse {
    message: string;
}

type SearchParams = Record<string, string | number | boolean | null | undefined>;

/* ─── GLOBAL SETTINGS ───────────────────────────────────────────────────────── */

export const getGlobalSettings = (): Promise<ResponseForecastSettingDTO> =>
    apiFetch<ResponseForecastSettingDTO>(`${BASE}`);

export const updateGlobalSettings = (
    body: RequestForecastSettingDTO,
): Promise<ResponseForecastSettingDTO> =>
    apiFetch<ResponseForecastSettingDTO>(`${BASE}`, { method: "PUT", json: body });

/* ─── FG GROUPS ─────────────────────────────────────────────────────────────── */

export const listGroups = (
    params: QueryForecastGroupDTO = {},
): Promise<PaginatedResponse<ResponseForecastGroupSummaryDTO, QueryForecastGroupDTO>> =>
    apiFetch<PaginatedResponse<ResponseForecastGroupSummaryDTO, QueryForecastGroupDTO>>(`${BASE}/groups`, {
        searchParams: params as SearchParams,
    });

export const getGroup = (id: string): Promise<ResponseForecastGroupDTO> =>
    apiFetch<ResponseForecastGroupDTO>(`${BASE}/groups/${encodeURIComponent(id)}`);

export const createGroup = (
    body: Omit<RequestForecastGroupDTO, "version">,
): Promise<ResponseForecastGroupDTO> =>
    apiFetch<ResponseForecastGroupDTO>(`${BASE}/groups`, { method: "POST", json: body });

export const updateGroup = (
    id: string,
    body: RequestForecastGroupDTO & Required<Pick<RequestForecastGroupDTO, "version">>,
): Promise<ResponseForecastGroupDTO> =>
    apiFetch<ResponseForecastGroupDTO>(`${BASE}/groups/${encodeURIComponent(id)}`, {
        method: "PUT",
        json: body,
    });

export const deleteGroup = (id: string): Promise<SettingsMutationResponse> =>
    apiFetch<SettingsMutationResponse>(`${BASE}/groups/${encodeURIComponent(id)}`, {
        method: "DELETE",
    });

/* ─── FG OPTIONS ────────────────────────────────────────────────────────────── */

export const listFgOptions = (
    params: QueryForecastFgOptionDTO = {},
): Promise<PaginatedResponse<ResponseForecastFgOptionDTO, QueryForecastFgOptionDTO>> =>
    apiFetch<PaginatedResponse<ResponseForecastFgOptionDTO, QueryForecastFgOptionDTO>>(`${BASE}/fg-options`, {
        searchParams: params as SearchParams,
    });

/* ─── BOOTSTRAP ─────────────────────────────────────────────────────────────── */

export const previewBootstrap = (
    body: RequestForecastBootstrapDTO,
): Promise<ResponseForecastBootstrapDTO> =>
    apiFetch<ResponseForecastBootstrapDTO>(`${BASE}/groups/bootstrap-preview`, {
        method: "POST",
        json: body,
    });

export const confirmBootstrap = (
    body: { groups: RequestForecastBootstrapCandidateDTO[]; reason?: string },
): Promise<ResponseForecastBootstrapConfirmDTO> =>
    apiFetch<ResponseForecastBootstrapConfirmDTO>(`${BASE}/groups/bootstrap-confirm`, {
        method: "POST",
        json: body,
    });

/* ─── PERCENTAGES ───────────────────────────────────────────────────────────── */

export const getPercentages = (
    params: QueryForecastPercentageDTO,
): Promise<ResponseForecastPercentageDTO[]> =>
    apiFetch<ResponseForecastPercentageDTO[]>(`${BASE}/percentages`, {
        searchParams: params as SearchParams,
    });

export const updatePercentages = (
    body: RequestForecastPercentageDTO,
): Promise<ResponseForecastPercentageDTO[]> =>
    apiFetch<ResponseForecastPercentageDTO[]>(`${BASE}/percentages`, { method: "PUT", json: body });

/* ─── HISTORY ───────────────────────────────────────────────────────────────── */

export const listHistory = (
    params: QueryForecastHistoryDTO = {},
): Promise<PaginatedResponse<ResponseForecastHistoryDTO, QueryForecastHistoryDTO>> =>
    apiFetch<PaginatedResponse<ResponseForecastHistoryDTO, QueryForecastHistoryDTO>>(`${BASE}/history`, {
        searchParams: params as SearchParams,
    });
