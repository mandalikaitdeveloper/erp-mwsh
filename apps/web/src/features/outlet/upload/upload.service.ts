import { z } from "zod";
import { apiFetch, ApiClientError } from "@/lib/api";
import {
    ResponseOutletUploadPreviewSchema,
    ResponseOutletUploadDetailSchema,
    ResponseOutletUploadSchema,
    type OutletUploadKindDTO,
    type QueryOutletUploadDTO,
    type RequestOutletUploadDTO,
    type ResponseOutletUploadPreviewDTO,
    type ResponseOutletUploadDetailDTO,
    type ResponseOutletUploadDTO,
} from "@erp/shared/outlet/upload/upload.schema";

const base = (kind: OutletUploadKindDTO): string => `/outlet/${kind === "SALES" ? "sales" : "bardat"}/upload`;

function parseResponse<T>(schema: z.ZodType<T>, value: unknown): T {
    const parsed = schema.safeParse(value);
    if (!parsed.success) throw new ApiClientError(502, "Respons upload tidak valid. Coba lagi.");
    return parsed.data;
}

function assertSession(kind: OutletUploadKindDTO, response: { kind: OutletUploadKindDTO; upload_id: string }, uploadId?: string): void {
    if (response.kind !== kind || (uploadId && response.upload_id !== uploadId)) {
        throw new ApiClientError(502, "Respons tidak sesuai sesi upload. Buat preview ulang.");
    }
}

export const preview = async (kind: OutletUploadKindDTO, file: File): Promise<ResponseOutletUploadPreviewDTO> => {
    const formData = new FormData();
    formData.append("file", file);
    const value = await apiFetch<unknown>(`${base(kind)}/preview`, { method: "POST", formData });
    const result = parseResponse(ResponseOutletUploadPreviewSchema, value);
    assertSession(kind, result);
    return result;
};

export const getPreview = async (
    kind: OutletUploadKindDTO,
    uploadId: string,
    query: QueryOutletUploadDTO,
): Promise<ResponseOutletUploadDetailDTO> => {
    const value = await apiFetch<unknown>(`${base(kind)}/preview/${encodeURIComponent(uploadId)}`, {
        searchParams: { page: query.page, take: query.take },
    });
    const result = parseResponse(ResponseOutletUploadDetailSchema, value);
    assertSession(kind, result.preview, uploadId);
    return result;
};

export const execute = async (
    kind: OutletUploadKindDTO,
    body: RequestOutletUploadDTO,
): Promise<ResponseOutletUploadDTO> => {
    const value = await apiFetch<unknown>(`${base(kind)}/execute`, { method: "POST", json: body });
    const result = parseResponse(ResponseOutletUploadSchema, value);
    assertSession(kind, result, body.upload_id);
    return result;
};
