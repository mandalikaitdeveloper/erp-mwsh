import { apiFetch } from "@/lib/api";
import type {
    ResponseFGIssuanceImportPreviewDTO,
    ResponseEnqueueFGIssuanceImportDTO,
    ResponseFGIssuanceImportStatusDTO,
    RequestExecuteFGIssuanceImportDTO,
} from "@erp/shared/inventory/fg/issuance/import/import.schema";

const BASE = "/inventory/fg/issuance/import";

export const preview = (file: File): Promise<ResponseFGIssuanceImportPreviewDTO> => {
    const formData = new FormData();
    formData.append("file", file);
    return apiFetch<ResponseFGIssuanceImportPreviewDTO>(`${BASE}/preview`, {
        method: "POST",
        formData,
    });
};

export const getPreview = (importId: string): Promise<ResponseFGIssuanceImportPreviewDTO> =>
    apiFetch<ResponseFGIssuanceImportPreviewDTO>(`${BASE}/preview/${importId}`);

export const execute = (
    body: RequestExecuteFGIssuanceImportDTO,
): Promise<ResponseEnqueueFGIssuanceImportDTO> =>
    apiFetch<ResponseEnqueueFGIssuanceImportDTO>(`${BASE}/execute`, {
        method: "POST",
        json: body,
    });

export const getStatus = (importId: string): Promise<ResponseFGIssuanceImportStatusDTO> =>
    apiFetch<ResponseFGIssuanceImportStatusDTO>(`${BASE}/status/${importId}`);
