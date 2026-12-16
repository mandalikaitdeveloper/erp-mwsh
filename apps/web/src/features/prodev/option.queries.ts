import { queryOptions } from "@tanstack/react-query";
import * as optionService from "./option.service";
import type {
    QueryProdevAdoptableGroupDTO,
    QueryProdevComponentOptionDTO,
    QueryProdevFgOptionDTO,
    QueryProdevReferenceGroupDTO,
    QueryProdevReferenceMemberDTO,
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
    referenceRecipe: (itemId: string) =>
        queryOptions({
            queryKey: [PRODEV_OPTION_KEY, "reference-recipe", itemId] as const,
            queryFn: () => optionService.referenceRecipe(itemId),
        }),
    componentOptions: (params: QueryProdevComponentOptionDTO) =>
        queryOptions({
            queryKey: [PRODEV_OPTION_KEY, "component-options", params] as const,
            queryFn: () => optionService.componentOptions(params),
        }),
};
