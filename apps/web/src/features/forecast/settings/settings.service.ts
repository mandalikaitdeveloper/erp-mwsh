import { apiFetch } from "@/lib/api";
import { z } from "zod";
import { LIST_TAKE_MAX } from "@erp/shared/lib/boundary";
import type { PaginatedResponse } from "@erp/shared";
import { ResponseForecastSettingSchema } from "@erp/shared/forecast/settings/settings.schema";
import type {
    RequestForecastHorizonDTO,
    RequestForecastSettingDTO,
    ResponseForecastSettingDTO,
} from "@erp/shared/forecast/settings/settings.schema";
import {
    QueryForecastGroupSchema,
    ResponseForecastGroupSchema,
    ResponseForecastGroupSummarySchema,
} from "@erp/shared/forecast/settings/group.schema";
import type {
    QueryForecastGroupDTO,
    RequestForecastGroupDTO,
    ResponseForecastGroupDTO,
    ResponseForecastGroupSummaryDTO,
} from "@erp/shared/forecast/settings/group.schema";
import {
    QueryForecastItemOptionSchema,
    ResponseForecastItemOptionSchema,
} from "@erp/shared/forecast/settings/item-option.schema";
import type {
    QueryForecastItemOptionDTO,
    ResponseForecastItemOptionDTO,
} from "@erp/shared/forecast/settings/item-option.schema";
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
import {
    QueryForecastHistorySchema,
    ResponseForecastHistorySchema,
} from "@erp/shared/forecast/settings/history.schema";
import type {
    QueryForecastHistoryDTO,
    RequestForecastHistoryClearDTO,
    ResponseForecastHistoryDTO,
} from "@erp/shared/forecast/settings/history.schema";
import {
    ResponseForecastCountSchema,
    type ResponseForecastCountDTO,
} from "@erp/shared/forecast/forecast.schema";
import {
    ResponseForecastMutationSchema,
    type ResponseForecastMutationDTO,
} from "@erp/shared/forecast/forecast.schema";

const BASE = "/forecast/settings";

type SearchParams = Record<string, string | number | boolean | null | undefined>;

const StrictResponseQuerySchema = z.record(z.string(), z.unknown())
    .superRefine((value, ctx) => {
        for (const field of ["page", "take"] as const) {
            if (!(field in value)) {
                ctx.addIssue({ code: "custom", path: [field], message: `${field} wajib ada` });
            } else if (typeof value[field] !== "number") {
                ctx.addIssue({ code: "custom", path: [field], message: `${field} harus number` });
            }
        }
    });

const parseResponseQuery = <T>(data: unknown, canonicalSchema: z.ZodType<T>): T => {
    const rawQuery = StrictResponseQuerySchema.parse(data);
    return canonicalSchema.parse(rawQuery);
};

const parsePage = <T, Q extends object>(
    data: unknown,
    itemParser: z.ZodType<T>,
    queryParser: (query: unknown) => Q,
): PaginatedResponse<T, Q> => {
    const page = z.object({
        items: z.array(itemParser),
        total: z.number().int().nonnegative(),
        page: z.number().int().positive(),
        take: z.number().int().min(1).max(LIST_TAKE_MAX),
        query: z.unknown(),
    }).strict().parse(data);
    return { ...page, query: queryParser(page.query) };
};

/* ─── GLOBAL SETTINGS ───────────────────────────────────────────────────────── */

export const getGlobalSettings = async (): Promise<ResponseForecastSettingDTO> =>
    ResponseForecastSettingSchema.parse(await apiFetch<ResponseForecastSettingDTO>(`${BASE}`));

export const updateGlobalSettings = async (
    body: RequestForecastSettingDTO,
): Promise<ResponseForecastSettingDTO> =>
    ResponseForecastSettingSchema.parse(
        await apiFetch<ResponseForecastSettingDTO>(`${BASE}`, { method: "PUT", json: body }),
    );

/** Shared Forecast FG horizon (the same for every viewer); needs `forecast:horizon-settings`. */
export const updateForecastHorizon = async (
    body: RequestForecastHorizonDTO,
): Promise<ResponseForecastSettingDTO> =>
    ResponseForecastSettingSchema.parse(
        await apiFetch<ResponseForecastSettingDTO>(`${BASE}/horizon`, { method: "PUT", json: body }),
    );

/* ─── FG GROUPS ─────────────────────────────────────────────────────────────── */

export const listGroups = async (
    params: z.input<typeof QueryForecastGroupSchema> = {},
): Promise<PaginatedResponse<ResponseForecastGroupSummaryDTO, QueryForecastGroupDTO>> => {
    const parsed = QueryForecastGroupSchema.parse(params);
    const data = await apiFetch<PaginatedResponse<ResponseForecastGroupSummaryDTO, QueryForecastGroupDTO>>(
        `${BASE}/groups`,
        { searchParams: parsed as SearchParams },
    );
    return parsePage(data, ResponseForecastGroupSummarySchema, (query) =>
        parseResponseQuery(query, QueryForecastGroupSchema));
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

export const deleteGroup = async (id: string): Promise<ResponseForecastMutationDTO> =>
    ResponseForecastMutationSchema.parse(
        await apiFetch<ResponseForecastMutationDTO>(`${BASE}/groups/${encodeURIComponent(id)}`, {
            method: "DELETE",
        }),
    );

/* ─── FG OPTIONS ────────────────────────────────────────────────────────────── */

export const listItemOptions = async (
    params: z.input<typeof QueryForecastItemOptionSchema> = {},
): Promise<PaginatedResponse<ResponseForecastItemOptionDTO, QueryForecastItemOptionDTO>> => {
    const parsed = QueryForecastItemOptionSchema.parse(params);
    const data = await apiFetch<PaginatedResponse<ResponseForecastItemOptionDTO, QueryForecastItemOptionDTO>>(
        `${BASE}/item-options`,
        { searchParams: parsed as SearchParams },
    );
    return parsePage(data, ResponseForecastItemOptionSchema, (query) =>
        parseResponseQuery(query, QueryForecastItemOptionSchema));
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
    params: z.input<typeof QueryForecastHistorySchema> = {},
): Promise<PaginatedResponse<ResponseForecastHistoryDTO, QueryForecastHistoryDTO>> => {
    const parsed = QueryForecastHistorySchema.parse(params);
    const data = await apiFetch<PaginatedResponse<ResponseForecastHistoryDTO, QueryForecastHistoryDTO>>(
        `${BASE}/history`,
        { searchParams: parsed as SearchParams },
    );
    return parsePage(data, ResponseForecastHistorySchema, (query) =>
        parseResponseQuery(query, QueryForecastHistorySchema));
};

/* ─── CLEAR HISTORY ─────────────────────────────────────────────────────────── */

export const clearHistory = async (
    body: RequestForecastHistoryClearDTO,
): Promise<ResponseForecastCountDTO> =>
    ResponseForecastCountSchema.parse(
        await apiFetch<ResponseForecastCountDTO>(`${BASE}/history/clear`, { method: "POST", json: body }),
    );
