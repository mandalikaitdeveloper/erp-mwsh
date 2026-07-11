import { apiFetch, apiFetchBlob } from "@/lib/api";
import type {
    RequestFGTransferDTO,
    RequestUpdateFGTransferDTO,
    RequestUpdateFGTransferStatusDTO,
    QueryFGTransferDTO,
    ResponseFGTransferDTO,
} from "./fg-transfer.schema";

const BASE = "/inventory/transaction/transfer/fg";

export const list = (
    params: QueryFGTransferDTO,
): Promise<{ data: ResponseFGTransferDTO[]; len: number }> =>
    apiFetch(BASE, { searchParams: params });

export const detail = (id: number): Promise<ResponseFGTransferDTO> =>
    apiFetch(`${BASE}/${id}`);

export const create = (body: RequestFGTransferDTO): Promise<ResponseFGTransferDTO> =>
    apiFetch(BASE, { method: "POST", json: body });

export const update = (
    id: number,
    body: RequestUpdateFGTransferDTO,
): Promise<ResponseFGTransferDTO> =>
    apiFetch(`${BASE}/${id}`, { method: "PUT", json: body });

export const updateStatus = (
    id: number,
    body: RequestUpdateFGTransferStatusDTO,
): Promise<ResponseFGTransferDTO> =>
    apiFetch(`${BASE}/${id}/status`, { method: "PATCH", json: body });

export const exportCsv = (params: QueryFGTransferDTO): Promise<Blob> =>
    apiFetchBlob(`${BASE}/export`, {
        searchParams: params as Record<string, string | number | boolean | null | undefined>,
        headers: { Accept: "text/csv" },
    });
