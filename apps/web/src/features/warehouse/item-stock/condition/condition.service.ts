import { apiFetch } from "@/lib/api";
import { uploadItemStockAttachment } from "../shared/item-stock-upload";
import { ResponseItemStockConditionSchema, ResponseItemStockConditionListSchema, type QueryItemStockConditionDTO, type RequestItemStockConditionDTO, type RequestItemStockConditionReverseDTO, type ResponseItemStockConditionDTO, type ResponseItemStockConditionListDTO } from "@erp/shared/warehouse/item-stock/condition/condition.schema";
import { ResponseItemStockConditionAttachmentUploadSchema, ResponseItemStockConditionAttachmentDownloadSchema, type ResponseItemStockConditionAttachmentUploadDTO, type ResponseItemStockConditionAttachmentDownloadDTO } from "@erp/shared/warehouse/item-stock/condition/condition-attachment.schema";
const BASE = "/warehouse/item-stock/fg/condition";
const path = (slug: string) => `${BASE}/${encodeURIComponent(slug)}`;
export const list = async (query: QueryItemStockConditionDTO): Promise<ResponseItemStockConditionListDTO> => {
    return ResponseItemStockConditionListSchema.parse(await apiFetch<unknown>(BASE, { searchParams: query }));
};
export const detail = async (slug: string): Promise<ResponseItemStockConditionDTO> => {
    return ResponseItemStockConditionSchema.parse(await apiFetch<unknown>(path(slug)));
};
export const create = async (body: RequestItemStockConditionDTO, isCurrent?: () => boolean): Promise<ResponseItemStockConditionDTO> => {
    return ResponseItemStockConditionSchema.parse(await apiFetch<unknown>(BASE, { method: "POST", json: body, throwOnUnknownOutcome: true, ...(isCurrent ? { isCurrent } : {}) }));
};
export const reverse = async (slug: string, body: RequestItemStockConditionReverseDTO, isCurrent?: () => boolean): Promise<ResponseItemStockConditionDTO> => {
    return ResponseItemStockConditionSchema.parse(await apiFetch<unknown>(`${path(slug)}/reverse`, { method: "POST", json: body, throwOnUnknownOutcome: true, ...(isCurrent ? { isCurrent } : {}) }));
};
export const upload = async (slug: string, data: { file: File; title: string; idempotency_key: string }, isCurrent?: () => boolean): Promise<ResponseItemStockConditionAttachmentUploadDTO> => {
    return ResponseItemStockConditionAttachmentUploadSchema.parse(await uploadItemStockAttachment(path(slug), data, isCurrent));
};
export const download = async (slug: string, attachmentSlug: string): Promise<ResponseItemStockConditionAttachmentDownloadDTO> => {
    return ResponseItemStockConditionAttachmentDownloadSchema.parse(await apiFetch<unknown>(`${path(slug)}/attachments/${encodeURIComponent(attachmentSlug)}/download`));
};
