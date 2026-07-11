import { apiFetch } from "@/lib/api";
import type {
    ResponseFGImport,
    ResponseFGImportPreview,
    ResponseEnqueueFGImport,
    ResponseFGImportStatus,
    ImportMode,
} from "./import.schema";

const BASE = "/inventory/fg/import";

export const preview = (file: File): Promise<ResponseFGImport> => {
    const fd = new FormData();
    fd.append("file", file);
    return apiFetch(`${BASE}/preview`, { method: "POST", formData: fd });
};

export const getPreview = (importId: string): Promise<ResponseFGImportPreview> =>
    apiFetch(`${BASE}/preview/${importId}`);

export const execute = (importId: string, mode: ImportMode = "update"): Promise<ResponseEnqueueFGImport> =>
    apiFetch(`${BASE}/execute`, { method: "POST", json: { import_id: importId, mode } });

export const getStatus = (importId: string): Promise<ResponseFGImportStatus> =>
    apiFetch(`${BASE}/status/${importId}`);
