import { apiFetch } from "@/lib/api";
import { uploadItemStockAttachment } from "../shared/item-stock-upload";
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
    return ResponseItemStockOutletReturnAttachmentUploadSchema.parse(await uploadItemStockAttachment(path(slug), data, isCurrent));
};
export const download = async (slug: string, attachmentSlug: string): Promise<ResponseItemStockOutletReturnAttachmentDownloadDTO> => {
    return ResponseItemStockOutletReturnAttachmentDownloadSchema.parse(await apiFetch<unknown>(`${path(slug)}/attachments/${encodeURIComponent(attachmentSlug)}/download`));
};

export const outletOptions = (location_slug: string): Promise<ResponseItemStockOutletReturnOutletOptionDTO[]> => apiFetch(`${BASE}/outlet-options`, { searchParams: { location_slug } });
