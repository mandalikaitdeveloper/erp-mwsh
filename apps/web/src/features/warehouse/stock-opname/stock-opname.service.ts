import { apiFetch, apiFetchBlob } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import type {
    QueryStockOpnameDTO,
    QueryStockOpnameCorrectionDTO,
    QueryStockOpnameItemOptionDTO,
    RequestAddStockOpnameItemDTO,
    RequestStockOpnameCorrectionsDTO,
    ResponseAddStockOpnameItemDTO,
    ResponseStockOpnameCorrectionsDTO,
    ResponseStockOpnameCorrectionListDTO,
    ResponseStockOpnameItemOptionDTO,
    QueryStockOpnameItemDTO,
    QueryStockOpnamePicOptionDTO,
    RequestApproveStockOpnameDTO,
    RequestCancelStockOpnameDTO,
    RequestCreateStockOpnameDTO,
    RequestPostStockOpnameDTO,
    RequestReturnStockOpnameDTO,
    RequestSaveStockOpnameCountsDTO,
    RequestStockOpnameToleranceDTO,
    RequestUpdateStockOpnameDTO,
    ResponsePostStockOpnameDTO,
    ResponseStockOpnameCountsPreviewDTO,
    ResponseStockOpnameDTO,
    ResponseStockOpnameItemDTO,
    ResponseStockOpnameListDTO,
    ResponseStockOpnamePicOptionDTO,
} from "@erp/shared/warehouse/stock-opname/stock-opname.schema";

const BASE = "/warehouse/stock-opname";

export const list = (
    params: Partial<QueryStockOpnameDTO> = {},
): Promise<ResponseStockOpnameListDTO> =>
    apiFetch<ResponseStockOpnameListDTO>(BASE, {
        searchParams: params,
    });

export const picOptions = (
    params: QueryStockOpnamePicOptionDTO,
): Promise<ResponseStockOpnamePicOptionDTO[]> =>
    apiFetch<ResponseStockOpnamePicOptionDTO[]>(`${BASE}/pic-options`, {
        searchParams: { warehouse: params.warehouse, search: params.search },
    });

export const create = (body: RequestCreateStockOpnameDTO, isCurrent?: () => boolean): Promise<ResponseStockOpnameDTO> =>
    apiFetch<ResponseStockOpnameDTO>(BASE, { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true });

export const update = (
    slug: string,
    body: RequestUpdateStockOpnameDTO,
    isCurrent?: () => boolean,
): Promise<ResponseStockOpnameDTO> =>
    apiFetch<ResponseStockOpnameDTO>(`${BASE}/${encodeURIComponent(slug)}`, { method: "PUT", json: body, isCurrent, throwOnUnknownOutcome: true });

export const detail = (slug: string): Promise<ResponseStockOpnameDTO> =>
    apiFetch<ResponseStockOpnameDTO>(`${BASE}/${encodeURIComponent(slug)}`);

export const items = (
    slug: string,
    params: Partial<QueryStockOpnameItemDTO> = {},
): Promise<PaginatedResponse<ResponseStockOpnameItemDTO, QueryStockOpnameItemDTO>> =>
    apiFetch<PaginatedResponse<ResponseStockOpnameItemDTO, QueryStockOpnameItemDTO>>(
        `${BASE}/${encodeURIComponent(slug)}/items`,
        { searchParams: params },
    );

export const start = (slug: string): Promise<ResponseStockOpnameDTO> =>
    apiFetch<ResponseStockOpnameDTO>(`${BASE}/${encodeURIComponent(slug)}/start`, {
        method: "POST",
        json: {},
    });

export const saveCounts = (
    slug: string,
    body: RequestSaveStockOpnameCountsDTO,
    isCurrent?: () => boolean,
): Promise<ResponseStockOpnameDTO> =>
    apiFetch<ResponseStockOpnameDTO>(`${BASE}/${encodeURIComponent(slug)}/counts`, {
        method: "PUT",
        json: body,
        ...(isCurrent ? { isCurrent, throwOnUnknownOutcome: true } : {}),
    });

export const downloadTemplate = (slug: string): Promise<Blob> =>
    apiFetchBlob(`${BASE}/${encodeURIComponent(slug)}/count-template`);

export const previewCounts = (
    slug: string,
    file: File,
): Promise<ResponseStockOpnameCountsPreviewDTO> => {
    const formData = new FormData();
    formData.append("file", file);
    return apiFetch<ResponseStockOpnameCountsPreviewDTO>(
        `${BASE}/${encodeURIComponent(slug)}/counts/preview`,
        { method: "POST", formData },
    );
};

export const finish = (slug: string): Promise<ResponseStockOpnameDTO> =>
    apiFetch<ResponseStockOpnameDTO>(`${BASE}/${encodeURIComponent(slug)}/finish`, {
        method: "POST",
        json: {},
    });

export const post = (
    slug: string,
    body: RequestPostStockOpnameDTO,
): Promise<ResponsePostStockOpnameDTO> =>
    apiFetch<ResponsePostStockOpnameDTO>(`${BASE}/${encodeURIComponent(slug)}/post`, {
        method: "POST",
        json: body,
    });

export const approve = (
    slug: string,
    body: RequestApproveStockOpnameDTO,
): Promise<ResponsePostStockOpnameDTO> =>
    apiFetch<ResponsePostStockOpnameDTO>(`${BASE}/${encodeURIComponent(slug)}/approve`, {
        method: "POST",
        json: body,
    });

export const returnOpname = (
    slug: string,
    body: RequestReturnStockOpnameDTO,
): Promise<ResponseStockOpnameDTO> =>
    apiFetch<ResponseStockOpnameDTO>(`${BASE}/${encodeURIComponent(slug)}/return`, {
        method: "POST",
        json: body,
    });

export const cancel = (
    slug: string,
    body: RequestCancelStockOpnameDTO,
): Promise<ResponseStockOpnameDTO> =>
    apiFetch<ResponseStockOpnameDTO>(`${BASE}/${encodeURIComponent(slug)}/cancel`, {
        method: "POST",
        json: body,
    });

export const updateTolerance = (
    warehouseSlug: string,
    body: RequestStockOpnameToleranceDTO,
): Promise<ResponseWarehouseDTO> =>
    apiFetch<ResponseWarehouseDTO>(`/warehouse/${encodeURIComponent(warehouseSlug)}/opname-tolerance`, {
        method: "PUT",
        json: body,
    });

export const itemOptions = (slug: string, params: Partial<QueryStockOpnameItemOptionDTO> = {}): Promise<ResponseStockOpnameItemOptionDTO[]> =>
    apiFetch(`${BASE}/${encodeURIComponent(slug)}/item-options`, { searchParams: params });

export const corrections = (slug: string, params: Partial<QueryStockOpnameCorrectionDTO> = {}): Promise<ResponseStockOpnameCorrectionListDTO> =>
    apiFetch(`${BASE}/${encodeURIComponent(slug)}/corrections`, { searchParams: params });

export const addItem = (slug: string, body: RequestAddStockOpnameItemDTO, isCurrent?: () => boolean): Promise<ResponseAddStockOpnameItemDTO> =>
    apiFetch(`${BASE}/${encodeURIComponent(slug)}/items`, { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true });

export const correctCounts = (slug: string, body: RequestStockOpnameCorrectionsDTO, isCurrent?: () => boolean): Promise<ResponseStockOpnameCorrectionsDTO> =>
    apiFetch(`${BASE}/${encodeURIComponent(slug)}/corrections`, { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true });
