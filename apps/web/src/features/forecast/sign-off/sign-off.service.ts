import {
    ResponseSignOffSchema,
    type QueryDiscontinueSignOffDTO,
    type QueryRmSignOffDTO,
    type RequestDiscontinueRevokeDTO,
    type RequestDiscontinueSignOffDTO,
    type RequestRmRevokeDTO,
    type RequestRmSignOffDTO,
    type ResponseSignOffDTO,
} from "@erp/shared/forecast/sign-off/sign-off.schema";
import { apiFetch } from "@/lib/api";

// The wire carries dates as ISO strings; the shared schema turns them into Date.
const parseView = (request: Promise<unknown>): Promise<ResponseSignOffDTO> => request.then((response) => ResponseSignOffSchema.parse(response));

const RM = "/forecast/rm/sign-off";
const DISCONTINUE = "/forecast/discontinue/sign-off";

export const getRm = (params: QueryRmSignOffDTO): Promise<ResponseSignOffDTO> =>
    parseView(apiFetch<unknown>(RM, { searchParams: params }));

export const signRm = (body: RequestRmSignOffDTO): Promise<ResponseSignOffDTO> =>
    parseView(apiFetch<unknown>(RM, { method: "POST", json: body }));

export const revokeRm = (body: RequestRmRevokeDTO): Promise<ResponseSignOffDTO> =>
    parseView(apiFetch<unknown>(`${RM}/revoke`, { method: "POST", json: body }));

export const getDiscontinue = (params: QueryDiscontinueSignOffDTO): Promise<ResponseSignOffDTO> =>
    parseView(apiFetch<unknown>(DISCONTINUE, { searchParams: params }));

export const signDiscontinue = (body: RequestDiscontinueSignOffDTO): Promise<ResponseSignOffDTO> =>
    parseView(apiFetch<unknown>(DISCONTINUE, { method: "POST", json: body }));

export const revokeDiscontinue = (body: RequestDiscontinueRevokeDTO): Promise<ResponseSignOffDTO> =>
    parseView(apiFetch<unknown>(`${DISCONTINUE}/revoke`, { method: "POST", json: body }));
