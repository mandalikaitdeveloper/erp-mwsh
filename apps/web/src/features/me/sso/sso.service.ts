import { apiFetch } from "@/lib/api";
import type { RequestSsoAuthorizeDTO, ResponseSsoAppDTO, ResponseSsoAuthorizeDTO } from "@erp/shared/me/sso/sso.schema";

const BASE = "/me/sso";

export const authorize = (body: RequestSsoAuthorizeDTO): Promise<ResponseSsoAuthorizeDTO> =>
    apiFetch<ResponseSsoAuthorizeDTO>(`${BASE}/authorize`, { method: "POST", json: body });
export const apps = (): Promise<ResponseSsoAppDTO[]> => apiFetch<ResponseSsoAppDTO[]>(`${BASE}/apps`);
