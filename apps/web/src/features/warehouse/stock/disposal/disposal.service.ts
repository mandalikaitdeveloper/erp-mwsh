import { z } from "zod";
import { apiFetch } from "@/lib/api";
import { uploadItemStockAttachment } from "../item-stock-attachment.service";
import { ResponseItemStockDisposalSchema, ResponseItemStockDisposalListSchema, ResponseItemStockDisposalItemOptionSchema, ResponseItemStockRmDisposalSchema, ResponseItemStockRmDisposalListSchema, ResponseItemStockRmDisposalItemOptionSchema, type QueryItemStockDisposalDTO, type QueryItemStockDisposalItemOptionDTO, type RequestItemStockDisposalApproveDTO, type RequestItemStockDisposalCancelDTO, type RequestItemStockDisposalDTO, type RequestItemStockDisposalUpdateDTO, type RequestItemStockRmDisposalDTO, type RequestItemStockRmDisposalUpdateDTO, type ResponseItemStockDisposalDTO, type ResponseItemStockDisposalItemOptionDTO, type ResponseItemStockDisposalListDTO, type ResponseItemStockRmDisposalDTO, type ResponseItemStockRmDisposalItemOptionDTO, type ResponseItemStockRmDisposalListDTO } from "@erp/shared/warehouse/stock/disposal/disposal.schema";
import { ResponseItemStockDisposalAttachmentUploadSchema, ResponseItemStockDisposalAttachmentDownloadSchema, type ResponseItemStockDisposalAttachmentUploadDTO, type ResponseItemStockDisposalAttachmentDownloadDTO } from "@erp/shared/warehouse/stock/disposal/disposal-attachment.schema";

// URL segment of the item type. No cross-feature service import (FA03): each feature names its own alias.
export type ItemStockType = "fg" | "rm";

// One route set per item type: /warehouse/stock/{fg|rm}/disposal (api.md → RM disposal contract). The RM answers carry 2 decimals.
const base = (type: ItemStockType) => `/warehouse/stock/${type}/disposal`;
const path = (type: ItemStockType, slug: string) => `${base(type)}/${encodeURIComponent(slug)}`;
const SCHEMAS = {
    fg: { list: ResponseItemStockDisposalListSchema, document: ResponseItemStockDisposalSchema, option: ResponseItemStockDisposalItemOptionSchema },
    rm: { list: ResponseItemStockRmDisposalListSchema, document: ResponseItemStockRmDisposalSchema, option: ResponseItemStockRmDisposalItemOptionSchema },
};
type CreateBody = RequestItemStockDisposalDTO | RequestItemStockRmDisposalDTO;
type UpdateBody = RequestItemStockDisposalUpdateDTO | RequestItemStockRmDisposalUpdateDTO;
type Document = ResponseItemStockDisposalDTO | ResponseItemStockRmDisposalDTO;
export const list = async (type: ItemStockType, query: QueryItemStockDisposalDTO): Promise<ResponseItemStockDisposalListDTO | ResponseItemStockRmDisposalListDTO> => {
    return SCHEMAS[type].list.parse(await apiFetch<unknown>(base(type), { searchParams: query }));
};
export const detail = async (type: ItemStockType, slug: string): Promise<Document> => {
    return SCHEMAS[type].document.parse(await apiFetch<unknown>(path(type, slug)));
};
export const create = async (type: ItemStockType, body: CreateBody, isCurrent?: () => boolean): Promise<Document> => {
    return SCHEMAS[type].document.parse(await apiFetch<unknown>(base(type), { method: "POST", json: body, throwOnUnknownOutcome: true, ...(isCurrent ? { isCurrent } : {}) }));
};
export const upload = async (type: ItemStockType, slug: string, data: { file: File; title: string; idempotency_key: string }, isCurrent?: () => boolean): Promise<ResponseItemStockDisposalAttachmentUploadDTO> => {
    return uploadItemStockAttachment(path(type, slug), data, ResponseItemStockDisposalAttachmentUploadSchema, isCurrent);
};
export const download = async (type: ItemStockType, slug: string, attachmentSlug: string): Promise<ResponseItemStockDisposalAttachmentDownloadDTO> => {
    return ResponseItemStockDisposalAttachmentDownloadSchema.parse(await apiFetch<unknown>(`${path(type, slug)}/attachments/${encodeURIComponent(attachmentSlug)}/download`));
};

export const itemOptions = async (type: ItemStockType, query: QueryItemStockDisposalItemOptionDTO): Promise<Array<ResponseItemStockDisposalItemOptionDTO | ResponseItemStockRmDisposalItemOptionDTO>> => {
    return z.array(SCHEMAS[type].option).parse(await apiFetch<unknown>(`${base(type)}/item-options`, { searchParams: query }));
};
export const update = async (type: ItemStockType, slug: string, body: UpdateBody): Promise<Document> => SCHEMAS[type].document.parse(await apiFetch<unknown>(path(type, slug), { method: "PUT", json: body }));
export const cancel = async (type: ItemStockType, slug: string, body: RequestItemStockDisposalCancelDTO): Promise<Document> => SCHEMAS[type].document.parse(await apiFetch<unknown>(`${path(type, slug)}/cancel`, { method: "POST", json: body }));
export const approve = async (type: ItemStockType, slug: string, body: RequestItemStockDisposalApproveDTO): Promise<Document> => SCHEMAS[type].document.parse(await apiFetch<unknown>(`${path(type, slug)}/approve`, { method: "POST", json: body }));
