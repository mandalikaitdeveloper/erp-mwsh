import { apiFetch, apiFetchBlob } from "@/lib/api";
import type {
    QueryOutletCountDTO,
    RequestAddItemRowDTO,
    RequestApplyPOSImportDTO,
    RequestOutletCountDTO,
    RequestReasonDTO,
    RequestRejectItemDTO,
    RequestSetItemQtyDTO,
    ResponseOutletCountDTO,
    ResponseOutletCountItemDTO,
    ResponseOutletCountListItemDTO,
    ResponsePOSApplyDTO,
    ResponsePOSPreviewDTO,
    ResponsePOSPreviewRowsDTO,
} from "./outlet-count.schema";

const BASE = "/inventory/transaction/count/outlet";

export const list = (
    params: QueryOutletCountDTO,
): Promise<{ data: ResponseOutletCountListItemDTO[]; len: number }> =>
    apiFetch(BASE, { searchParams: params });

export const detail = (id: number): Promise<ResponseOutletCountDTO> =>
    apiFetch(`${BASE}/${id}`);

export const create = (body: RequestOutletCountDTO): Promise<ResponseOutletCountDTO> =>
    apiFetch(BASE, { method: "POST", json: body });

export const start = (id: number): Promise<ResponseOutletCountDTO> =>
    apiFetch(`${BASE}/${id}/start`, { method: "POST" });

export const addItemRow = (
    id: number,
    body: RequestAddItemRowDTO,
): Promise<ResponseOutletCountItemDTO> =>
    apiFetch(`${BASE}/${id}/items/add`, { method: "POST", json: body });

export const setItemQty = (
    id: number,
    itemId: number,
    body: RequestSetItemQtyDTO,
): Promise<ResponseOutletCountItemDTO> =>
    apiFetch(`${BASE}/${id}/items/${itemId}`, { method: "PUT", json: body });

export const moveToReconciling = (id: number): Promise<ResponseOutletCountDTO> =>
    apiFetch(`${BASE}/${id}/move-to-reconciling`, { method: "POST" });

export const previewPOS = (id: number, file: File): Promise<ResponsePOSPreviewDTO> => {
    const formData = new FormData();
    formData.append("file", file);
    return apiFetch(`${BASE}/${id}/pos-import/preview`, { method: "POST", formData });
};

export const getPOSPreview = (
    id: number,
    import_id: string,
): Promise<ResponsePOSPreviewRowsDTO> =>
    apiFetch(`${BASE}/${id}/pos-import/preview/${import_id}`);

export const applyPOS = (
    id: number,
    body: RequestApplyPOSImportDTO,
): Promise<ResponsePOSApplyDTO> =>
    apiFetch(`${BASE}/${id}/pos-import/apply`, { method: "POST", json: body });

export const submit = (id: number): Promise<ResponseOutletCountDTO> =>
    apiFetch(`${BASE}/${id}/submit`, { method: "POST" });

export const approveItem = (
    id: number,
    itemId: number,
): Promise<ResponseOutletCountItemDTO> =>
    apiFetch(`${BASE}/${id}/items/${itemId}/approve`, { method: "POST" });

export const rejectItem = (
    id: number,
    itemId: number,
    body: RequestRejectItemDTO,
): Promise<ResponseOutletCountItemDTO> =>
    apiFetch(`${BASE}/${id}/items/${itemId}/reject`, { method: "POST", json: body });

export const approveAll = (id: number): Promise<ResponseOutletCountDTO> =>
    apiFetch(`${BASE}/${id}/approve-all`, { method: "POST" });

export const returnForRecount = (id: number): Promise<ResponseOutletCountDTO> =>
    apiFetch(`${BASE}/${id}/return-for-recount`, { method: "POST" });

export const cancel = (id: number, body: RequestReasonDTO): Promise<ResponseOutletCountDTO> =>
    apiFetch(`${BASE}/${id}/cancel`, { method: "POST", json: body });

export const exportCsv = (id: number): Promise<Blob> =>
    apiFetchBlob(`${BASE}/${id}/export`);
