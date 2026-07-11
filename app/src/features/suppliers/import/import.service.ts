import { apiFetch } from "@/lib/api";
import type {
    ResponseSupplierImport,
    ResponseSupplierImportPreview,
    ResponseEnqueueSupplierImport,
    ResponseSupplierImportStatus,
    ImportMode,
} from "./import.schema";

const BASE = "/suppliers/import";

export const preview = (file: File): Promise<ResponseSupplierImport> => {
    const fd = new FormData();
    fd.append("file", file);
    return apiFetch(`${BASE}/preview`, { method: "POST", formData: fd });
};

export const getPreview = (importId: string): Promise<ResponseSupplierImportPreview> =>
    apiFetch(`${BASE}/preview/${importId}`);

export const execute = (importId: string, mode: ImportMode = "update"): Promise<ResponseEnqueueSupplierImport> =>
    apiFetch(`${BASE}/execute`, { method: "POST", json: { import_id: importId, mode } });

export const getStatus = (importId: string): Promise<ResponseSupplierImportStatus> =>
    apiFetch(`${BASE}/status/${importId}`);
