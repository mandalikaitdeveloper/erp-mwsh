import {
    RequestRMIssuanceReportSchema, ResponseRMIssuanceReportSchema, type RequestRMIssuanceReportDTO, type ResponseRMIssuanceReportDTO,
    RequestRMIssuanceRekapReportSchema, ResponseRMIssuanceRekapReportSchema, type RequestRMIssuanceRekapReportDTO, type ResponseRMIssuanceRekapReportDTO,
} from "@erp/shared/inventory/issuance/rm/issuance.schema";
import { apiFetch, apiFetchBlob } from "@/lib/api";
import type {
    QueryRMIssuanceDTO,
    QueryRMIssuanceRekapDTO,
    RequestRMIssuanceDTO,
    ResponseRMIssuanceDTO,
    ResponseRMIssuanceRekapDTO,
    RequestRMIssuanceLockDTO,
    ResponseRMIssuanceLockDTO,
} from "@erp/shared/inventory/issuance/rm/issuance.schema";

const BASE = "/inventory/issuance/rm";

export type RMIssuanceListResult = {
    items: ResponseRMIssuanceDTO[];
    total: number;
    page: number;
    take: number;
};

export type RMIssuanceRekapResult = {
    items: ResponseRMIssuanceRekapDTO[];
    total: number;
    year: number;
    month: number;
};

export type RMIssuanceBulkSaveResult = {
    items: ResponseRMIssuanceDTO[];
    updated: number;
};

export const list = (params: QueryRMIssuanceDTO): Promise<RMIssuanceListResult> =>
    apiFetch<RMIssuanceListResult>(BASE, { searchParams: params });

export const rekap = (
    params: QueryRMIssuanceRekapDTO,
): Promise<RMIssuanceRekapResult> =>
    apiFetch<RMIssuanceRekapResult>(`${BASE}/rekap`, { searchParams: params });

export const saveBulk = (
    body: RequestRMIssuanceDTO,
): Promise<RMIssuanceBulkSaveResult> =>
    apiFetch<RMIssuanceBulkSaveResult>(BASE, { method: "PUT", json: body });

export const lock = (body: RequestRMIssuanceLockDTO): Promise<ResponseRMIssuanceLockDTO> =>
    apiFetch<ResponseRMIssuanceLockDTO>(`${BASE}/lock`, {
        method: "POST",
        json: body,
    });

export const exportCsv = (params: QueryRMIssuanceDTO): Promise<Blob> =>
    apiFetchBlob(`${BASE}/export`, {
        searchParams: { ...params, page: undefined, take: undefined },
        headers: { Accept: "text/csv" },
    });

export const exportRekapCsv = (params: QueryRMIssuanceRekapDTO): Promise<Blob> =>
    apiFetchBlob(`${BASE}/rekap/export`, {
        searchParams: { ...params, page: undefined, take: undefined },
        headers: { Accept: "text/csv" },
    });

export const exportReportCsv = async (body: RequestRMIssuanceReportDTO): Promise<Blob> =>
    apiFetchBlob(`${BASE}/report/csv`, { method: "POST", json: RequestRMIssuanceReportSchema.parse(body) });

export const report = async (body: RequestRMIssuanceReportDTO): Promise<ResponseRMIssuanceReportDTO> =>
    ResponseRMIssuanceReportSchema.parse(await apiFetch<unknown>(`${BASE}/report/print`, { method: "POST", json: RequestRMIssuanceReportSchema.parse(body) }));

export const exportRekapReportCsv = async (body: RequestRMIssuanceRekapReportDTO): Promise<Blob> =>
    apiFetchBlob(`${BASE}/rekap/report/csv`, { method: "POST", json: RequestRMIssuanceRekapReportSchema.parse(body) });

export const rekapReport = async (body: RequestRMIssuanceRekapReportDTO): Promise<ResponseRMIssuanceRekapReportDTO> =>
    ResponseRMIssuanceRekapReportSchema.parse(await apiFetch<unknown>(`${BASE}/rekap/report/print`, { method: "POST", json: RequestRMIssuanceRekapReportSchema.parse(body) }));
