import { apiFetch } from "@/lib/api";
import type { RequestPositionPermissionDTO } from "@erp/shared/rbac/position/position.schema";
import type {
    RequestPositionDTO,
    QueryPositionDTO,
    ResponsePositionDTO,
    ResponsePositionListDTO,
} from "@erp/shared/rbac/position/position.schema";

const BASE = "/rbac/positions";

type SearchParams = Record<string, string | number | boolean | null | undefined>;

export const list = (params: QueryPositionDTO = {}): Promise<ResponsePositionListDTO> =>
    apiFetch(BASE, { searchParams: params as SearchParams });

export const detail = (id: string): Promise<ResponsePositionDTO> => apiFetch(`${BASE}/${id}`);

export const create = (body: RequestPositionDTO): Promise<ResponsePositionDTO> =>
    apiFetch(BASE, { method: "POST", json: body });

// PATCH /:id — editable profile fields only (division_id/name).
export const update = (
    id: string,
    body: Partial<Omit<RequestPositionDTO, "permissions">>,
): Promise<ResponsePositionDTO> =>
    apiFetch(`${BASE}/${id}`, { method: "PATCH", json: body });

// PUT /:id/permissions — replace the permission-key set.
export const updatePermissions = (
    id: string,
    body: RequestPositionPermissionDTO,
): Promise<ResponsePositionDTO> =>
    apiFetch(`${BASE}/${id}/permissions`, { method: "PUT", json: body });

export const softDelete = (id: string): Promise<{ message: string }> =>
    apiFetch(`${BASE}/${id}`, { method: "DELETE" });

export const hardDelete = (id: string): Promise<{ message: string }> =>
    apiFetch(`${BASE}/${id}/hard`, { method: "DELETE" });
