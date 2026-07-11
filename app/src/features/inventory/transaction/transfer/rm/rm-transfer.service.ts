import { apiFetch, apiFetchBlob } from "@/lib/api";
import type {
    RequestRMTransferDTO,
    RequestUpdateRMTransferDTO,
    RequestUpdateRMTransferStatusDTO,
    QueryRMTransferDTO,
    ResponseRMTransferDTO,
} from "./rm-transfer.schema";

const BASE = "/inventory/transaction/transfer/rm";

export const list = (
    params: QueryRMTransferDTO,
): Promise<{ data: ResponseRMTransferDTO[]; len: number }> =>
    apiFetch(BASE, { searchParams: params });

export const detail = (id: number): Promise<ResponseRMTransferDTO> =>
    apiFetch(`${BASE}/${id}`);

export const create = (body: RequestRMTransferDTO): Promise<ResponseRMTransferDTO> =>
    apiFetch(BASE, { method: "POST", json: body });

export const update = (
    id: number,
    body: RequestUpdateRMTransferDTO,
): Promise<ResponseRMTransferDTO> =>
    apiFetch(`${BASE}/${id}`, { method: "PUT", json: body });

export const updateStatus = (
    id: number,
    body: RequestUpdateRMTransferStatusDTO,
): Promise<ResponseRMTransferDTO> =>
    apiFetch(`${BASE}/${id}/status`, { method: "PATCH", json: body });

export const exportCsv = (params: QueryRMTransferDTO): Promise<Blob> =>
    apiFetchBlob(`${BASE}/export`, {
        searchParams: params as Record<string, string | number | boolean | null | undefined>,
        headers: { Accept: "text/csv" },
    });
