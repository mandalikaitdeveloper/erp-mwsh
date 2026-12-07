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

// The unit contract has no idempotency_key (BR9): these writes opt in to the lost-answer error, and the
// outcome layer resends the same payload. A resend cannot make a second row (BR5).
export const create = (body: RequestUnitDTO, isCurrent: () => boolean): Promise<ResponseUnitDTO> =>
    apiFetch<ResponseUnitDTO>(BASE, { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true });

export const update = (
    id: number,
    body: Partial<RequestUnitDTO>,
    isCurrent: () => boolean,
): Promise<ResponseUnitDTO> =>
    apiFetch<ResponseUnitDTO>(`${BASE}/${id}`, { method: "PUT", json: body, isCurrent, throwOnUnknownOutcome: true });

export const deleteUnit = (id: number): Promise<{ deleted: number }> =>
    apiFetch<{ deleted: number }>(`${BASE}/${id}`, { method: "DELETE" });

export const bulkDelete = (ids: number[]): Promise<{ deleted: number }> =>
    apiFetch<{ deleted: number }>(`${BASE}/bulk`, { method: "DELETE", json: { ids } });
