import type {
    QueryProdevSignOffDTO,
    RequestProdevRevokeDTO,
    RequestProdevSignOffDTO,
    ResponseSignOffDTO,
} from "@erp/shared/forecast/sign-off/sign-off.schema";
import { apiFetch } from "@/lib/api";

const BASE = "/prodev/projections";
const path = (id: string): string => `${BASE}/${encodeURIComponent(id)}/sign-off`;

export const get = (id: string, params: QueryProdevSignOffDTO): Promise<ResponseSignOffDTO> =>
    apiFetch<ResponseSignOffDTO>(path(id), { searchParams: params });

export const sign = (id: string, body: RequestProdevSignOffDTO): Promise<ResponseSignOffDTO> =>
    apiFetch<ResponseSignOffDTO>(path(id), { method: "POST", json: body });

export const revoke = (id: string, body: RequestProdevRevokeDTO): Promise<ResponseSignOffDTO> =>
    apiFetch<ResponseSignOffDTO>(`${path(id)}/revoke`, { method: "POST", json: body });
