import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type { QueryChargeCategoryDTO, RequestChargeCategoryDTO, ResponseChargeCategoryDTO } from "@erp/shared/master/charge-category/charge-category.schema";

const BASE = "/master/charge-category";

export const list = (params: QueryChargeCategoryDTO = {}): Promise<PaginatedResponse<ResponseChargeCategoryDTO, QueryChargeCategoryDTO>> =>
    apiFetch<PaginatedResponse<ResponseChargeCategoryDTO, QueryChargeCategoryDTO>>(BASE, { searchParams: params });
export const detail = (id: number): Promise<ResponseChargeCategoryDTO> => apiFetch<ResponseChargeCategoryDTO>(`${BASE}/${id}`);
export const create = (body: RequestChargeCategoryDTO): Promise<ResponseChargeCategoryDTO> => apiFetch<ResponseChargeCategoryDTO>(BASE, { method: "POST", json: body });
export const update = (id: number, body: Partial<RequestChargeCategoryDTO>): Promise<ResponseChargeCategoryDTO> => apiFetch<ResponseChargeCategoryDTO>(`${BASE}/${id}`, { method: "PUT", json: body });
export const remove = (id: number): Promise<{ deleted: number }> => apiFetch<{ deleted: number }>(`${BASE}/${id}`, { method: "DELETE" });
