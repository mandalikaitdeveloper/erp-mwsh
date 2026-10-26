import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type {
    QueryIntegrationClientDTO, QueryIntegrationStockLocationOptionDTO, RequestIntegrationApiKeyDTO, RequestIntegrationClientDTO,
    ResponseIntegrationApiKeyCreatedDTO, ResponseIntegrationClientDTO, ResponseIntegrationClientDetailDTO,
    ResponseIntegrationStockLocationOptionDTO,
} from "@erp/shared/integration/client/client.schema";

const BASE = "/integration-clients";

export const list = (params: QueryIntegrationClientDTO = {}): Promise<PaginatedResponse<ResponseIntegrationClientDTO, QueryIntegrationClientDTO>> =>
    apiFetch<PaginatedResponse<ResponseIntegrationClientDTO, QueryIntegrationClientDTO>>(BASE, { searchParams: params });
export const detail = (code: string): Promise<ResponseIntegrationClientDetailDTO> =>
    apiFetch<ResponseIntegrationClientDetailDTO>(`${BASE}/${code}`);
export const create = (body: RequestIntegrationClientDTO): Promise<ResponseIntegrationClientDetailDTO> =>
    apiFetch<ResponseIntegrationClientDetailDTO>(BASE, { method: "POST", json: body });
export const update = (code: string, body: Partial<Omit<RequestIntegrationClientDTO, "code">>): Promise<ResponseIntegrationClientDetailDTO> =>
    apiFetch<ResponseIntegrationClientDetailDTO>(`${BASE}/${code}`, { method: "PUT", json: body });
export const stockLocationOptions = (
    params: QueryIntegrationStockLocationOptionDTO,
): Promise<PaginatedResponse<ResponseIntegrationStockLocationOptionDTO, QueryIntegrationStockLocationOptionDTO>> =>
    apiFetch<PaginatedResponse<ResponseIntegrationStockLocationOptionDTO, QueryIntegrationStockLocationOptionDTO>>(
        `${BASE}/stock-location-options`, { searchParams: params });
export const suspend = (code: string): Promise<ResponseIntegrationClientDTO> =>
    apiFetch<ResponseIntegrationClientDTO>(`${BASE}/${code}/suspend`, { method: "POST" });
export const activate = (code: string): Promise<ResponseIntegrationClientDTO> =>
    apiFetch<ResponseIntegrationClientDTO>(`${BASE}/${code}/activate`, { method: "POST" });
export const createKey = (code: string, body: RequestIntegrationApiKeyDTO): Promise<ResponseIntegrationApiKeyCreatedDTO> =>
    apiFetch<ResponseIntegrationApiKeyCreatedDTO>(`${BASE}/${code}/keys`, { method: "POST", json: body });
export const revokeKey = (code: string, prefix: string): Promise<ResponseIntegrationClientDTO> =>
    apiFetch<ResponseIntegrationClientDTO>(`${BASE}/${code}/keys/${prefix}/revoke`, { method: "POST" });
