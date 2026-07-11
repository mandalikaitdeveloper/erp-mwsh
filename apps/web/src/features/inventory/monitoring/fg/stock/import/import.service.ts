import { apiFetch } from "@/lib/api";
import type { ResponseFGStockImportDTO, ResponseFGStockImportStatusDTO } from "./import.schema";

const BASE = "/inventory/monitoring/fg/stock/import";

export const preview = (file: File): Promise<ResponseFGStockImportDTO> => {
    const fd = new FormData();
    fd.append("file", file);
    return apiFetch(`${BASE}/preview`, { method: "POST", formData: fd });
};

export const execute = (import_id: string, location_id: number): Promise<{ import_id: string; jobId: string; state: string }> =>
    apiFetch(`${BASE}/execute`, { method: "POST", json: { import_id, location_id } });

export const status = (import_id: string): Promise<ResponseFGStockImportStatusDTO> =>
    apiFetch(`${BASE}/status/${import_id}`);
