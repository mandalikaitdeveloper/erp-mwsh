import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type {
    QueryIssuanceChannelDTO,
    RequestIssuanceChannelDTO,
    ResponseIssuanceChannelDTO,
} from "@erp/shared/item/issuance/channel/channel.schema";

const BASE = "/item/issuance/channels";

export const list = (
    params: QueryIssuanceChannelDTO = {},
): Promise<PaginatedResponse<ResponseIssuanceChannelDTO, QueryIssuanceChannelDTO>> =>
    apiFetch<PaginatedResponse<ResponseIssuanceChannelDTO, QueryIssuanceChannelDTO>>(BASE, {
        searchParams: params,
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
