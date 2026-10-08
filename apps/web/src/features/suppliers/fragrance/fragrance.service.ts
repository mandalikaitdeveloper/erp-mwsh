import { RequestSupplierReportSchema, ResponseSupplierReportSchema, type RequestSupplierReportDTO, type ResponseSupplierReportDTO } from "@erp/shared/suppliers/supplier.schema";
import { apiFetch, apiFetchBlob } from "@/lib/api";
import type {
    RequestFragranceDTO,
    ResponseFragranceDTO,
    QueryFragranceDTO,
    ResponseFragranceExportRowsDTO,
} from "./fragrance.schema";

// The fragrance sub-module is mounted under the supplier route:
// `/api/app/suppliers/fragrance`. Same contract as the supplier master, scoped
// to `is_fragrance:true` rows on the BE side.
const BASE = "/suppliers/fragrance";

export type FragranceListResult = {
    items: ResponseFragranceDTO[];
    total: number;
    page: number;
    take: number;
};

// Project a QueryFragranceDTO down to primitives apiFetch can serialise. Nullish
// values are dropped by apiFetch; `trash:false` never reaches the wire so the
// active-list intent stays explicit.
type QueryParams = Record<string, string | number | boolean | null | undefined>;
const toParams = (q: QueryFragranceDTO = {}): QueryParams => ({
    search: q.search,
    sortBy: q.sortBy,
    sortOrder: q.sortOrder,
    trash: q.trash ? true : undefined,
    page: q.page,
    take: q.take,
    visibleColumns: q.visibleColumns,
});

// ─── READ ──────────────────────────────────────────────────────────
export const list = (params: QueryFragranceDTO = {}): Promise<FragranceListResult> =>
    apiFetch(BASE, { searchParams: toParams(params) });

export const detail = (slug: string): Promise<ResponseFragranceDTO> =>
    apiFetch(`${BASE}/${slug}`);

// ─── WRITE ─────────────────────────────────────────────────────────
export const create = (body: RequestFragranceDTO): Promise<ResponseFragranceDTO> =>
    apiFetch(BASE, { method: "POST", json: body });

// PUT on the slug; the BE applies RequestFragranceSchema.partial(). A `name`
// change re-slugs the row, so callers must adopt the slug from the response.
export const update = (
    slug: string,
    body: Partial<RequestFragranceDTO>,
): Promise<ResponseFragranceDTO> =>
    apiFetch(`${BASE}/${slug}`, { method: "PUT", json: body });

// ─── ACTION (trash lifecycle) ──────────────────────────────────────
// Endpoint shapes follow the BE fragrance route/controller SOURCE (identical to
// the supplier master): soft-delete returns `{deleted:true}`, restore is
// `POST /:slug/restore` → `{restored:true}`, clean is `DELETE /trash/clean`.
export const softDelete = (slug: string): Promise<{ deleted: boolean }> =>
    apiFetch(`${BASE}/${slug}`, { method: "DELETE" });

export const restore = (slug: string): Promise<{ restored: boolean }> =>
    apiFetch(`${BASE}/${slug}/restore`, { method: "POST" });

// Permanently delete every trashed fragrance supplier (purge). Gated
// `supplier:fragrance:delete`.
export const clean = (): Promise<{ deleted: number }> =>
    apiFetch(`${BASE}/trash/clean`, { method: "DELETE" });

// ─── EXPORT (JSON — print column-picker) ────────────────────────────
// GET /suppliers/fragrance/export/print returns { columns, rows } for the
// FE print dialog column picker. Same filter contract as exportCsv (page/take
// dropped).
export const exportRows = (
    params: QueryFragranceDTO = {},
): Promise<ResponseFragranceExportRowsDTO> =>
    apiFetch(`${BASE}/export/print`, {
        searchParams: toParams({ ...params, page: undefined, take: undefined }),
    });

// ─── EXPORT (CSV) ───────────────────────────────────────────────────
// Raw CSV blob (identical shape to the supplier master export). BE
// `GET /suppliers/fragrance/export` (perm `supplier:fragrance:read`) exports
// ALL is_fragrance rows matching the current filter, capping at 50k. page/take
// are dropped; `visibleColumns` selects a column subset — see `SupplierExportButton`.
export const exportCsv = (params: QueryFragranceDTO = {}): Promise<Blob> =>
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
