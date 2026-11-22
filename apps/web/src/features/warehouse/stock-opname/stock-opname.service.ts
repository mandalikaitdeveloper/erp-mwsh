import { apiFetch, apiFetchBlob } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import type {
    QueryStockOpnameDTO,
    QueryStockOpnameItemDTO,
    QueryStockOpnamePjOptionDTO,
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
    ResponseStockOpnameListItemDTO,
    ResponseStockOpnamePjOptionDTO,
} from "@erp/shared/warehouse/stock-opname/stock-opname.schema";

const BASE = "/warehouse/stock-opname";

export const list = (
    params: Partial<QueryStockOpnameDTO> = {},
): Promise<PaginatedResponse<ResponseStockOpnameListItemDTO, QueryStockOpnameDTO>> =>
    apiFetch<PaginatedResponse<ResponseStockOpnameListItemDTO, QueryStockOpnameDTO>>(BASE, {
        searchParams: params,
    });

export const pjOptions = (
    params: QueryStockOpnamePjOptionDTO,
): Promise<ResponseStockOpnamePjOptionDTO[]> =>
    apiFetch<ResponseStockOpnamePjOptionDTO[]>(`${BASE}/pj-options`, {
        searchParams: { warehouse: params.warehouse, search: params.search },
    });

export const create = (body: RequestCreateStockOpnameDTO): Promise<ResponseStockOpnameDTO> =>
    apiFetch<ResponseStockOpnameDTO>(BASE, { method: "POST", json: body });

export const update = (
    slug: string,
    body: RequestUpdateStockOpnameDTO,
): Promise<ResponseStockOpnameDTO> =>
    apiFetch<ResponseStockOpnameDTO>(`${BASE}/${encodeURIComponent(slug)}`, { method: "PUT", json: body });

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
): Promise<ResponseStockOpnameDTO> =>
    apiFetch<ResponseStockOpnameDTO>(`${BASE}/${encodeURIComponent(slug)}/counts`, {
        method: "PUT",
        json: body,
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
