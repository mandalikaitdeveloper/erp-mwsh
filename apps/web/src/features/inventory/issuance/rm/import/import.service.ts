import { apiFetch } from "@/lib/api";
import type {
    ResponseRMIssuanceImportPreviewDTO,
    ResponseEnqueueRMIssuanceImportDTO,
    ResponseRMIssuanceImportStatusDTO,
    RequestExecuteRMIssuanceImportDTO,
} from "@erp/shared/inventory/issuance/rm/import/import.schema";
const BASE = "/inventory/issuance/rm/import";

export const preview = (file: File): Promise<ResponseRMIssuanceImportPreviewDTO> => {
    const formData = new FormData();
    formData.append("file", file);
    return apiFetch<ResponseRMIssuanceImportPreviewDTO>(`${BASE}/preview`, {
        method: "POST",
        formData,
    });
};

export const getPreview = (importId: string): Promise<ResponseRMIssuanceImportPreviewDTO> =>
    apiFetch<ResponseRMIssuanceImportPreviewDTO>(`${BASE}/preview/${importId}`);

export const execute = (
    body: RequestExecuteRMIssuanceImportDTO,
): Promise<ResponseEnqueueRMIssuanceImportDTO> =>
    apiFetch<ResponseEnqueueRMIssuanceImportDTO>(`${BASE}/execute`, {
        method: "POST",
        json: body,
    });

export const getStatus = (importId: string): Promise<ResponseRMIssuanceImportStatusDTO> =>
    apiFetch<ResponseRMIssuanceImportStatusDTO>(`${BASE}/status/${importId}`);
