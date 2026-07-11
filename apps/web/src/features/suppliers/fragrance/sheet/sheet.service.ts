import { apiFetch } from "@/lib/api";
import type {
    ResponseEnqueueFragranceSheetSyncDTO,
    ResponseResyncFailedFragranceSheetDTO,
    ResponseResyncAllFragranceSheetDTO,
    ResponseResyncAllStatusFragranceSheetDTO,
} from "./sheet.schema";

const BASE = "/suppliers/fragrance/sheet";

export const resyncOne = (slug: string): Promise<ResponseEnqueueFragranceSheetSyncDTO> =>
    apiFetch(`${BASE}/resync/${slug}`, { method: "POST" });

export const resyncFailed = (): Promise<ResponseResyncFailedFragranceSheetDTO> =>
    apiFetch(`${BASE}/resync-failed`, { method: "POST" });

export const resyncAll = (): Promise<ResponseResyncAllFragranceSheetDTO> =>
    apiFetch(`${BASE}/resync-all`, { method: "POST" });

export const getResyncAllStatus = (): Promise<ResponseResyncAllStatusFragranceSheetDTO> =>
    apiFetch(`${BASE}/resync-all/status`, { method: "GET" });
