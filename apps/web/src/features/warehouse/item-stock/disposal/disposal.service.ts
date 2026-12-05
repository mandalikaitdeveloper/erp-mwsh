import { z } from "zod";
import { apiFetch } from "@/lib/api";
import { uploadItemStockAttachment } from "../shared/item-stock-upload";
import { ResponseItemStockDisposalSchema, ResponseItemStockDisposalListSchema, ResponseItemStockDisposalItemOptionSchema, type QueryItemStockDisposalDTO, type QueryItemStockDisposalItemOptionDTO, type RequestItemStockDisposalApproveDTO, type RequestItemStockDisposalCancelDTO, type RequestItemStockDisposalDTO, type RequestItemStockDisposalUpdateDTO, type ResponseItemStockDisposalDTO, type ResponseItemStockDisposalItemOptionDTO, type ResponseItemStockDisposalListDTO } from "@erp/shared/warehouse/item-stock/disposal/disposal.schema";
import { ResponseItemStockDisposalAttachmentUploadSchema, ResponseItemStockDisposalAttachmentDownloadSchema, type ResponseItemStockDisposalAttachmentUploadDTO, type ResponseItemStockDisposalAttachmentDownloadDTO } from "@erp/shared/warehouse/item-stock/disposal/disposal-attachment.schema";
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
    return uploadItemStockAttachment(path(slug), data, ResponseItemStockDisposalAttachmentUploadSchema, isCurrent);
};
export const download = async (slug: string, attachmentSlug: string): Promise<ResponseItemStockDisposalAttachmentDownloadDTO> => {
    return ResponseItemStockDisposalAttachmentDownloadSchema.parse(await apiFetch<unknown>(`${path(slug)}/attachments/${encodeURIComponent(attachmentSlug)}/download`));
};

export const itemOptions = async (query: QueryItemStockDisposalItemOptionDTO): Promise<ResponseItemStockDisposalItemOptionDTO[]> => {
    return z.array(ResponseItemStockDisposalItemOptionSchema).parse(await apiFetch<unknown>(`${BASE}/item-options`, { searchParams: query }));
};
export const update = async (slug: string, body: RequestItemStockDisposalUpdateDTO): Promise<ResponseItemStockDisposalDTO> => ResponseItemStockDisposalSchema.parse(await apiFetch<unknown>(path(slug), { method: "PUT", json: body }));
export const cancel = async (slug: string, body: RequestItemStockDisposalCancelDTO): Promise<ResponseItemStockDisposalDTO> => ResponseItemStockDisposalSchema.parse(await apiFetch<unknown>(`${path(slug)}/cancel`, { method: "POST", json: body }));
export const approve = async (slug: string, body: RequestItemStockDisposalApproveDTO): Promise<ResponseItemStockDisposalDTO> => ResponseItemStockDisposalSchema.parse(await apiFetch<unknown>(`${path(slug)}/approve`, { method: "POST", json: body }));
