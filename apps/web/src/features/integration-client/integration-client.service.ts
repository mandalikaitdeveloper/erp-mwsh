import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type {
    QueryIntegrationClientDTO, QueryIntegrationStockLocationOptionDTO, RequestIntegrationApiKeyDTO, RequestIntegrationClientDTO,
    RequestIntegrationSsoSecretDTO, RequestIntegrationSsoSettingsDTO,
    ResponseIntegrationApiKeyCreatedDTO, ResponseIntegrationClientDTO, ResponseIntegrationClientDetailDTO,
    ResponseIntegrationSsoSecretCreatedDTO, ResponseIntegrationStockLocationOptionDTO,
} from "@erp/shared/integration/client/client.schema";
import type {
    RequestSsoCatalogApplyDTO, ResponseSsoCatalogApplyDTO, ResponseSsoCatalogDTO, ResponseSsoCatalogPreviewDTO, SsoCatalogManifestDTO,
} from "@erp/shared/integration/client/catalog/catalog.schema";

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
export const updateSso = (code: string, body: RequestIntegrationSsoSettingsDTO): Promise<ResponseIntegrationClientDetailDTO> =>
    apiFetch<ResponseIntegrationClientDetailDTO>(`${BASE}/${code}/sso`, { method: "PUT", json: body });
export const createSsoSecret = (code: string, body: RequestIntegrationSsoSecretDTO): Promise<ResponseIntegrationSsoSecretCreatedDTO> =>
    apiFetch<ResponseIntegrationSsoSecretCreatedDTO>(`${BASE}/${code}/sso/secrets`, { method: "POST", json: body });
export const revokeSsoSecret = (code: string, prefix: string): Promise<ResponseIntegrationClientDetailDTO> =>
    apiFetch<ResponseIntegrationClientDetailDTO>(`${BASE}/${code}/sso/secrets/${prefix}/revoke`, { method: "POST" });
export const ssoCatalog = (code: string): Promise<ResponseSsoCatalogDTO> =>
    apiFetch<ResponseSsoCatalogDTO>(`${BASE}/${code}/sso/catalog`);
export const previewSsoCatalog = (code: string, manifest: SsoCatalogManifestDTO): Promise<ResponseSsoCatalogPreviewDTO> =>
    apiFetch<ResponseSsoCatalogPreviewDTO>(`${BASE}/${code}/sso/catalog/preview`, { method: "POST", json: manifest });
export const applySsoCatalog = (code: string, body: RequestSsoCatalogApplyDTO): Promise<ResponseSsoCatalogApplyDTO> =>
    apiFetch<ResponseSsoCatalogApplyDTO>(`${BASE}/${code}/sso/catalog`, { method: "PUT", json: body });
