import { apiFetch } from "@/lib/api";
import type {
    ResponseResyncOneDTO,
    ResponseResyncFailedDTO,
    ResponseResyncAllDTO,
    ResponseResyncAllStatusDTO,
} from "./sheet.schema";

const BASE = "/inventory/fg/sheet";

export const resyncOne = (slug: string): Promise<ResponseResyncOneDTO> =>
    apiFetch(`${BASE}/resync/${slug}`, { method: "POST" });

export const resyncFailed = (): Promise<ResponseResyncFailedDTO> =>
    apiFetch(`${BASE}/resync-failed`, { method: "POST" });

export const resyncAll = (): Promise<ResponseResyncAllDTO> =>
    apiFetch(`${BASE}/resync-all`, { method: "POST" });

export const getResyncAllStatus = (): Promise<ResponseResyncAllStatusDTO> =>
    apiFetch(`${BASE}/resync-all/status`, { method: "GET" });
