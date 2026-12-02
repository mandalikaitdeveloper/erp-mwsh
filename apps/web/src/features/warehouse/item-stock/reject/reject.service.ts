import { apiFetch, ApiClientError } from "@/lib/api";
import { ResponseItemStockRejectSchema, ResponseItemStockRejectListSchema, type QueryItemStockRejectDTO, type RequestItemStockRejectDTO, type RequestItemStockRejectReverseDTO, type ResponseItemStockRejectDTO, type ResponseItemStockRejectListDTO } from "@erp/shared/warehouse/item-stock/reject/reject.schema";
import { ResponseItemStockRejectAttachmentUploadSchema, ResponseItemStockRejectAttachmentDownloadSchema, type ResponseItemStockRejectAttachmentUploadDTO, type ResponseItemStockRejectAttachmentDownloadDTO } from "@erp/shared/warehouse/item-stock/reject/reject-attachment.schema";
const BASE = "/warehouse/item-stock/fg/reject";
const path = (slug: string) => `${BASE}/${encodeURIComponent(slug)}`;
export const list = async (query: QueryItemStockRejectDTO): Promise<ResponseItemStockRejectListDTO> => {
    return ResponseItemStockRejectListSchema.parse(await apiFetch<unknown>(BASE, { searchParams: query }));
};
export const detail = async (slug: string): Promise<ResponseItemStockRejectDTO> => {
    return ResponseItemStockRejectSchema.parse(await apiFetch<unknown>(path(slug)));
};
export const create = async (body: RequestItemStockRejectDTO, isCurrent?: () => boolean): Promise<ResponseItemStockRejectDTO> => {
    return ResponseItemStockRejectSchema.parse(await apiFetch<unknown>(BASE, { method: "POST", json: body, throwOnUnknownOutcome: true, ...(isCurrent ? { isCurrent } : {}) }));
};
export const reverse = async (slug: string, body: RequestItemStockRejectReverseDTO, isCurrent?: () => boolean): Promise<ResponseItemStockRejectDTO> => {
    return ResponseItemStockRejectSchema.parse(await apiFetch<unknown>(`${path(slug)}/reverse`, { method: "POST", json: body, throwOnUnknownOutcome: true, ...(isCurrent ? { isCurrent } : {}) }));
};
export const upload = async (slug: string, data: { file: File; title: string; idempotency_key: string }, isCurrent?: () => boolean): Promise<ResponseItemStockRejectAttachmentUploadDTO> => {
    const formData = new FormData();
    formData.append("file", data.file);
    formData.append("title", data.title);
    formData.append("idempotency_key", data.idempotency_key);
    try {
        return ResponseItemStockRejectAttachmentUploadSchema.parse(await apiFetch<unknown>(`${path(slug)}/attachments`, { method: "POST", formData, throwOnUnknownOutcome: true, ...(isCurrent ? { isCurrent } : {}) }));
    } catch (error) {
        if (error instanceof ApiClientError && error.status === 413) {
            throw new ApiClientError(413, "File terlalu besar untuk diunggah ke server. Coba file yang lebih kecil.", error.body);
        }
        throw error;
    }
};
export const download = async (slug: string, attachmentSlug: string): Promise<ResponseItemStockRejectAttachmentDownloadDTO> => {
    return ResponseItemStockRejectAttachmentDownloadSchema.parse(await apiFetch<unknown>(`${path(slug)}/attachments/${encodeURIComponent(attachmentSlug)}/download`));
};
