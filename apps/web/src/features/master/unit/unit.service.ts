import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type {
    QueryUnitDTO,
    RequestUnitDTO,
    ResponseUnitDTO,
} from "@erp/shared/master/unit/unit.schema";

const BASE = "/master/unit";

export const list = (params: QueryUnitDTO = {}): Promise<PaginatedResponse<ResponseUnitDTO, QueryUnitDTO>> =>
    apiFetch<PaginatedResponse<ResponseUnitDTO, QueryUnitDTO>>(BASE, { searchParams: params });

export const detail = (id: number): Promise<ResponseUnitDTO> =>
    apiFetch<ResponseUnitDTO>(`${BASE}/${id}`);

export const create = (body: RequestUnitDTO): Promise<ResponseUnitDTO> =>
    apiFetch<ResponseUnitDTO>(BASE, { method: "POST", json: body });

export const update = (
    id: number,
    body: Partial<RequestUnitDTO>,
): Promise<ResponseUnitDTO> =>
    apiFetch<ResponseUnitDTO>(`${BASE}/${id}`, { method: "PUT", json: body });

export const deleteUnit = (id: number): Promise<{ deleted: number }> =>
    apiFetch<{ deleted: number }>(`${BASE}/${id}`, { method: "DELETE" });

export const bulkDelete = (ids: number[]): Promise<{ deleted: number }> =>
    apiFetch<{ deleted: number }>(`${BASE}/bulk`, { method: "DELETE", json: { ids } });
