import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type {
    QueryRmForecastBufferDTO,
    RequestRmForecastBufferDTO,
    RequestUpdateRmForecastBufferDTO,
    ResponseActiveRmForecastBufferDTO,
    ResponseRmForecastBufferDTO,
} from "@erp/shared/forecast/rm/buffer.schema";

const BASE = "/forecast/rm/buffers";

export const list = (
    params: QueryRmForecastBufferDTO = {},
): Promise<PaginatedResponse<ResponseRmForecastBufferDTO, QueryRmForecastBufferDTO>> =>
    apiFetch<PaginatedResponse<ResponseRmForecastBufferDTO, QueryRmForecastBufferDTO>>(BASE, {
        searchParams: params,
    });

export const active = (): Promise<ResponseActiveRmForecastBufferDTO> =>
    apiFetch<ResponseActiveRmForecastBufferDTO>(`${BASE}/active`);

export const create = (body: RequestRmForecastBufferDTO): Promise<ResponseRmForecastBufferDTO> =>
    apiFetch<ResponseRmForecastBufferDTO>(BASE, { method: "POST", json: body });

export const update = (
    id: number,
    body: RequestUpdateRmForecastBufferDTO,
): Promise<ResponseRmForecastBufferDTO> =>
    apiFetch<ResponseRmForecastBufferDTO>(`${BASE}/${id}`, { method: "PATCH", json: body });

export const remove = (id: number): Promise<void> =>
    apiFetch<void>(`${BASE}/${id}`, { method: "DELETE" });
