import {
    RequestFGIssuanceReportSchema, ResponseFGIssuanceReportSchema, type RequestFGIssuanceReportDTO, type ResponseFGIssuanceReportDTO,
    RequestFGIssuanceRekapReportSchema, ResponseFGIssuanceRekapReportSchema, type RequestFGIssuanceRekapReportDTO, type ResponseFGIssuanceRekapReportDTO,
} from "@erp/shared/inventory/issuance/fg/issuance.schema";
import { apiFetch, apiFetchBlob } from "@/lib/api";
import type {
    QueryFGIssuanceDTO,
    QueryFGIssuanceRekapDTO,
    RequestFGIssuanceDTO,
    ResponseFGIssuanceDTO,
    ResponseFGIssuanceRekapDTO,
    RequestFGIssuanceLockDTO,
    ResponseFGIssuanceLockDTO,
} from "@erp/shared/inventory/issuance/fg/issuance.schema";

const BASE = "/inventory/issuance/fg";

export type IssuanceListResult = {
    items: ResponseFGIssuanceDTO[];
    total: number;
    page: number;
    take: number;
};

export type IssuanceRekapResult = {
    items: ResponseFGIssuanceRekapDTO[];
    total: number;
    year: number;
    month: number;
};

export type IssuanceBulkSaveResult = {
    items: ResponseFGIssuanceDTO[];
    updated: number;
};

export const list = (params: QueryFGIssuanceDTO): Promise<IssuanceListResult> =>
    apiFetch<IssuanceListResult>(BASE, { searchParams: params });

export const rekap = (
    params: QueryFGIssuanceRekapDTO,
): Promise<IssuanceRekapResult> =>
    apiFetch<IssuanceRekapResult>(`${BASE}/rekap`, { searchParams: params });

export const saveBulk = (
    body: RequestFGIssuanceDTO,
): Promise<IssuanceBulkSaveResult> =>
    apiFetch<IssuanceBulkSaveResult>(BASE, { method: "PUT", json: body });

export const lock = (body: RequestFGIssuanceLockDTO): Promise<ResponseFGIssuanceLockDTO> =>
    apiFetch<ResponseFGIssuanceLockDTO>(`${BASE}/lock`, {
        method: "POST",
        json: body,
    });

export const exportCsv = (params: QueryFGIssuanceDTO): Promise<Blob> =>
    apiFetchBlob(`${BASE}/export`, {
        searchParams: { ...params, page: undefined, take: undefined },
        headers: { Accept: "text/csv" },
    });

export const exportRekapCsv = (params: QueryFGIssuanceRekapDTO): Promise<Blob> =>
    apiFetchBlob(`${BASE}/rekap/export`, {
        searchParams: { ...params, page: undefined, take: undefined },
        headers: { Accept: "text/csv" },
    });

export const exportReportCsv = async (body: RequestFGIssuanceReportDTO): Promise<Blob> =>
    apiFetchBlob(`${BASE}/report/csv`, { method: "POST", json: RequestFGIssuanceReportSchema.parse(body) });

export const report = async (body: RequestFGIssuanceReportDTO): Promise<ResponseFGIssuanceReportDTO> =>
    ResponseFGIssuanceReportSchema.parse(await apiFetch<unknown>(`${BASE}/report/print`, { method: "POST", json: RequestFGIssuanceReportSchema.parse(body) }));

export const exportRekapReportCsv = async (body: RequestFGIssuanceRekapReportDTO): Promise<Blob> =>
    apiFetchBlob(`${BASE}/rekap/report/csv`, { method: "POST", json: RequestFGIssuanceRekapReportSchema.parse(body) });

export const rekapReport = async (body: RequestFGIssuanceRekapReportDTO): Promise<ResponseFGIssuanceRekapReportDTO> =>
    ResponseFGIssuanceRekapReportSchema.parse(await apiFetch<unknown>(`${BASE}/rekap/report/print`, { method: "POST", json: RequestFGIssuanceRekapReportSchema.parse(body) }));
