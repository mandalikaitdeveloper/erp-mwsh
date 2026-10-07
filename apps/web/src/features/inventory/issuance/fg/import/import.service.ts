import { ApiClientError, apiFetch } from "@/lib/api";
import {
    ResponseFGIssuanceImportPreviewSchema,
    ResponseEnqueueFGIssuanceImportSchema,
    ResponseFGIssuanceImportStatusSchema,
    type ResponseFGIssuanceImportPreviewDTO,
    type ResponseEnqueueFGIssuanceImportDTO,
    type ResponseFGIssuanceImportStatusDTO,
    type RequestExecuteFGIssuanceImportDTO,
} from "@erp/shared/inventory/issuance/fg/import/import.schema";

const BASE = "/inventory/issuance/fg/import";

export const preview = async (file: File): Promise<ResponseFGIssuanceImportPreviewDTO> => {
    const formData = new FormData();
    formData.append("file", file);
    const response = await apiFetch<unknown>(`${BASE}/preview`, {
        method: "POST",
        formData,
    });
    const parsed = ResponseFGIssuanceImportPreviewSchema.safeParse(response);
    if (!parsed.success) throw new ApiClientError(502, "Respons preview import tidak valid");
    return parsed.data;
};

export const getPreview = async (importId: string): Promise<ResponseFGIssuanceImportPreviewDTO> => {
    const response = await apiFetch<unknown>(`${BASE}/preview/${importId}`);
    const parsed = ResponseFGIssuanceImportPreviewSchema.safeParse(response);
    if (!parsed.success) throw new ApiClientError(502, "Respons preview import tidak valid");
    return parsed.data;
};

export const execute = async (
    body: RequestExecuteFGIssuanceImportDTO,
): Promise<ResponseEnqueueFGIssuanceImportDTO> => {
    const response = await apiFetch<unknown>(`${BASE}/execute`, { method: "POST", json: body });
    const parsed = ResponseEnqueueFGIssuanceImportSchema.safeParse(response);
    if (!parsed.success) throw new ApiClientError(502, "Respons antrean import tidak valid");
    return parsed.data;
};

export const getStatus = async (importId: string): Promise<ResponseFGIssuanceImportStatusDTO> => {
    const response = await apiFetch<unknown>(`${BASE}/status/${importId}`);
    const parsed = ResponseFGIssuanceImportStatusSchema.safeParse(response);
    if (!parsed.success) throw new ApiClientError(502, "Respons status import tidak valid");
    return parsed.data;
};
