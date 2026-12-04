import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type { QueryUnitConversionDTO, ResponseUnitConversionDTO, ResponseUnitConversionListItemDTO } from "@erp/shared/master/unit-conversion/unit-conversion.schema";

const BASE = "/master/unit-conversion";
export const list = (params: QueryUnitConversionDTO): Promise<PaginatedResponse<ResponseUnitConversionListItemDTO, QueryUnitConversionDTO>> => apiFetch(BASE, { searchParams: params });
export const detail = (id: number): Promise<ResponseUnitConversionDTO> => apiFetch(`${BASE}/${id}`);
