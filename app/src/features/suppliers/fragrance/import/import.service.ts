import { apiFetch } from "@/lib/api";
import type {
    ResponseFragranceImport,
    ResponseFragranceImportPreview,
    ResponseEnqueueFragranceImport,
    ResponseFragranceImportStatus,
    ImportMode,
} from "./import.schema";

const BASE = "/suppliers/fragrance/import";

export const preview = (file: File): Promise<ResponseFragranceImport> => {
    const fd = new FormData();
    fd.append("file", file);
    return apiFetch(`${BASE}/preview`, { method: "POST", formData: fd });
};

export const getPreview = (importId: string): Promise<ResponseFragranceImportPreview> =>
    apiFetch(`${BASE}/preview/${importId}`);

export const execute = (importId: string, mode: ImportMode = "update"): Promise<ResponseEnqueueFragranceImport> =>
    apiFetch(`${BASE}/execute`, { method: "POST", json: { import_id: importId, mode } });

export const getStatus = (importId: string): Promise<ResponseFragranceImportStatus> =>
    apiFetch(`${BASE}/status/${importId}`);
