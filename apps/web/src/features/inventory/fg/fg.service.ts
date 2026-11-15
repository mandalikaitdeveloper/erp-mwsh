import { RequestFGReportSchema, ResponseFGReportSchema, type RequestFGReportDTO, type ResponseFGReportDTO } from "@erp/shared/inventory/fg/fg.schema";
import { apiFetch, apiFetchBlob } from "@/lib/api";
import type { RequestFGDTO, ResponseFGDTO, QueryFGDTO } from "./fg.schema";
import type { ItemStatusEnumDTO } from "@erp/shared";
import type { RequestAddRMRoleDTO, ResponseItemRoleDTO } from "@erp/shared/inventory/item/item.schema";
import type { ResponseFGExportRowsDTO, RequestFGBulkForecastDTO, RequestFGBulkStatusDTO, ResponseFGBulkStatusDTO } from "@erp/shared/inventory/fg/fg.schema";
import type { RequestFGGroupingChangeDTO } from "@erp/shared/inventory/fg/grouping/grouping.schema";
import type { ResponseFGDeleteDTO } from "@erp/shared/inventory/fg/fg.schema";
import { ResponseFGCleanSchema, type ResponseFGCleanDTO } from "@erp/shared/inventory/fg/fg.schema";

const BASE = "/inventory/fg";

export type FGListResult = {
    items: ResponseFGDTO[];
    total: number;
    page: number;
    take: number;
};

// Project a QueryFGDTO down to the primitive params the BE understands. Nullish
// values are dropped by `apiFetch`; FE-only/undefined fields and `trash:false`
// never reach the wire.
type QueryParams = Record<string, string | number | boolean | null | undefined>;
const toParams = (q: QueryFGDTO = {}): QueryParams => ({
    category_id: q.category_id,
    category_slug: q.category_slug,
    size_id: q.size_id,
    size: q.size,
    unit_id: q.unit_id,
    gender: q.gender,
    status: q.status,
    exclude_status: q.exclude_status,
    is_others: q.is_others,
    trash: q.trash ? true : undefined,
    search: q.search,
    sortBy: q.sortBy,
    sortOrder: q.sortOrder,
    page: q.page,
    take: q.take,
    visibleColumns: q.visibleColumns,
});

export const list = (params: QueryFGDTO = {}): Promise<FGListResult> =>
    apiFetch(BASE, { searchParams: toParams(params) });

export const detail = (slug: string): Promise<ResponseFGDTO> =>
    apiFetch(`${BASE}/${slug}`);

export const create = (body: RequestFGDTO): Promise<ResponseFGDTO> =>
    apiFetch(BASE, { method: "POST", json: body });

// Update is a PATCH on the slug; the BE applies `RequestFGSchema.partial()`.
export const update = (slug: string, body: Partial<Omit<RequestFGDTO, "forecast_group">> & { forecast_group_change?: RequestFGGroupingChangeDTO }): Promise<ResponseFGDTO> =>
    apiFetch(`${BASE}/${slug}`, { method: "PATCH", json: body });

// Lifecycle uses the shared item status enum (IM3). The BE takes the target
// status as a query param on PATCH /status/:slug and returns the updated FG.
export const changeStatus = (
    slug: string,
    status: ItemStatusEnumDTO,
): Promise<ResponseFGDTO> =>
    apiFetch(`${BASE}/status/${slug}`, {
        method: "PATCH",
        searchParams: { status },
    });

// ─── BULK ──────────────────────────────────────────────────────────
export const changeBulkStatus = (body: RequestFGBulkStatusDTO): Promise<ResponseFGBulkStatusDTO> =>
    apiFetch(`${BASE}/bulk/status`, { method: "PATCH", json: body });

export const bulkForecast = (body: RequestFGBulkForecastDTO): Promise<{ affected: number }> =>
    apiFetch(`${BASE}/forecast-eligibility`, { method: "PATCH", json: body });

// RM role (IM2): add or re-activate the RM role of an FG item, or soft-remove it. Both answer with the
// item and its active roles, so the caller can refresh both menus (IM20).
export const addRmRole = (slug: string, body: RequestAddRMRoleDTO): Promise<ResponseItemRoleDTO> =>
    apiFetch(`${BASE}/${slug}/rm-role`, { method: "POST", json: body });

export const removeRmRole = (slug: string): Promise<ResponseItemRoleDTO> =>
    apiFetch(`${BASE}/${slug}/rm-role`, { method: "DELETE" });

// Soft-delete → trash. The item leaves every menu (IM5). Restore brings it back to active.
export const softDelete = (slug: string): Promise<ResponseFGDeleteDTO> =>
    apiFetch(`${BASE}/${slug}`, { method: "DELETE" });

export const restore = (slug: string): Promise<ResponseFGDTO> =>
    apiFetch(`${BASE}/restore/${slug}`, { method: "PATCH" });

// Purge trash while keeping FGs with finalized forecasts. Gated `inventory:fg:delete`.
export const clean = (): Promise<ResponseFGCleanDTO> =>
    apiFetch<ResponseFGCleanDTO>(`${BASE}/clean`, { method: "DELETE" })
        .then((response) => ResponseFGCleanSchema.parse(response));

// Export CSV: raw blob through the apiFetch auth pipeline (401 refresh + cookie).
// BE `GET /export` exports ALL rows matching the filter (ignores pagination,
// caps at 50k); page/take are dropped so the all-rows intent is explicit.
export const exportCsv = (params: QueryFGDTO = {}): Promise<Blob> =>
    apiFetchBlob(`${BASE}/export`, {
        searchParams: toParams({ ...params, page: undefined, take: undefined }),
        headers: { Accept: "text/csv" },
    });

// JSON counterpart of exportCsv — same filter/column semantics, used by the
// print column-picker instead of a CSV download.
export const exportRows = (params: QueryFGDTO = {}): Promise<ResponseFGExportRowsDTO> =>
    apiFetch(`${BASE}/export/print`, {
        searchParams: toParams({ ...params, page: undefined, take: undefined }),
    });

export const exportReportCsv = async (body: RequestFGReportDTO): Promise<Blob> =>
    apiFetchBlob(`${BASE}/report/csv`, { method: "POST", json: RequestFGReportSchema.parse(body) });

export const report = async (body: RequestFGReportDTO): Promise<ResponseFGReportDTO> =>
    ResponseFGReportSchema.parse(await apiFetch<unknown>(`${BASE}/report/print`, {
        method: "POST", json: RequestFGReportSchema.parse(body),
    }));
