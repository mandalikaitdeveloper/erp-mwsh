import { z } from "zod";
import { apiFetch, ApiClientError } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import {
    ResponseRejectFGSchema,
    type QueryRejectFGDTO,
    type RequestRejectFGDTO,
    type ResponseRejectFGDTO,
} from "@erp/shared/inventory/fg/stock/reject/reject.schema";
import {
    ResponseDocumentAttachmentSchema,
    ResponseDocumentAttachmentDownloadSchema,
    type ResponseDocumentAttachmentDTO,
    type ResponseDocumentAttachmentDownloadDTO,
} from "@erp/shared/inventory/document-attachment/document-attachment.schema";

const BASE = "/inventory/fg/stock/rejects";
const INVALID = "Respons dokumen reject FG tidak valid. Coba lagi.";

const PaginatedRejectFGSchema = z.object({
    items: z.array(ResponseRejectFGSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    take: z.number().int().positive(),
    query: z.record(z.string(), z.unknown()).default({}),
});

export const list = async (
    params: Partial<QueryRejectFGDTO> = {},
): Promise<PaginatedResponse<ResponseRejectFGDTO, QueryRejectFGDTO>> => {
    const res = await apiFetch<unknown>(BASE, {
        searchParams: params as QueryRejectFGDTO,
    });
    const parsed = PaginatedRejectFGSchema.safeParse(res);
    if (!parsed.success) throw new ApiClientError(502, INVALID);
    return parsed.data as PaginatedResponse<ResponseRejectFGDTO, QueryRejectFGDTO>;
};

export const detail = async (slug: string): Promise<ResponseRejectFGDTO> => {
    const res = await apiFetch<unknown>(`${BASE}/${encodeURIComponent(slug)}`);
    const parsed = ResponseRejectFGSchema.safeParse(res);
    if (!parsed.success) throw new ApiClientError(502, INVALID);
    return parsed.data;
};

export const create = async (body: RequestRejectFGDTO): Promise<ResponseRejectFGDTO> => {
    const res = await apiFetch<unknown>(BASE, { method: "POST", json: body });
    const parsed = ResponseRejectFGSchema.safeParse(res);
    if (!parsed.success) throw new ApiClientError(502, INVALID);
    return parsed.data;
};

export const reverse = async (
    slug: string,
    body: { expected_version: number; idempotency_key: string; reason: string },
): Promise<ResponseRejectFGDTO> => {
    const res = await apiFetch<unknown>(`${BASE}/${encodeURIComponent(slug)}/reverse`, {
        method: "POST",
        json: body,
    });
    const parsed = ResponseRejectFGSchema.safeParse(res);
    if (!parsed.success) throw new ApiClientError(502, INVALID);
    return parsed.data;
};

export const uploadAttachment = async (
    slug: string,
    formData: FormData,
): Promise<ResponseDocumentAttachmentDTO> => {
    const res = await apiFetch<unknown>(`${BASE}/${encodeURIComponent(slug)}/attachments`, {
        method: "POST",
        formData,
    });
    const parsed = ResponseDocumentAttachmentSchema.safeParse(res);
    if (!parsed.success) throw new ApiClientError(502, INVALID);
    return parsed.data;
};

export const downloadAttachment = async (
    slug: string,
    attachmentSlug: string,
): Promise<ResponseDocumentAttachmentDownloadDTO> => {
    const res = await apiFetch<unknown>(
        `${BASE}/${encodeURIComponent(slug)}/attachments/${encodeURIComponent(attachmentSlug)}/download`,
    );
    const parsed = ResponseDocumentAttachmentDownloadSchema.safeParse(res);
    if (!parsed.success) throw new ApiClientError(502, INVALID);
    return parsed.data;
};

export const deleteAttachment = async (
    slug: string,
    attachmentSlug: string,
    body: { expected_version: number; idempotency_key: string; reason?: string },
): Promise<ResponseDocumentAttachmentDTO> => {
    const res = await apiFetch<unknown>(
        `${BASE}/${encodeURIComponent(slug)}/attachments/${encodeURIComponent(attachmentSlug)}`,
        {
            method: "DELETE",
            json: body,
        },
    );
    const parsed = ResponseDocumentAttachmentSchema.safeParse(res);
    if (!parsed.success) throw new ApiClientError(502, INVALID);
    return parsed.data;
};
