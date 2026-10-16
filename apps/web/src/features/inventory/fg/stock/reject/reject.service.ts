import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type {
    QueryRejectFGDTO,
    RequestRejectFGDTO,
    ResponseRejectFGDTO,
} from "@erp/shared/inventory/fg/stock/reject/reject.schema";
import type {
    ResponseDocumentAttachmentDTO,
    ResponseDocumentAttachmentDownloadDTO,
} from "@erp/shared/inventory/document-attachment/document-attachment.schema";

const BASE = "/inventory/fg/stock/rejects";

export const list = (
    params: Partial<QueryRejectFGDTO> = {},
): Promise<PaginatedResponse<ResponseRejectFGDTO, QueryRejectFGDTO>> =>
    apiFetch<PaginatedResponse<ResponseRejectFGDTO, QueryRejectFGDTO>>(BASE, {
        searchParams: params as QueryRejectFGDTO,
    });

export const detail = (slug: string): Promise<ResponseRejectFGDTO> =>
    apiFetch<ResponseRejectFGDTO>(`${BASE}/${encodeURIComponent(slug)}`);

export const create = (body: RequestRejectFGDTO): Promise<ResponseRejectFGDTO> =>
    apiFetch<ResponseRejectFGDTO>(BASE, { method: "POST", json: body });

export const reverse = (
    slug: string,
    body: { expected_version: number; idempotency_key: string; reason: string },
): Promise<ResponseRejectFGDTO> =>
    apiFetch<ResponseRejectFGDTO>(`${BASE}/${encodeURIComponent(slug)}/reverse`, {
        method: "POST",
        json: body,
    });

export const uploadAttachment = (
    slug: string,
    formData: FormData,
): Promise<ResponseDocumentAttachmentDTO> =>
    apiFetch<ResponseDocumentAttachmentDTO>(`${BASE}/${encodeURIComponent(slug)}/attachments`, {
        method: "POST",
        formData,
    });

export const downloadAttachment = (
    slug: string,
    attachmentSlug: string,
): Promise<ResponseDocumentAttachmentDownloadDTO> =>
    apiFetch<ResponseDocumentAttachmentDownloadDTO>(
        `${BASE}/${encodeURIComponent(slug)}/attachments/${encodeURIComponent(attachmentSlug)}/download`,
    );

export const deleteAttachment = (
    slug: string,
    attachmentSlug: string,
    body: { expected_version: number; idempotency_key: string; reason?: string },
): Promise<ResponseDocumentAttachmentDTO> =>
    apiFetch<ResponseDocumentAttachmentDTO>(
        `${BASE}/${encodeURIComponent(slug)}/attachments/${encodeURIComponent(attachmentSlug)}`,
        {
            method: "DELETE",
            json: body,
        },
    );
