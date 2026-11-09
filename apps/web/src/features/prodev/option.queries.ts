import { queryOptions } from "@tanstack/react-query";
import * as optionService from "./option.service";
import type {
    QueryProdevAdoptableGroupDTO,
    QueryProdevFgOptionDTO,
    QueryProdevReferenceGroupDTO,
    QueryProdevReferenceMemberDTO,
    QueryProdevRmOptionDTO,
} from "@erp/shared/prodev/options.schema";

export const PRODEV_OPTION_KEY = "prodev.option";

export const optionQueries = {
    fgOptions: (params: QueryProdevFgOptionDTO) =>
        queryOptions({
            queryKey: [PRODEV_OPTION_KEY, "fg-options", params] as const,
            queryFn: () => optionService.fgOptions(params),
        }),
    adoptableGroups: (params: QueryProdevAdoptableGroupDTO) =>
        queryOptions({
            queryKey: [PRODEV_OPTION_KEY, "adoptable-groups", params] as const,
            queryFn: () => optionService.adoptableGroups(params),
        }),
    referenceGroups: (params: QueryProdevReferenceGroupDTO) =>
        queryOptions({
            queryKey: [PRODEV_OPTION_KEY, "reference-groups", params] as const,
            queryFn: () => optionService.referenceGroups(params),
        }),
    referenceMembers: (groupId: string, params: QueryProdevReferenceMemberDTO) =>
        queryOptions({
            queryKey: [PRODEV_OPTION_KEY, "reference-members", groupId, params] as const,
            queryFn: () => optionService.referenceMembers(groupId, params),
        }),
    referenceBom: (fgSlug: string) =>
        queryOptions({
            queryKey: [PRODEV_OPTION_KEY, "reference-bom", fgSlug] as const,
            queryFn: () => optionService.referenceBom(fgSlug),
        }),
    rmOptions: (params: QueryProdevRmOptionDTO) =>
        queryOptions({
            queryKey: [PRODEV_OPTION_KEY, "rm-options", params] as const,
            queryFn: () => optionService.rmOptions(params),
        }),
};
