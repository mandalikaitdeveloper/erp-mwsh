import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type {
    QueryProdevAdoptableGroupDTO,
    QueryProdevFgOptionDTO,
    QueryProdevReferenceGroupDTO,
    QueryProdevReferenceMemberDTO,
    QueryProdevRmOptionDTO,
    ResponseListProdevAdoptableGroupDTO,
    ResponseListProdevFgOptionDTO,
    ResponseProdevReferenceBomDTO,
    ResponseProdevReferenceGroupDTO,
    ResponseProdevReferenceMemberDTO,
    ResponseProdevRmOptionDTO,
} from "@erp/shared/prodev/options.schema";

const BASE = "/prodev";

export const fgOptions = (params: QueryProdevFgOptionDTO): Promise<ResponseListProdevFgOptionDTO> =>
    apiFetch<ResponseListProdevFgOptionDTO>(`${BASE}/fg-options`, { searchParams: params });

export const adoptableGroups = (params: QueryProdevAdoptableGroupDTO): Promise<ResponseListProdevAdoptableGroupDTO> =>
    apiFetch<ResponseListProdevAdoptableGroupDTO>(`${BASE}/adoptable-groups`, { searchParams: params });

export const referenceGroups = (
    params: QueryProdevReferenceGroupDTO,
): Promise<PaginatedResponse<ResponseProdevReferenceGroupDTO, QueryProdevReferenceGroupDTO>> =>
    apiFetch<PaginatedResponse<ResponseProdevReferenceGroupDTO, QueryProdevReferenceGroupDTO>>(
        `${BASE}/reference-groups`,
        { searchParams: params },
    );

export const referenceMembers = (
    groupId: string,
    params: QueryProdevReferenceMemberDTO,
): Promise<PaginatedResponse<ResponseProdevReferenceMemberDTO, QueryProdevReferenceMemberDTO>> =>
    apiFetch<PaginatedResponse<ResponseProdevReferenceMemberDTO, QueryProdevReferenceMemberDTO>>(
        `${BASE}/reference-groups/${groupId}/members`,
        { searchParams: params },
    );

export const referenceBom = (fgSlug: string): Promise<ResponseProdevReferenceBomDTO> =>
    apiFetch<ResponseProdevReferenceBomDTO>(`${BASE}/reference-fg/${encodeURIComponent(fgSlug)}/bom`);

export const rmOptions = (
    params: QueryProdevRmOptionDTO,
): Promise<PaginatedResponse<ResponseProdevRmOptionDTO, QueryProdevRmOptionDTO>> =>
    apiFetch<PaginatedResponse<ResponseProdevRmOptionDTO, QueryProdevRmOptionDTO>>(`${BASE}/rm-options`, {
        searchParams: params,
    });
