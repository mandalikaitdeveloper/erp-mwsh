import { apiFetch } from "@/lib/api";
import type {
    ResponseRMImportDTO as ResponseRMImport,
    ResponseRMImportPreviewDTO as ResponseRMImportPreview,
    ResponseEnqueueRMImportDTO as ResponseEnqueueRMImport,
    ResponseRMImportStatusDTO as ResponseRMImportStatus,
    ImportMode,
} from "@erp/shared/inventory/rm/import/import.schema";

const BASE = "/inventory/rm/import";

export const preview = (file: File): Promise<ResponseRMImport> => {
    const fd = new FormData();
    fd.append("file", file);
    return apiFetch(`${BASE}/preview`, { method: "POST", formData: fd });
};

export const getPreview = (importId: string): Promise<ResponseRMImportPreview> =>
    apiFetch(`${BASE}/preview/${importId}`);

export const execute = (importId: string, mode: ImportMode = "update"): Promise<ResponseEnqueueRMImport> =>
    apiFetch(`${BASE}/execute`, { method: "POST", json: { import_id: importId, mode } });

export const getStatus = (importId: string): Promise<ResponseRMImportStatus> =>
    apiFetch(`${BASE}/status/${importId}`);
