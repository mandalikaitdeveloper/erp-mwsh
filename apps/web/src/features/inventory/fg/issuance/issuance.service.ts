import { apiFetch, apiFetchBlob } from "@/lib/api";
import type {
    QueryIssuanceDTO,
    QueryIssuanceRekapDTO,
    RequestIssuanceBulkDTO,
    ResponseFGIssuanceDTO,
    RekapItemDTO,
    LockIssuanceDTO,
    ResponseLockIssuanceDTO,
} from "@erp/shared/inventory/fg/issuance/issuance.schema";

const BASE = "/inventory/fg/issuance";

export type IssuanceListResult = {
    items: ResponseFGIssuanceDTO[];
    total: number;
    page: number;
    take: number;
};

export type IssuanceRekapResult = {
    items: RekapItemDTO[];
    total: number;
    year: number;
    month: number;
};

export type IssuanceBulkSaveResult = {
    items: ResponseFGIssuanceDTO[];
    updated: number;
};

export const list = (params: QueryIssuanceDTO): Promise<IssuanceListResult> =>
    apiFetch<IssuanceListResult>(BASE, { searchParams: params });

export const rekap = (
    params: QueryIssuanceRekapDTO,
): Promise<IssuanceRekapResult> =>
    apiFetch<IssuanceRekapResult>(`${BASE}/rekap`, { searchParams: params });

export const saveBulk = (
    body: RequestIssuanceBulkDTO,
): Promise<IssuanceBulkSaveResult> =>
    apiFetch<IssuanceBulkSaveResult>(BASE, { method: "PUT", json: body });

export const lock = (body: LockIssuanceDTO): Promise<ResponseLockIssuanceDTO> =>
    apiFetch<ResponseLockIssuanceDTO>(`${BASE}/lock`, {
        method: "POST",
        json: body,
    });

export const exportCsv = (params: QueryIssuanceDTO): Promise<Blob> =>
    apiFetchBlob(`${BASE}/export`, {
        searchParams: { ...params, page: undefined, take: undefined },
        headers: { Accept: "text/csv" },
    });

export const exportRekapCsv = (params: QueryIssuanceRekapDTO): Promise<Blob> =>
    apiFetchBlob(`${BASE}/rekap/export`, {
        searchParams: { ...params, page: undefined, take: undefined },
        headers: { Accept: "text/csv" },
    });
