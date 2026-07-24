import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type {
    QueryIssuanceChannelDTO,
    RequestIssuanceChannelDTO,
    ResponseIssuanceChannelDTO,
} from "@erp/shared/inventory/issuance/channel/channel.schema";

const BASE = "/inventory/issuance/channels";

type ListParams = { is_active?: boolean; page?: number; take?: number };

export const list = (
    params: QueryIssuanceChannelDTO = {},
): Promise<PaginatedResponse<ResponseIssuanceChannelDTO, ListParams>> =>
    apiFetch<PaginatedResponse<ResponseIssuanceChannelDTO, ListParams>>(BASE, {
        searchParams: params as unknown as ListParams,
    });

export const create = (body: RequestIssuanceChannelDTO): Promise<ResponseIssuanceChannelDTO> =>
    apiFetch<ResponseIssuanceChannelDTO>(BASE, { method: "POST", json: body });

export const update = (
    id: number,
    body: Partial<Omit<RequestIssuanceChannelDTO, "code">>,
): Promise<ResponseIssuanceChannelDTO> =>
    apiFetch<ResponseIssuanceChannelDTO>(`${BASE}/${id}`, {
        method: "PATCH",
        json: body,
    });

export const deleteChannel = (id: number): Promise<{ deleted: true }> =>
    apiFetch<{ deleted: true }>(`${BASE}/${id}`, { method: "DELETE" });
