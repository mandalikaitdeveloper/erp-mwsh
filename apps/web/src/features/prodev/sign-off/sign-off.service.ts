import {
    ResponseSignOffSchema,
    type QueryProdevSignOffDTO,
    type RequestProdevRevokeDTO,
    type RequestProdevSignOffDTO,
    type ResponseSignOffDTO,
} from "@erp/shared/forecast/sign-off/sign-off.schema";
import { apiFetch } from "@/lib/api";

// The wire carries dates as ISO strings; the shared schema turns them into Date.
const parseView = (request: Promise<unknown>): Promise<ResponseSignOffDTO> => request.then((response) => ResponseSignOffSchema.parse(response));

const BASE = "/prodev/projections";
const path = (id: string): string => `${BASE}/${encodeURIComponent(id)}/sign-off`;

export const get = (id: string, params: QueryProdevSignOffDTO): Promise<ResponseSignOffDTO> =>
    parseView(apiFetch<unknown>(path(id), { searchParams: params }));

export const sign = (id: string, body: RequestProdevSignOffDTO): Promise<ResponseSignOffDTO> =>
    parseView(apiFetch<unknown>(path(id), { method: "POST", json: body }));

export const revoke = (id: string, body: RequestProdevRevokeDTO): Promise<ResponseSignOffDTO> =>
    parseView(apiFetch<unknown>(`${path(id)}/revoke`, { method: "POST", json: body }));

// Approver sign-off "Diketahui" (BR26).
export const signApprover = (id: string, body: RequestProdevSignOffDTO): Promise<ResponseSignOffDTO> =>
    parseView(apiFetch<unknown>(`${path(id)}/approver`, { method: "POST", json: body }));

export const revokeApprover = (id: string, body: RequestProdevRevokeDTO): Promise<ResponseSignOffDTO> =>
    parseView(apiFetch<unknown>(`${path(id)}/approver/revoke`, { method: "POST", json: body }));
