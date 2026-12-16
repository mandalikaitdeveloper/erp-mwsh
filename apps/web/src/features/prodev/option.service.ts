import { apiFetch } from "@/lib/api";
import type { PaginatedResponse } from "@erp/shared";
import type {
    QueryProdevAdoptableGroupDTO,
    QueryProdevComponentOptionDTO,
    QueryProdevFgOptionDTO,
    QueryProdevReferenceGroupDTO,
    QueryProdevReferenceMemberDTO,
    ResponseProdevAdoptableGroupListDTO,
    ResponseProdevComponentOptionDTO,
    ResponseProdevFgOptionListDTO,
    ResponseProdevReferenceGroupDTO,
    ResponseProdevReferenceMemberDTO,
    ResponseProdevReferenceRecipeDTO,
} from "@erp/shared/prodev/options.schema";

const BASE = "/prodev";

export const fgOptions = (params: QueryProdevFgOptionDTO): Promise<ResponseProdevFgOptionListDTO> =>
    apiFetch<ResponseProdevFgOptionListDTO>(`${BASE}/fg-options`, { searchParams: params });

export const adoptableGroups = (params: QueryProdevAdoptableGroupDTO): Promise<ResponseProdevAdoptableGroupListDTO> =>
    apiFetch<ResponseProdevAdoptableGroupListDTO>(`${BASE}/adoptable-groups`, { searchParams: params });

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

/** The recipe of an ACTIVE reference FG item, for the step-3 copy (BR7). */
export const referenceRecipe = (itemId: string): Promise<ResponseProdevReferenceRecipeDTO> =>
    apiFetch<ResponseProdevReferenceRecipeDTO>(`${BASE}/reference-items/${encodeURIComponent(itemId)}/recipe`);

/** Items that the item recipe accepts as a component (renamed from `/rm-options`). */
export const componentOptions = (
    params: QueryProdevComponentOptionDTO,
): Promise<PaginatedResponse<ResponseProdevComponentOptionDTO, QueryProdevComponentOptionDTO>> =>
    apiFetch<PaginatedResponse<ResponseProdevComponentOptionDTO, QueryProdevComponentOptionDTO>>(
        `${BASE}/component-options`,
        { searchParams: params },
    );
