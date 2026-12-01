import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type { QueryUnitConversionDTO, QueryConvertUnitDTO, RequestCreateUnitConversionDTO, RequestUpdateUnitConversionDTO, ResponseUnitConversionListItemDTO, ResponseUnitConversionDTO, ResponseConvertUnitDTO } from "@erp/shared/master/unit-conversion/unit-conversion.schema";

const BASE = "/master/unit-conversion";

export const list = (params: QueryUnitConversionDTO = {}): Promise<PaginatedResponse<ResponseUnitConversionListItemDTO, QueryUnitConversionDTO>> =>
    apiFetch(BASE, { searchParams: params });
export const detail = (id: number): Promise<ResponseUnitConversionDTO> => apiFetch(`${BASE}/${id}`);
export const convert = (id: number, params: QueryConvertUnitDTO): Promise<ResponseConvertUnitDTO> =>
    apiFetch(`${BASE}/${id}/convert`, { searchParams: params });
export const create = (body: RequestCreateUnitConversionDTO): Promise<ResponseUnitConversionDTO> =>
    apiFetch(BASE, { method: "POST", json: body });
export const update = (id: number, body: RequestUpdateUnitConversionDTO): Promise<ResponseUnitConversionDTO> =>
    apiFetch(`${BASE}/${id}`, { method: "PUT", json: body });
export const deleteUnitConversion = (id: number): Promise<{ deleted: number }> =>
    apiFetch(`${BASE}/${id}`, { method: "DELETE" });
