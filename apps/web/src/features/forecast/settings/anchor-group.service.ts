import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type {
    QueryRmAnchorGroupDTO,
    QueryRmAnchorGroupPreviewDTO,
    RequestRmAnchorGroupDTO,
    ResponseRmAnchorGroupDTO,
    ResponseRmAnchorGroupPreviewDTO,
} from "@erp/shared/forecast/rm/anchor-group.schema";

const BASE = "/forecast/rm/anchor-groups";

export const list = (
    params: QueryRmAnchorGroupDTO = {},
): Promise<PaginatedResponse<ResponseRmAnchorGroupDTO, QueryRmAnchorGroupDTO>> =>
    apiFetch<PaginatedResponse<ResponseRmAnchorGroupDTO, QueryRmAnchorGroupDTO>>(BASE, { searchParams: params });

export const detail = (id: number): Promise<ResponseRmAnchorGroupDTO> =>
    apiFetch<ResponseRmAnchorGroupDTO>(`${BASE}/${id}`);

export const create = (body: RequestRmAnchorGroupDTO): Promise<ResponseRmAnchorGroupDTO> =>
    apiFetch<ResponseRmAnchorGroupDTO>(BASE, { method: "POST", json: body });

export const update = (id: number, body: RequestRmAnchorGroupDTO): Promise<ResponseRmAnchorGroupDTO> =>
    apiFetch<ResponseRmAnchorGroupDTO>(`${BASE}/${id}`, { method: "PUT", json: body });

export const remove = (id: number): Promise<void> =>
    apiFetch<void>(`${BASE}/${id}`, { method: "DELETE" });

export const deleteGroup = remove;
export { remove as delete };

export const preview = (
    id: number,
    params: QueryRmAnchorGroupPreviewDTO,
): Promise<ResponseRmAnchorGroupPreviewDTO> =>
    apiFetch<ResponseRmAnchorGroupPreviewDTO>(`${BASE}/${id}/preview`, { searchParams: params });
