import { apiFetch } from "@/lib/api";
import { ResponseItemStockOutletReturnSchema, ResponseItemStockOutletReturnListSchema, type QueryItemStockOutletReturnDTO, type RequestItemStockOutletReturnReverseDTO, type ResponseItemStockOutletReturnDTO, type ResponseItemStockOutletReturnListDTO } from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return.schema";
import { ResponseItemStockOutletReturnAttachmentDownloadSchema, type ResponseItemStockOutletReturnAttachmentDownloadDTO } from "@erp/shared/warehouse/item-stock/outlet-return/outlet-return-attachment.schema";
const BASE = "/warehouse/item-stock/fg/outlet-return";
const path = (slug: string) => `${BASE}/${encodeURIComponent(slug)}`;
export const list = async (query: QueryItemStockOutletReturnDTO): Promise<ResponseItemStockOutletReturnListDTO> => {
    return ResponseItemStockOutletReturnListSchema.parse(await apiFetch<unknown>(BASE, { searchParams: query }));
};
export const detail = async (slug: string): Promise<ResponseItemStockOutletReturnDTO> => {
    return ResponseItemStockOutletReturnSchema.parse(await apiFetch<unknown>(path(slug)));
};
export const reverse = async (slug: string, body: RequestItemStockOutletReturnReverseDTO, isCurrent?: () => boolean): Promise<ResponseItemStockOutletReturnDTO> => {
    return ResponseItemStockOutletReturnSchema.parse(await apiFetch<unknown>(`${path(slug)}/reverse`, { method: "POST", json: body, throwOnUnknownOutcome: true, ...(isCurrent ? { isCurrent } : {}) }));
};
export const download = async (slug: string, attachmentSlug: string): Promise<ResponseItemStockOutletReturnAttachmentDownloadDTO> => {
    return ResponseItemStockOutletReturnAttachmentDownloadSchema.parse(await apiFetch<unknown>(`${path(slug)}/attachments/${encodeURIComponent(attachmentSlug)}/download`));
};
