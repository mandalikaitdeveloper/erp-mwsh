import type {
    QueryDiscontinueSignOffDTO,
    QueryRmSignOffDTO,
    RequestDiscontinueRevokeDTO,
    RequestDiscontinueSignOffDTO,
    RequestRmRevokeDTO,
    RequestRmSignOffDTO,
    ResponseSignOffDTO,
} from "@erp/shared/forecast/sign-off/sign-off.schema";
import { apiFetch } from "@/lib/api";

const RM = "/forecast/rm/sign-off";
const DISCONTINUE = "/forecast/discontinue/sign-off";

export const getRm = (params: QueryRmSignOffDTO): Promise<ResponseSignOffDTO> =>
    apiFetch<ResponseSignOffDTO>(RM, { searchParams: params });

export const signRm = (body: RequestRmSignOffDTO): Promise<ResponseSignOffDTO> =>
    apiFetch<ResponseSignOffDTO>(RM, { method: "POST", json: body });

export const revokeRm = (body: RequestRmRevokeDTO): Promise<ResponseSignOffDTO> =>
    apiFetch<ResponseSignOffDTO>(`${RM}/revoke`, { method: "POST", json: body });

export const getDiscontinue = (params: QueryDiscontinueSignOffDTO): Promise<ResponseSignOffDTO> =>
    apiFetch<ResponseSignOffDTO>(DISCONTINUE, { searchParams: params });

export const signDiscontinue = (body: RequestDiscontinueSignOffDTO): Promise<ResponseSignOffDTO> =>
    apiFetch<ResponseSignOffDTO>(DISCONTINUE, { method: "POST", json: body });

export const revokeDiscontinue = (body: RequestDiscontinueRevokeDTO): Promise<ResponseSignOffDTO> =>
    apiFetch<ResponseSignOffDTO>(`${DISCONTINUE}/revoke`, { method: "POST", json: body });
