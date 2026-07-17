import { apiFetch } from "@/lib/api";
import type {
    BulkIdsUnitDTO,
    QueryUnitDTO,
    RequestUnitDTO,
    ResponseUnitDTO,
} from "./unit.schema";

const BASE = "/master/unit";

export type UnitListResult = {
    items: ResponseUnitDTO[];
    total: number;
    page: number;
    take: number;
};

export const list = (params: QueryUnitDTO = {}): Promise<UnitListResult> =>
    apiFetch(BASE, { searchParams: params });

export const detail = (id: number): Promise<ResponseUnitDTO> =>
    apiFetch(`${BASE}/${id}`);

export const create = (body: RequestUnitDTO): Promise<ResponseUnitDTO> =>
    apiFetch(BASE, { method: "POST", json: body });

export const update = (
    id: number,
    body: Partial<RequestUnitDTO>,
): Promise<ResponseUnitDTO> =>
    apiFetch(`${BASE}/${id}`, { method: "PUT", json: body });

export const deleteUnit = (id: number): Promise<{ deleted: number }> =>
    apiFetch(`${BASE}/${id}`, { method: "DELETE" });

export const bulkDelete = (ids: BulkIdsUnitDTO["ids"]): Promise<{ deleted: number }> =>
    apiFetch(`${BASE}/bulk`, { method: "DELETE", json: { ids } });
