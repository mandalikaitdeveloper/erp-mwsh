import {
    ResponseSignOffSchema,
    type QueryRmSignOffDTO,
    type RequestRmRevokeDTO,
    type RequestRmSignOffDTO,
    type ResponseSignOffDTO,
} from "@erp/shared/forecast/sign-off/sign-off.schema";
import { apiFetch } from "@/lib/api";

// The wire carries dates as ISO strings; the shared schema turns them into Date.
const parseView = (request: Promise<unknown>): Promise<ResponseSignOffDTO> => request.then((response) => ResponseSignOffSchema.parse(response));

const BASE = "/forecast/rm/sign-off";

export const getRm = (params: QueryRmSignOffDTO): Promise<ResponseSignOffDTO> =>
    parseView(apiFetch<unknown>(BASE, { searchParams: params }));

// Approver sign-off "Diketahui" (BR26): same bodies as the maker; the server checks the mapped candidate-approve key.
// removed in T30 with the candidates feature
export const signRmApprover =(body: RequestRmSignOffDTO): Promise<ResponseSignOffDTO> =>
    parseView(apiFetch<unknown>(`${BASE}/approver`, { method: "POST", json: body }));

// removed in T30 with the candidates feature
export const revokeRmApprover = (body: RequestRmRevokeDTO): Promise<ResponseSignOffDTO> =>
    parseView(apiFetch<unknown>(`${BASE}/approver/revoke`, { method: "POST", json: body }));
