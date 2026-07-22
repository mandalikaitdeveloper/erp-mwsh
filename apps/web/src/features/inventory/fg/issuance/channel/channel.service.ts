import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type {
    QueryChannelDTO,
    RequestChannelDTO,
    ResponseChannelDTO,
} from "@erp/shared/inventory/fg/issuance/channel/channel.schema";

const BASE = "/inventory/fg/issuance/channels";

export const list = (
    params: QueryChannelDTO = {},
): Promise<PaginatedResponse<ResponseChannelDTO, QueryChannelDTO>> =>
    apiFetch<PaginatedResponse<ResponseChannelDTO, QueryChannelDTO>>(BASE, {
        searchParams: params,
    });

export const create = (body: RequestChannelDTO): Promise<ResponseChannelDTO> =>
    apiFetch<ResponseChannelDTO>(BASE, { method: "POST", json: body });

export const update = (
    id: number,
    body: Partial<Omit<RequestChannelDTO, "code">>,
): Promise<ResponseChannelDTO> =>
    apiFetch<ResponseChannelDTO>(`${BASE}/${id}`, {
        method: "PATCH",
        json: body,
    });

export const deleteChannel = (id: number): Promise<{ deleted: true }> =>
    apiFetch<{ deleted: true }>(`${BASE}/${id}`, { method: "DELETE" });
