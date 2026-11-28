import { apiFetch } from "@/lib/api";
import type {
    RequestOutletCreateDTO,
    RequestOutletDTO,
    ResponseOutletDTO,
    QueryOutletDTO,
} from "@erp/shared/outlet/outlet.schema";

const BASE = "/outlet";

export type OutletListResult = {
    items: ResponseOutletDTO[];
    total: number;
    page: number;
    take: number;
};

// Project a QueryOutletDTO down to primitives apiFetch can serialise. Nullish
// values are dropped by apiFetch; `trash:false` never reaches the wire so the
// active-list intent stays explicit.
type QueryParams = Record<string, string | number | boolean | null | undefined>;
const toParams = (q: QueryOutletDTO = {}): QueryParams => ({
    search: q.search,
    type: q.type,
    sortBy: q.sortBy,
    sortOrder: q.sortOrder,
    trash: q.trash ? true : undefined,
    page: q.page,
    take: q.take,
});

// ─── READ ──────────────────────────────────────────────────────────
export const list = (params: QueryOutletDTO = {}): Promise<OutletListResult> =>
    apiFetch(BASE, { searchParams: toParams(params) });

export const detail = (slug: string): Promise<ResponseOutletDTO> =>
    apiFetch(`${BASE}/${slug}`);

// ─── WRITE ─────────────────────────────────────────────────────────
export const create = (body: RequestOutletCreateDTO): Promise<ResponseOutletDTO> =>
    apiFetch(BASE, { method: "POST", json: body });

// PUT on the slug; the BE applies UpdateOutletSchema (no supplier field). Like warehouse,
// the slug is write-once — a `name` change does NOT re-slug the row. `code` is
// likewise preserved when absent/null (`data.code ?? undefined` on the BE).
export const update = (
    slug: string,
    body: Partial<RequestOutletDTO>,
): Promise<ResponseOutletDTO> =>
    apiFetch(`${BASE}/${slug}`, { method: "PUT", json: body });

// ─── ACTION (trash lifecycle) ──────────────────────────────────────
// Endpoint shapes follow the BE route/controller SOURCE — same lifecycle as
// warehouse/RM: soft-delete DELETE /:slug → {deleted:true}; restore PATCH
// /restore/:slug → {restored:true}; purge DELETE /clean → {deleted:N}.
export const softDelete = (slug: string): Promise<{ deleted: boolean }> =>
    apiFetch(`${BASE}/${slug}`, { method: "DELETE" });

export const restore = (slug: string): Promise<{ restored: boolean }> =>
    apiFetch(`${BASE}/restore/${slug}`, { method: "PATCH" });

// Permanently delete every trashed outlet (purge). Gated `outlet:delete`.
export const clean = (): Promise<{ deleted: number }> =>
    apiFetch(`${BASE}/clean`, { method: "DELETE" });
