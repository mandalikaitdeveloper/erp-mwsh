import { apiFetch } from "@/lib/api";
import type {
    ResponseEnqueueSupplierSheetSyncDTO,
    ResponseResyncFailedSupplierSheetDTO,
    ResponseResyncAllSupplierSheetDTO,
    ResponseResyncAllStatusSupplierSheetDTO,
} from "./sheet.schema";

const BASE = "/suppliers/sheet";

export const resyncOne = (slug: string): Promise<ResponseEnqueueSupplierSheetSyncDTO> =>
    apiFetch(`${BASE}/resync/${slug}`, { method: "POST" });

export const resyncFailed = (): Promise<ResponseResyncFailedSupplierSheetDTO> =>
    apiFetch(`${BASE}/resync-failed`, { method: "POST" });

export const resyncAll = (): Promise<ResponseResyncAllSupplierSheetDTO> =>
    apiFetch(`${BASE}/resync-all`, { method: "POST" });

export const getResyncAllStatus = (): Promise<ResponseResyncAllStatusSupplierSheetDTO> =>
    apiFetch(`${BASE}/resync-all/status`, { method: "GET" });
