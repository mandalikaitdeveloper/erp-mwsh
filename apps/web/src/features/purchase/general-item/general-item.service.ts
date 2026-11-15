import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type {
    QueryGeneralItemDTO,
    RequestGeneralItemDTO,
    RequestGeneralItemStatusDTO,
    RequestGeneralItemSuppliersDTO,
    ResponseGeneralItemDTO,
    ResponseGeneralItemSuppliersDTO,
} from "@erp/shared/purchase/general-item/general-item.schema";

const BASE = "/purchase/general-items";

// `trash:false` never reaches the wire; the default list is the active list.
export const list = (q: QueryGeneralItemDTO): Promise<PaginatedResponse<ResponseGeneralItemDTO, QueryGeneralItemDTO>> =>
    apiFetch<PaginatedResponse<ResponseGeneralItemDTO, QueryGeneralItemDTO>>(BASE, {
        searchParams: { ...q, trash: q.trash ? true : undefined },
    });

export const detail = (slug: string): Promise<ResponseGeneralItemDTO> =>
    apiFetch<ResponseGeneralItemDTO>(`${BASE}/${slug}`);

export const create = (body: RequestGeneralItemDTO): Promise<ResponseGeneralItemDTO> =>
    apiFetch<ResponseGeneralItemDTO>(BASE, { method: "POST", json: body });

export const update = (slug: string, body: Partial<RequestGeneralItemDTO>): Promise<ResponseGeneralItemDTO> =>
    apiFetch<ResponseGeneralItemDTO>(`${BASE}/${slug}`, { method: "PATCH", json: body });

export const updateStatus = (slug: string, body: RequestGeneralItemStatusDTO): Promise<ResponseGeneralItemDTO> =>
    apiFetch<ResponseGeneralItemDTO>(`${BASE}/status/${slug}`, { method: "PATCH", json: body });

// Trash lifecycle (IM5, `inventory:item:delete`). The paths follow the FG and RM menus.
export const remove = (slug: string): Promise<{ deleted: boolean }> =>
    apiFetch<{ deleted: boolean }>(`${BASE}/${slug}`, { method: "DELETE" });

export const restore = (slug: string): Promise<{ restored: boolean }> =>
    apiFetch<{ restored: boolean }>(`${BASE}/restore/${slug}`, { method: "PATCH" });

export const clean = (): Promise<{ deleted: number }> =>
    apiFetch<{ deleted: number }>(`${BASE}/clean`, { method: "DELETE" });

// Supplier & Harga (IM26).
export const suppliers = (slug: string): Promise<ResponseGeneralItemSuppliersDTO> =>
    apiFetch<ResponseGeneralItemSuppliersDTO>(`${BASE}/${slug}/suppliers`);

export const updateSuppliers = (slug: string, body: RequestGeneralItemSuppliersDTO): Promise<ResponseGeneralItemSuppliersDTO> =>
    apiFetch<ResponseGeneralItemSuppliersDTO>(`${BASE}/${slug}/suppliers`, { method: "PUT", json: body });
