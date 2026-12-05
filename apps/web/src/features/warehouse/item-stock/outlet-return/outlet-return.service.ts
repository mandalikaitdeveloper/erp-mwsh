import { apiFetch, ApiClientError } from "@/lib/api";
import { ResponseItemStockOutletReturnSchema, ResponseItemStockOutletReturnListSchema, type QueryItemStockOutletReturnDTO, type RequestItemStockOutletReturnDTO, type RequestItemStockOutletReturnReverseDTO, type ResponseItemStockOutletReturnDTO, type ResponseItemStockOutletReturnListDTO } from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return.schema";
import { ResponseItemStockOutletReturnAttachmentUploadSchema, ResponseItemStockOutletReturnAttachmentDownloadSchema, type ResponseItemStockOutletReturnAttachmentUploadDTO, type ResponseItemStockOutletReturnAttachmentDownloadDTO } from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return-attachment.schema";
import type { ResponseItemStockOutletReturnOutletOptionDTO } from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return.schema";
const BASE = "/warehouse/item-stock/fg/outlet-return";
const path = (slug: string) => `${BASE}/${encodeURIComponent(slug)}`;
export const list = async (query: QueryItemStockOutletReturnDTO): Promise<ResponseItemStockOutletReturnListDTO> => {
    return ResponseItemStockOutletReturnListSchema.parse(await apiFetch<unknown>(BASE, { searchParams: query }));
};
export const detail = async (slug: string): Promise<ResponseItemStockOutletReturnDTO> => {
    return ResponseItemStockOutletReturnSchema.parse(await apiFetch<unknown>(path(slug)));
};
export const create = async (body: RequestItemStockOutletReturnDTO, isCurrent?: () => boolean): Promise<ResponseItemStockOutletReturnDTO> => {
    return ResponseItemStockOutletReturnSchema.parse(await apiFetch<unknown>(BASE, { method: "POST", json: body, throwOnUnknownOutcome: true, ...(isCurrent ? { isCurrent } : {}) }));
};
export const reverse = async (slug: string, body: RequestItemStockOutletReturnReverseDTO, isCurrent?: () => boolean): Promise<ResponseItemStockOutletReturnDTO> => {
    return ResponseItemStockOutletReturnSchema.parse(await apiFetch<unknown>(`${path(slug)}/reverse`, { method: "POST", json: body, throwOnUnknownOutcome: true, ...(isCurrent ? { isCurrent } : {}) }));
};
export const upload = async (slug: string, data: { file: File; title: string; idempotency_key: string }, isCurrent?: () => boolean): Promise<ResponseItemStockOutletReturnAttachmentUploadDTO> => {
    const formData = new FormData();
    formData.append("file", data.file);
    formData.append("title", data.title);
    formData.append("idempotency_key", data.idempotency_key);
    try {
        return ResponseItemStockOutletReturnAttachmentUploadSchema.parse(await apiFetch<unknown>(`${path(slug)}/attachments`, { method: "POST", formData, throwOnUnknownOutcome: true, ...(isCurrent ? { isCurrent } : {}) }));
    } catch (error) {
        if (error instanceof ApiClientError && error.status === 413) {
            throw new ApiClientError(413, "File terlalu besar untuk diunggah ke server. Coba file yang lebih kecil.", error.body);
        }
        throw error;
    }
};
export const download = async (slug: string, attachmentSlug: string): Promise<ResponseItemStockOutletReturnAttachmentDownloadDTO> => {
    return ResponseItemStockOutletReturnAttachmentDownloadSchema.parse(await apiFetch<unknown>(`${path(slug)}/attachments/${encodeURIComponent(attachmentSlug)}/download`));
};

export const outletOptions = (location_slug: string): Promise<ResponseItemStockOutletReturnOutletOptionDTO[]> => apiFetch(`${BASE}/outlet-options`, { searchParams: { location_slug } });
