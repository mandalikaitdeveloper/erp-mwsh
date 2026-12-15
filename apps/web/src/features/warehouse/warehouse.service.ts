import { apiFetch } from "@/lib/api";
import type {
    RequestWarehouseDTO,
    RequestWarehouseMainDTO,
    UpdateWarehouseDTO,
    ResponseWarehouseDTO,
    QueryWarehouseDTO,
    ResponseCleanWarehouseDTO,
} from "@erp/shared/warehouse/warehouse.schema";

const BASE = "/warehouse";

export type WarehouseListResult = {
    items: ResponseWarehouseDTO[];
    total: number;
    page: number;
    take: number;
};

// Project a QueryWarehouseDTO down to primitives apiFetch can serialise. Nullish
// values are dropped by apiFetch; `trash:false` never reaches the wire so the
// active-list intent stays explicit.
type QueryParams = Record<string, string | number | boolean | null | undefined>;
const toParams = (q: QueryWarehouseDTO = {}): QueryParams => ({
    search: q.search,
    type: q.type,
    stock_role: q.stock_role,
    sortBy: q.sortBy,
    sortOrder: q.sortOrder,
    trash: q.trash ? true : undefined,
    page: q.page,
    take: q.take,
});

// ─── READ ──────────────────────────────────────────────────────────
export const list = (params: QueryWarehouseDTO = {}): Promise<WarehouseListResult> =>
    apiFetch(BASE, { searchParams: toParams(params) });

export const detail = (slug: string): Promise<ResponseWarehouseDTO> =>
    apiFetch(`${BASE}/${slug}`);

// ─── WRITE ─────────────────────────────────────────────────────────
export const create = (body: RequestWarehouseDTO): Promise<ResponseWarehouseDTO> =>
    apiFetch(BASE, { method: "POST", json: body });

// PUT on the slug; the BE applies RequestWarehouseSchema.partial(). The slug is
// write-once — `generateWarehouseSlug` runs only in create(), so a `name` change
// does NOT re-slug the row and the identity stays stable across updates.
export const update = (
    slug: string,
    body: UpdateWarehouseDTO,
): Promise<ResponseWarehouseDTO> =>
    apiFetch(`${BASE}/${slug}`, { method: "PUT", json: body });

// Move the main mark of one type to this Warehouse in one transaction (supply BR10).
// The answer is the target Warehouse with `main_kind`.
export const setMain = (
    slug: string,
    body: RequestWarehouseMainDTO,
): Promise<ResponseWarehouseDTO> =>
    apiFetch(`${BASE}/${slug}/main`, { method: "POST", json: body });

// ─── ACTION (trash lifecycle) ──────────────────────────────────────
// Endpoint shapes follow the BE route/controller SOURCE. Warehouse mirrors the
// RM route: soft-delete DELETE /:slug → {deleted:true}; restore PATCH
// /restore/:slug → {restored:true}; purge DELETE /clean → {deleted, skipped}.
//
// Supply guards (flamboyan 496581e): soft-delete 400s if the warehouse still
// supplies any ACTIVE outlet ("Gudang masih menjadi pemasok outlet aktif: …"),
// and clean 409s if a trashed warehouse is still referenced by an outlet. Both
// surface to the user via the mutations' onError → errorAtom toast.
export const softDelete = (slug: string): Promise<{ deleted: boolean }> =>
    apiFetch(`${BASE}/${slug}`, { method: "DELETE" });

export const restore = (slug: string): Promise<{ restored: boolean }> =>
    apiFetch(`${BASE}/restore/${slug}`, { method: "PATCH" });

// Permanently delete every trashed warehouse (purge). Gated `warehouse:delete`.
// The answer counts the deleted Warehouses and the kept ones (`skipped`, BR48).
export const clean = (): Promise<ResponseCleanWarehouseDTO> =>
    apiFetch(`${BASE}/clean`, { method: "DELETE" });
