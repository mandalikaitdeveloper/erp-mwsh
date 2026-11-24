import {
    ResponseSignOffSchema,
    type QueryDiscontinueSignOffDTO,
    type RequestDiscontinueRevokeDTO,
    type RequestDiscontinueSignOffDTO,
    type ResponseSignOffDTO,
} from "@erp/shared/forecast/sign-off/sign-off.schema";
import { apiFetch } from "@/lib/api";

// The wire carries dates as ISO strings; the shared schema turns them into Date.
const parseView = (request: Promise<unknown>): Promise<ResponseSignOffDTO> => request.then((response) => ResponseSignOffSchema.parse(response));

const BASE = "/forecast/discontinue/sign-off";

export const getDiscontinue = (params: QueryDiscontinueSignOffDTO): Promise<ResponseSignOffDTO> =>
    parseView(apiFetch<unknown>(BASE, { searchParams: params }));

export const signDiscontinue = (body: RequestDiscontinueSignOffDTO): Promise<ResponseSignOffDTO> =>
    parseView(apiFetch<unknown>(BASE, { method: "POST", json: body }));

export const revokeDiscontinue = (body: RequestDiscontinueRevokeDTO): Promise<ResponseSignOffDTO> =>
    parseView(apiFetch<unknown>(`${BASE}/revoke`, { method: "POST", json: body }));

// Approver sign-off "Diketahui" (BR26).
export const signDiscontinueApprover = (body: RequestDiscontinueSignOffDTO): Promise<ResponseSignOffDTO> =>
    parseView(apiFetch<unknown>(`${BASE}/approver`, { method: "POST", json: body }));

export const revokeDiscontinueApprover = (body: RequestDiscontinueRevokeDTO): Promise<ResponseSignOffDTO> =>
    parseView(apiFetch<unknown>(`${BASE}/approver/revoke`, { method: "POST", json: body }));
