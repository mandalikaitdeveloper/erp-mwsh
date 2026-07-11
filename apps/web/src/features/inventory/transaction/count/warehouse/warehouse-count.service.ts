import { apiFetch, apiFetchBlob } from "@/lib/api";
import type {
    QueryWarehouseCountDTO,
    RequestAddItemRowDTO,
    RequestWarehouseCountDTO,
    RequestReasonDTO,
    RequestRejectItemDTO,
    RequestSetItemQtyDTO,
    ResponseWarehouseCountDTO,
    ResponseWarehouseCountListItemDTO,
} from "./warehouse-count.schema";

const BASE = "/inventory/transaction/count/warehouse";

export const list = (
    params: QueryWarehouseCountDTO,
): Promise<{ data: ResponseWarehouseCountListItemDTO[]; len: number }> =>
    apiFetch(BASE, { searchParams: params });

export const detail = (id: number): Promise<ResponseWarehouseCountDTO> =>
    apiFetch(`${BASE}/${id}`);

export const create = (body: RequestWarehouseCountDTO): Promise<ResponseWarehouseCountDTO> =>
    apiFetch(BASE, { method: "POST", json: body });

export const startCount = (id: number): Promise<ResponseWarehouseCountDTO> =>
    apiFetch(`${BASE}/${id}/start-count`, { method: "POST" });

export const setItemQty = (
    id: number,
    itemId: number,
    body: RequestSetItemQtyDTO,
): Promise<ResponseWarehouseCountDTO> =>
    apiFetch(`${BASE}/${id}/items/${itemId}/qty`, { method: "POST", json: body });

export const addItemRow = (
    id: number,
    body: RequestAddItemRowDTO,
): Promise<ResponseWarehouseCountDTO> =>
    apiFetch(`${BASE}/${id}/items`, { method: "POST", json: body });

export const deleteItemRow = (id: number, itemId: number): Promise<ResponseWarehouseCountDTO> =>
    apiFetch(`${BASE}/${id}/items/${itemId}`, { method: "DELETE" });

export const submit = (id: number): Promise<ResponseWarehouseCountDTO> =>
    apiFetch(`${BASE}/${id}/submit`, { method: "POST" });

export const approve = (id: number): Promise<ResponseWarehouseCountDTO> =>
    apiFetch(`${BASE}/${id}/approve`, { method: "POST" });

export const rejectItem = (
    id: number,
    itemId: number,
    body: RequestRejectItemDTO,
): Promise<ResponseWarehouseCountDTO> =>
    apiFetch(`${BASE}/${id}/items/${itemId}/reject`, { method: "POST", json: body });

export const cancel = (id: number, body: RequestReasonDTO): Promise<ResponseWarehouseCountDTO> =>
    apiFetch(`${BASE}/${id}/cancel`, { method: "POST", json: body });

// Unified export is list-level (GET /export?query). Filter to scope the download.
export const exportCsv = (params: QueryWarehouseCountDTO): Promise<Blob> =>
    apiFetchBlob(BASE + "/export", { searchParams: params, headers: { Accept: "text/csv" } });
