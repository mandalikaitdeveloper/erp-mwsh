import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type { ResponseDivisionDTO, RequestDivisionDTO } from "@erp/shared/rbac/division/division.schema";
import type { QueryDivisionDTO } from "@erp/shared/rbac/division/division.schema";

const BASE = "/rbac/divisions";

type SearchParams = Record<string, string | number | boolean | null | undefined>;

// List returns only visible divisions (BE filters deleted_at = null).
export const list = (params: QueryDivisionDTO = {}): Promise<PaginatedResponse<ResponseDivisionDTO, QueryDivisionDTO>> =>
    apiFetch<PaginatedResponse<ResponseDivisionDTO, QueryDivisionDTO>>(BASE, { searchParams: params as SearchParams });

export const detail = (id: string): Promise<ResponseDivisionDTO> => apiFetch<ResponseDivisionDTO>(`${BASE}/${id}`);

export const create = (body: RequestDivisionDTO): Promise<ResponseDivisionDTO> =>
    apiFetch(BASE, { method: "POST", json: body });

export const update = (
    id: string,
    body: Partial<RequestDivisionDTO>,
): Promise<ResponseDivisionDTO> =>
    apiFetch(`${BASE}/${id}`, { method: "PATCH", json: body });

// hide = soft-delete (removed from list), show = restore. BE 409s on no-op.
export const changeVisibility = (
    id: string,
    action: "hide" | "show",
): Promise<{ message: string }> =>
    apiFetch(`${BASE}/${id}/visibility`, { method: "PATCH", searchParams: { action } });

export const hardDelete = (id: string): Promise<{ message: string }> =>
    apiFetch(`${BASE}/${id}/hard`, { method: "DELETE" });
