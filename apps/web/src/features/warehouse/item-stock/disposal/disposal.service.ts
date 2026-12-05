import { apiFetch, ApiClientError } from "@/lib/api";
import { ResponseItemStockDisposalSchema, ResponseItemStockDisposalListSchema, type QueryItemStockDisposalDTO, type RequestItemStockDisposalDTO, type ResponseItemStockDisposalDTO, type ResponseItemStockDisposalListDTO } from "@erp/shared/warehouse/item-stock/disposal/disposal.schema";
import { ResponseItemStockDisposalAttachmentUploadSchema, ResponseItemStockDisposalAttachmentDownloadSchema, type ResponseItemStockDisposalAttachmentUploadDTO, type ResponseItemStockDisposalAttachmentDownloadDTO } from "@erp/shared/warehouse/item-stock/disposal/disposal-attachment.schema";
import type { ResponseItemStockDisposalItemOptionDTO, QueryItemStockDisposalItemOptionDTO } from "@erp/shared/warehouse/item-stock/disposal/disposal.schema";
const BASE = "/warehouse/item-stock/fg/disposal";
const path = (slug: string) => `${BASE}/${encodeURIComponent(slug)}`;
export const list = async (query: QueryItemStockDisposalDTO): Promise<ResponseItemStockDisposalListDTO> => {
    return ResponseItemStockDisposalListSchema.parse(await apiFetch<unknown>(BASE, { searchParams: query }));
};
export const detail = async (slug: string): Promise<ResponseItemStockDisposalDTO> => {
    return ResponseItemStockDisposalSchema.parse(await apiFetch<unknown>(path(slug)));
};
export const create = async (body: RequestItemStockDisposalDTO, isCurrent?: () => boolean): Promise<ResponseItemStockDisposalDTO> => {
    return ResponseItemStockDisposalSchema.parse(await apiFetch<unknown>(BASE, { method: "POST", json: body, throwOnUnknownOutcome: true, ...(isCurrent ? { isCurrent } : {}) }));
};
export const upload = async (slug: string, data: { file: File; title: string; idempotency_key: string }, isCurrent?: () => boolean): Promise<ResponseItemStockDisposalAttachmentUploadDTO> => {
    const formData = new FormData();
    formData.append("file", data.file);
    formData.append("title", data.title);
    formData.append("idempotency_key", data.idempotency_key);
    try {
        return ResponseItemStockDisposalAttachmentUploadSchema.parse(await apiFetch<unknown>(`${path(slug)}/attachments`, { method: "POST", formData, throwOnUnknownOutcome: true, ...(isCurrent ? { isCurrent } : {}) }));
    } catch (error) {
        if (error instanceof ApiClientError && error.status === 413) {
            throw new ApiClientError(413, "File terlalu besar untuk diunggah ke server. Coba file yang lebih kecil.", error.body);
        }
        throw error;
    }
};
export const download = async (slug: string, attachmentSlug: string): Promise<ResponseItemStockDisposalAttachmentDownloadDTO> => {
    return ResponseItemStockDisposalAttachmentDownloadSchema.parse(await apiFetch<unknown>(`${path(slug)}/attachments/${encodeURIComponent(attachmentSlug)}/download`));
};

export const itemOptions = (query: QueryItemStockDisposalItemOptionDTO): Promise<ResponseItemStockDisposalItemOptionDTO[]> => apiFetch(`${BASE}/item-options`, { searchParams: query });

import type { RequestItemStockDisposalUpdateDTO, RequestItemStockDisposalCancelDTO, RequestItemStockDisposalApproveDTO } from "@erp/shared/warehouse/item-stock/disposal/disposal.schema";
export const update = async (slug: string, body: RequestItemStockDisposalUpdateDTO): Promise<ResponseItemStockDisposalDTO> => ResponseItemStockDisposalSchema.parse(await apiFetch<unknown>(path(slug), { method: "PUT", json: body }));
export const cancel = async (slug: string, body: RequestItemStockDisposalCancelDTO): Promise<ResponseItemStockDisposalDTO> => ResponseItemStockDisposalSchema.parse(await apiFetch<unknown>(`${path(slug)}/cancel`, { method: "POST", json: body }));
export const approve = async (slug: string, body: RequestItemStockDisposalApproveDTO): Promise<ResponseItemStockDisposalDTO> => ResponseItemStockDisposalSchema.parse(await apiFetch<unknown>(`${path(slug)}/approve`, { method: "POST", json: body }));
