import type { PaginatedResponse } from "@erp/shared";
import {
    RequestDiscontinueMaterialReportSchema,
    type QueryDiscontinueFgDTO,
    type QueryDiscontinueMaterialDTO,
    type QueryDiscontinuePeriodDTO,
    type RequestDiscontinueAnchorSaveDTO,
    type RequestDiscontinueMaterialReportDTO,
    type RequestDiscontinueWorkOrderSaveDTO,
    type ResponseDiscontinueAnchorResetDTO,
    type ResponseDiscontinueFgDTO,
    type ResponseDiscontinueLossDTO,
    type ResponseDiscontinueMaterialDTO,
    type ResponseDiscontinueWorkOrderSaveDTO,
} from "@erp/shared/forecast/discontinue/discontinue.schema";
import { apiFetch, apiFetchBlob } from "@/lib/api";

const BASE = "/forecast/discontinue";

export const listFg = (params: QueryDiscontinueFgDTO): Promise<PaginatedResponse<ResponseDiscontinueFgDTO, QueryDiscontinueFgDTO>> =>
    apiFetch<PaginatedResponse<ResponseDiscontinueFgDTO, QueryDiscontinueFgDTO>>(`${BASE}/fg`, { searchParams: params });

export const loss = (fgItemId: string, period: QueryDiscontinuePeriodDTO): Promise<ResponseDiscontinueLossDTO> =>
    apiFetch<ResponseDiscontinueLossDTO>(`${BASE}/fg/${encodeURIComponent(fgItemId)}/loss`, { searchParams: period });

export const saveAnchor = (body: RequestDiscontinueAnchorSaveDTO): Promise<ResponseDiscontinueFgDTO> =>
    apiFetch<ResponseDiscontinueFgDTO>(`${BASE}/anchors`, { method: "PUT", json: body });

export const resetAnchor = (fgItemId: string, period: QueryDiscontinuePeriodDTO): Promise<ResponseDiscontinueAnchorResetDTO> =>
    apiFetch<ResponseDiscontinueAnchorResetDTO>(`${BASE}/anchors/${encodeURIComponent(fgItemId)}`, { method: "DELETE", searchParams: period });

export const listMaterials = (params: QueryDiscontinueMaterialDTO): Promise<PaginatedResponse<ResponseDiscontinueMaterialDTO, QueryDiscontinueMaterialDTO>> =>
    apiFetch<PaginatedResponse<ResponseDiscontinueMaterialDTO, QueryDiscontinueMaterialDTO>>(`${BASE}/materials`, { searchParams: params });

// FS12: a lost answer throws ApiOutcomeUnknownError, and `isCurrent` ends the send when the session changed.
export const saveWorkOrders = (body: RequestDiscontinueWorkOrderSaveDTO, isCurrent: () => boolean): Promise<ResponseDiscontinueWorkOrderSaveDTO> =>
    apiFetch<ResponseDiscontinueWorkOrderSaveDTO>(`${BASE}/materials/work-orders`, { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true });

export const exportMaterialReportCsv = async (body: RequestDiscontinueMaterialReportDTO): Promise<Blob> =>
    apiFetchBlob(`${BASE}/materials/report/csv`, { method: "POST", json: RequestDiscontinueMaterialReportSchema.parse(body) });
