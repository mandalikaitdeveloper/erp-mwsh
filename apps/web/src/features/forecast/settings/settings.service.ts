import { apiFetch } from "@/lib/api";
import { z } from "zod";
import type { PaginatedResponse } from "@erp/shared";
import { ResponseForecastSettingSchema } from "@erp/shared/forecast/settings/settings.schema";
import type {
    RequestForecastSettingDTO,
    ResponseForecastSettingDTO,
} from "@erp/shared/forecast/settings/settings.schema";
import {
    ResponseForecastGroupSchema,
    ResponseForecastGroupSummarySchema,
} from "@erp/shared/forecast/settings/group.schema";
import type {
    QueryForecastGroupDTO,
    RequestForecastGroupDTO,
    ResponseForecastGroupDTO,
    ResponseForecastGroupSummaryDTO,
} from "@erp/shared/forecast/settings/group.schema";
import { ResponseForecastFgOptionSchema } from "@erp/shared/forecast/settings/fg-option.schema";
import type {
    QueryForecastFgOptionDTO,
    ResponseForecastFgOptionDTO,
} from "@erp/shared/forecast/settings/fg-option.schema";
import {
    ResponseForecastBootstrapConfirmSchema,
    ResponseForecastBootstrapSchema,
} from "@erp/shared/forecast/settings/bootstrap.schema";
import type {
    RequestForecastBootstrapDTO,
    RequestForecastBootstrapCandidateDTO,
    ResponseForecastBootstrapDTO,
    ResponseForecastBootstrapConfirmDTO,
} from "@erp/shared/forecast/settings/bootstrap.schema";
import { ResponseForecastPercentageSchema } from "@erp/shared/forecast/settings/percentage.schema";
import type {
    QueryForecastPercentageDTO,
    RequestForecastPercentageDTO,
    ResponseForecastPercentageDTO,
} from "@erp/shared/forecast/settings/percentage.schema";
import { ResponseForecastHistorySchema } from "@erp/shared/forecast/settings/history.schema";
import type {
    QueryForecastHistoryDTO,
    ResponseForecastHistoryDTO,
} from "@erp/shared/forecast/settings/history.schema";
import { ResponseForecastMutationSchema } from "@erp/shared/forecast/forecast.schema";

const BASE = "/forecast/settings";

/** Group delete returns a canonical mutation response (spec §10.1). */
export type SettingsMutationResponse = { message: string };

type SearchParams = Record<string, string | number | boolean | null | undefined>;

/**
 * Validate a paginated envelope's items with the shared item schema at the
 * boundary — `PaginatedResponse` is only a compile-time shape, so each item is
 * read-parsed here. The envelope fields (`total/page/take/query`) are echoed
 * verbatim from the server.
 */
function parseItems<T>(
    items: T[],
    schema: z.ZodType<T>,
): T[] {
    return items.map((item) => schema.parse(item));
}

/* ─── GLOBAL SETTINGS ───────────────────────────────────────────────────────── */

export const getGlobalSettings = async (): Promise<ResponseForecastSettingDTO> =>
    ResponseForecastSettingSchema.parse(await apiFetch<ResponseForecastSettingDTO>(`${BASE}`));

export const updateGlobalSettings = async (
    body: RequestForecastSettingDTO,
): Promise<ResponseForecastSettingDTO> =>
    ResponseForecastSettingSchema.parse(
        await apiFetch<ResponseForecastSettingDTO>(`${BASE}`, { method: "PUT", json: body }),
    );

/* ─── FG GROUPS ─────────────────────────────────────────────────────────────── */

export const listGroups = async (
    params: QueryForecastGroupDTO = {},
): Promise<PaginatedResponse<ResponseForecastGroupSummaryDTO, QueryForecastGroupDTO>> => {
    const data = await apiFetch<PaginatedResponse<ResponseForecastGroupSummaryDTO, QueryForecastGroupDTO>>(
        `${BASE}/groups`,
        { searchParams: params as SearchParams },
    );
    return { ...data, items: parseItems(data.items, ResponseForecastGroupSummarySchema) };
};

export const getGroup = async (id: string): Promise<ResponseForecastGroupDTO> =>
    ResponseForecastGroupSchema.parse(
        await apiFetch<ResponseForecastGroupDTO>(`${BASE}/groups/${encodeURIComponent(id)}`),
    );

export const createGroup = async (
    body: Omit<RequestForecastGroupDTO, "version">,
): Promise<ResponseForecastGroupDTO> =>
    ResponseForecastGroupSchema.parse(
        await apiFetch<ResponseForecastGroupDTO>(`${BASE}/groups`, { method: "POST", json: body }),
    );

export const updateGroup = async (
    id: string,
    body: RequestForecastGroupDTO & Required<Pick<RequestForecastGroupDTO, "version">>,
): Promise<ResponseForecastGroupDTO> =>
    ResponseForecastGroupSchema.parse(
        await apiFetch<ResponseForecastGroupDTO>(`${BASE}/groups/${encodeURIComponent(id)}`, {
            method: "PUT",
            json: body,
        }),
    );

export const deleteGroup = async (id: string): Promise<SettingsMutationResponse> =>
    ResponseForecastMutationSchema.parse(
        await apiFetch<SettingsMutationResponse>(`${BASE}/groups/${encodeURIComponent(id)}`, {
            method: "DELETE",
        }),
    );

/* ─── FG OPTIONS ────────────────────────────────────────────────────────────── */

export const listFgOptions = async (
    params: QueryForecastFgOptionDTO = {},
): Promise<PaginatedResponse<ResponseForecastFgOptionDTO, QueryForecastFgOptionDTO>> => {
    const data = await apiFetch<PaginatedResponse<ResponseForecastFgOptionDTO, QueryForecastFgOptionDTO>>(
        `${BASE}/fg-options`,
        { searchParams: params as SearchParams },
    );
    return { ...data, items: parseItems(data.items, ResponseForecastFgOptionSchema) };
};

/* ─── BOOTSTRAP ─────────────────────────────────────────────────────────────── */

export const previewBootstrap = async (
    body: RequestForecastBootstrapDTO,
): Promise<ResponseForecastBootstrapDTO> =>
    ResponseForecastBootstrapSchema.parse(
        await apiFetch<ResponseForecastBootstrapDTO>(`${BASE}/groups/bootstrap-preview`, {
            method: "POST",
            json: body,
        }),
    );

export const confirmBootstrap = async (
    body: { groups: RequestForecastBootstrapCandidateDTO[]; reason?: string },
): Promise<ResponseForecastBootstrapConfirmDTO> =>
    ResponseForecastBootstrapConfirmSchema.parse(
        await apiFetch<ResponseForecastBootstrapConfirmDTO>(`${BASE}/groups/bootstrap-confirm`, {
            method: "POST",
            json: body,
        }),
    );

/* ─── PERCENTAGES ───────────────────────────────────────────────────────────── */

export const getPercentages = async (
    params: QueryForecastPercentageDTO,
): Promise<ResponseForecastPercentageDTO[]> =>
    ResponseForecastPercentageSchema.array().parse(
        await apiFetch<ResponseForecastPercentageDTO[]>(`${BASE}/percentages`, {
            searchParams: params as SearchParams,
        }),
    );

export const updatePercentages = async (
    body: RequestForecastPercentageDTO,
): Promise<ResponseForecastPercentageDTO[]> =>
    ResponseForecastPercentageSchema.array().parse(
        await apiFetch<ResponseForecastPercentageDTO[]>(`${BASE}/percentages`, {
            method: "PUT",
            json: body,
        }),
    );

/* ─── HISTORY ───────────────────────────────────────────────────────────────── */

export const listHistory = async (
    params: QueryForecastHistoryDTO = {},
): Promise<PaginatedResponse<ResponseForecastHistoryDTO, QueryForecastHistoryDTO>> => {
    const data = await apiFetch<PaginatedResponse<ResponseForecastHistoryDTO, QueryForecastHistoryDTO>>(
        `${BASE}/history`,
        { searchParams: params as SearchParams },
    );
    return { ...data, items: parseItems(data.items, ResponseForecastHistorySchema) };
};