import { apiFetch, apiFetchBlob } from "@/lib/api";
import type {
    QueryAdjustmentDTO,
    RequestAdjustmentDTO,
    RequestAdjustmentItemDTO,
    RequestReasonDTO,
    RequestUpdateAdjustmentItemDTO,
    ResponseAdjustmentDTO,
    ResponseAdjustmentListItemDTO,
} from "./adjustment.schema";

// apiFetch prepends /api/app — BE mount: /api/app/inventory/transaction/adjustment/outlet
const BASE = "/inventory/transaction/adjustment/outlet";

export const list = (
    params: QueryAdjustmentDTO,
): Promise<{ data: ResponseAdjustmentListItemDTO[]; len: number }> =>
    apiFetch(BASE, { searchParams: params });

export const detail = (id: number): Promise<ResponseAdjustmentDTO> =>
    apiFetch(`${BASE}/${id}`);

export const create = (body: RequestAdjustmentDTO): Promise<ResponseAdjustmentDTO> =>
    apiFetch(BASE, { method: "POST", json: body });

export const addItem = (
    id: number,
    body: RequestAdjustmentItemDTO,
): Promise<ResponseAdjustmentDTO> =>
    apiFetch(`${BASE}/${id}/items`, { method: "POST", json: body });

export const updateItem = (
    id: number,
    itemId: number,
    body: RequestUpdateAdjustmentItemDTO,
): Promise<ResponseAdjustmentDTO> =>
    apiFetch(`${BASE}/${id}/items/${itemId}`, { method: "PATCH", json: body });

export const removeItem = (id: number, itemId: number): Promise<{ success: true }> =>
    apiFetch(`${BASE}/${id}/items/${itemId}`, { method: "DELETE" });

export const submit = (id: number): Promise<ResponseAdjustmentDTO> =>
    apiFetch(`${BASE}/${id}/submit`, { method: "POST" });

export const approve = (id: number): Promise<ResponseAdjustmentDTO> =>
    apiFetch(`${BASE}/${id}/approve`, { method: "POST" });

export const reject = (id: number, body: RequestReasonDTO): Promise<ResponseAdjustmentDTO> =>
    apiFetch(`${BASE}/${id}/reject`, { method: "POST", json: body });

export const revise = (id: number): Promise<ResponseAdjustmentDTO> =>
    apiFetch(`${BASE}/${id}/revise`, { method: "POST" });

export const cancel = (id: number, body: RequestReasonDTO): Promise<ResponseAdjustmentDTO> =>
    apiFetch(`${BASE}/${id}/cancel`, { method: "POST", json: body });

export const exportCsv = (id: number): Promise<Blob> =>
    apiFetchBlob(`${BASE}/${id}/export`, { headers: { Accept: "text/csv" } });
