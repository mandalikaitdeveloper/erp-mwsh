import { apiFetch } from "@/lib/api";
import type {
    ResponseEnqueueRMSheetSyncDTO,
    ResponseResyncFailedRMSheetDTO,
    ResponseResyncAllRMSheetDTO,
    ResponseResyncAllStatusRMSheetDTO,
} from "@erp/shared/inventory/rm/sheet/sheet.schema";

const BASE = "/inventory/rm/sheet";

export const resyncOne = (slug: string): Promise<ResponseEnqueueRMSheetSyncDTO> =>
    apiFetch(`${BASE}/resync/${slug}`, { method: "POST" });

export const resyncFailed = (): Promise<ResponseResyncFailedRMSheetDTO> =>
    apiFetch(`${BASE}/resync-failed`, { method: "POST" });

export const resyncAll = (): Promise<ResponseResyncAllRMSheetDTO> =>
    apiFetch(`${BASE}/resync-all`, { method: "POST" });

export const getResyncAllStatus = (): Promise<ResponseResyncAllStatusRMSheetDTO> =>
    apiFetch(`${BASE}/resync-all/status`, { method: "GET" });
