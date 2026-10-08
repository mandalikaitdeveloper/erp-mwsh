import { RequestSupplierReportSchema, ResponseSupplierReportSchema, type RequestSupplierReportDTO, type ResponseSupplierReportDTO } from "@erp/shared/suppliers/supplier.schema";
import { apiFetch, apiFetchBlob } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type {
    RequestSupplierDTO,
    ResponseSupplierDTO,
    QuerySupplierDTO,
    ResponseSupplierExportRowsDTO,
} from "./supplier.schema";

const BASE = "/suppliers";

// Project a QuerySupplierDTO down to primitives apiFetch can serialise. Nullish
// values are dropped by apiFetch; `trash:false` never reaches the wire so the
// active-list intent stays explicit.
type QueryParams = Record<string, string | number | boolean | null | undefined>;
const toParams = (q: QuerySupplierDTO = {}): QueryParams => ({
    search: q.search,
    source: q.source,
    sortBy: q.sortBy,
    sortOrder: q.sortOrder,
    trash: q.trash ? true : undefined,
    page: q.page,
    take: q.take,
    visibleColumns: q.visibleColumns,
});

// ─── READ ──────────────────────────────────────────────────────────
export const list = (params: QuerySupplierDTO = {}): Promise<PaginatedResponse<ResponseSupplierDTO, QuerySupplierDTO>> =>
    apiFetch<PaginatedResponse<ResponseSupplierDTO, QuerySupplierDTO>>(BASE, { searchParams: toParams(params) });

export const detail = (slug: string): Promise<ResponseSupplierDTO> =>
    apiFetch(`${BASE}/${slug}`);

// ─── WRITE ─────────────────────────────────────────────────────────
export const create = (body: RequestSupplierDTO): Promise<ResponseSupplierDTO> =>
    apiFetch(BASE, { method: "POST", json: body });

// PUT on the slug; the BE applies RequestSupplierSchema.partial(). A `name`
// change re-slugs the row, so callers must adopt the slug from the response.
export const update = (
    slug: string,
    body: Partial<RequestSupplierDTO>,
): Promise<ResponseSupplierDTO> =>
    apiFetch(`${BASE}/${slug}`, { method: "PUT", json: body });

// ─── ACTION (trash lifecycle) ──────────────────────────────────────
// Endpoint shapes follow the BE route/controller SOURCE, not the FE doc (which
// is stale): clean is `/trash/clean`, soft-delete returns `{deleted:true}`,
// restore is `POST /:slug/restore` → `{restored:true}`, and the bulk handlers
// return `{count}`.
export const softDelete = (slug: string): Promise<{ deleted: boolean }> =>
    apiFetch(`${BASE}/${slug}`, { method: "DELETE" });

export const restore = (slug: string): Promise<{ restored: boolean }> =>
    apiFetch(`${BASE}/${slug}/restore`, { method: "POST" });

// Permanently delete every trashed supplier (purge). Gated `supplier:delete`.
export const clean = (): Promise<{ deleted: number }> =>
    apiFetch(`${BASE}/trash/clean`, { method: "DELETE" });

// ─── EXPORT (JSON — print column-picker) ────────────────────────────
// GET /suppliers/export/print returns { columns, rows } for the FE print
// dialog column picker. Same filter contract as exportCsv (page/take dropped).
export const exportRows = (params: QuerySupplierDTO = {}): Promise<ResponseSupplierExportRowsDTO> =>
    apiFetch(`${BASE}/export/print`, {
        searchParams: toParams({ ...params, page: undefined, take: undefined }),
    });

// ─── EXPORT (CSV) ───────────────────────────────────────────────────
// Raw CSV blob through the apiFetch auth pipeline (401 refresh + cookie).
// BE `GET /export` (perm `supplier:read`) exports ALL rows matching the
// current filter (search/sortBy/sortOrder/trash), ignoring pagination and
// capping at 50k rows (400 with an Indonesian message past the cap). page/take
// are dropped so the all-rows intent is explicit. `visibleColumns` selects a
// column subset — see `SupplierExportButton`.
export const exportCsv = (params: QuerySupplierDTO = {}): Promise<Blob> =>
    apiFetchBlob(`${BASE}/export`, {
        searchParams: toParams({ ...params, page: undefined, take: undefined }),
        headers: { Accept: "text/csv" },
    });

export const exportReportCsv = async (body: RequestSupplierReportDTO): Promise<Blob> =>
    apiFetchBlob(`${BASE}/report/csv`, { method: "POST", json: RequestSupplierReportSchema.parse(body) });

export const report = async (body: RequestSupplierReportDTO): Promise<ResponseSupplierReportDTO> =>
    ResponseSupplierReportSchema.parse(await apiFetch<unknown>(`${BASE}/report/print`, {
        method: "POST", json: RequestSupplierReportSchema.parse(body),
    }));
