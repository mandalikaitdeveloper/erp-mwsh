import { RequestRMReportSchema, ResponseRMReportSchema, type RequestRMReportDTO, type ResponseRMReportDTO } from "@erp/shared/inventory/rm/rm.schema";
import { apiFetch, apiFetchBlob } from "@/lib/api";
import type { RequestRMDTO, ResponseRMDTO, RequestRMBulkForecastDTO } from "@erp/shared/inventory/rm/rm.schema";
import type { ResponseRMExportRowsDTO } from "@erp/shared/inventory/rm/rm.schema";
import type { RequestRMStatusDTO } from "@erp/shared/inventory/rm/rm.schema";
import type { RequestAddFGRoleDTO, ResponseItemRoleDTO } from "@erp/shared/inventory/item/item.schema";
import type { ItemStatusEnumDTO } from "@erp/shared";
import type { QueryRMDTO } from "./rm.schema";

const BASE = "/inventory/rm";

export type RMListResult = {
    items: ResponseRMDTO[];
    total: number;
    page: number;
    take: number;
};

// Project a QueryRMDTO down to primitives apiFetch can serialise. Nullish values
// are dropped by apiFetch; `trash:false` never reaches the wire so the
// active-list intent stays explicit.
type QueryParams = Record<string, string | number | boolean | null | undefined>;
const toParams = (q: QueryRMDTO = {}): QueryParams => ({
    category_slug: q.category_slug,
    unit_slug: q.unit_slug,
    supplier_slug: q.supplier_slug,
    search: q.search,
    sortBy: q.sortBy,
    sortOrder: q.sortOrder,
    trash: q.trash ? true : undefined,
    is_others: q.is_others,
    status: q.status,
    sku: q.sku,
    visibleColumns: q.visibleColumns || undefined,
    page: q.page,
    take: q.take,
});

// ─── READ ──────────────────────────────────────────────────────────
export const list = (params: QueryRMDTO = {}): Promise<RMListResult> =>
    apiFetch(BASE, { searchParams: toParams(params) });

export const detail = (slug: string): Promise<ResponseRMDTO> =>
    apiFetch(`${BASE}/${slug}`);

// ─── WRITE ─────────────────────────────────────────────────────────
export const create = (body: RequestRMDTO): Promise<ResponseRMDTO> =>
    apiFetch(BASE, { method: "POST", json: body });

// PUT on the slug; the BE applies RequestRMSchema.partial() with its own supplier row cap. A `name` change
// re-slugs the row, so callers must adopt the slug from the response.
export const update = (
    slug: string,
    body: Partial<RequestRMDTO>,
): Promise<ResponseRMDTO> =>
    apiFetch(`${BASE}/${slug}`, { method: "PUT", json: body });

// IM3: an RM item has a status. The route needs `inventory:rm:write`; the server checks the keys of the other roles.
export const changeStatus = (slug: string, status: ItemStatusEnumDTO): Promise<ResponseRMDTO> => {
    const body: RequestRMStatusDTO = { status };
    return apiFetch(`${BASE}/status/${slug}`, { method: "PATCH", json: body });
};

// FG role (IM2): add or re-activate the FG role of an RM item, or soft-remove it. Both answer with the
// item and its active roles, so the caller can refresh both menus (IM20).
export const addFgRole = (slug: string, body: RequestAddFGRoleDTO): Promise<ResponseItemRoleDTO> =>
    apiFetch(`${BASE}/${slug}/fg-role`, { method: "POST", json: body });

export const removeFgRole = (slug: string): Promise<ResponseItemRoleDTO> =>
    apiFetch(`${BASE}/${slug}/fg-role`, { method: "DELETE" });

// ─── ACTION (trash lifecycle) ──────────────────────────────────────
// Endpoint shapes follow the BE route/controller SOURCE: soft-delete returns
// `{deleted:true}`, restore is `PATCH /restore/:slug` → `{restored:true}`, force
// is `DELETE /force/:slug` → `{deleted:true}`, and clean purges the whole trash.
export const softDelete = (slug: string): Promise<{ deleted: boolean }> =>
    apiFetch(`${BASE}/${slug}`, { method: "DELETE" });

export const restore = (slug: string): Promise<{ restored: boolean }> =>
    apiFetch(`${BASE}/restore/${slug}`, { method: "PATCH" });

export const hardDelete = (slug: string): Promise<{ deleted: boolean }> =>
    apiFetch(`${BASE}/force/${slug}`, { method: "DELETE" });

export const clean = (): Promise<{ deleted: number }> =>
    apiFetch(`${BASE}/clean`, { method: "DELETE" });

// ─── BULK ──────────────────────────────────────────────────────────
export const bulkForecast = (body: RequestRMBulkForecastDTO): Promise<{ affected: number }> =>
    apiFetch(`${BASE}/forecast-eligibility`, { method: "PATCH", json: body });

// ─── EXPORT ────────────────────────────────────────────────────────
// Raw CSV blob through the apiFetch auth pipeline (401 refresh + cookie).
// BE `GET /inventory/rm/export` (perm `inventory:rm:read`) exports ALL rows
// matching the current filter (search/category_slug/unit_slug/supplier_slug/
// sortBy/sortOrder/trash), ignoring pagination and capping at 50k rows (400 with
// an Indonesian message past the cap). page/take are dropped so the all-rows
// intent is explicit; the SLUG identity column round-trips back into import.
export const exportCsv = (params: QueryRMDTO = {}): Promise<Blob> =>
    apiFetchBlob(`${BASE}/export`, {
        searchParams: toParams({ ...params, page: undefined, take: undefined }),
        headers: { Accept: "text/csv" },
    });

// JSON counterpart of exportCsv — same filter/column semantics, used by the
// print column-picker instead of a CSV download.
export const exportRows = (params: QueryRMDTO = {}): Promise<ResponseRMExportRowsDTO> =>
    apiFetch(`${BASE}/export/print`, {
        searchParams: toParams({ ...params, page: undefined, take: undefined }),
    });

export const exportReportCsv = async (body: RequestRMReportDTO): Promise<Blob> =>
    apiFetchBlob(`${BASE}/report/csv`, { method: "POST", json: RequestRMReportSchema.parse(body) });

export const report = async (body: RequestRMReportDTO): Promise<ResponseRMReportDTO> =>
    ResponseRMReportSchema.parse(await apiFetch<unknown>(`${BASE}/report/print`, {
        method: "POST", json: RequestRMReportSchema.parse(body),
    }));
