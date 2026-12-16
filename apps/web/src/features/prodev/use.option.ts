import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { optionQueries } from "./option.queries";

// Pickers of the Projection modal. Each one loads a first page and narrows by the search text.
const PICKER_TAKE = 50;
const MEMBERS_TAKE = 100;

const searchParam = (search: string) => search.trim() || undefined;

export function useProdevReferenceGroups(search: string) {
    return useQuery({
        ...optionQueries.referenceGroups({ page: 1, take: 20, search: searchParam(search) }),
        staleTime: 30_000,
    });
}

const MEMBERS_PARAMS = { page: 1, take: MEMBERS_TAKE };

/** Step-1 preview: the members of the chosen reference group with their sales. */
export function useProdevReferenceMembers(groupId: string | undefined) {
    return useQuery({
        queryKey: optionQueries.referenceMembers(groupId ?? "", MEMBERS_PARAMS).queryKey,
        queryFn: groupId ? optionQueries.referenceMembers(groupId, MEMBERS_PARAMS).queryFn : skipToken,
        staleTime: 30_000,
    });
}

/** Loads the reference members on demand for the default gender of step 1 (BR3). It shares the preview cache. */
export function useProdevReferenceMembersLoader() {
    const queryClient = useQueryClient();
    return useCallback(
        async (groupId: string) =>
            (await queryClient.query({ ...optionQueries.referenceMembers(groupId, MEMBERS_PARAMS), staleTime: 30_000 })).items,
        [queryClient],
    );
}

interface FgOptionRowsInput {
    referenceGroupId: string;
    abbreviation: string;
    adoptGroupId?: string;
}

/**
 * Loads the step-2 rows on demand: one per reference member, as a new FG item with a suggested SKU or an FG item
 * of the adopted group (BR2, BR4, BR5). Never cached.
 */
export function useProdevFgOptionRowsLoader() {
    const queryClient = useQueryClient();
    return useCallback(
        async ({ referenceGroupId, abbreviation, adoptGroupId }: FgOptionRowsInput) => {
            const params = {
                page: 1,
                take: MEMBERS_TAKE,
                reference_group_id: referenceGroupId,
                abbreviation: abbreviation.trim(),
                ...(adoptGroupId ? { adopt_group_id: adoptGroupId } : {}),
            };
            const data = await queryClient.query({ ...optionQueries.fgOptions(params), staleTime: 0 });
            return data.items;
        },
        [queryClient],
    );
}

/** Step 1, adoption mode: the `NEW_LAUNCHING` groups that a Projection can adopt (BR25). */
export function useProdevAdoptableGroups(search: string, enabled: boolean) {
    const options = optionQueries.adoptableGroups({ page: 1, take: 20, search: searchParam(search) });
    return useQuery({
        queryKey: options.queryKey,
        queryFn: enabled ? options.queryFn : skipToken,
        staleTime: 30_000,
    });
}

/** Step 3 material combobox: the items that the item recipe accepts as a component (BR7). */
export function useProdevComponentOptions(search: string) {
    return useQuery({
        ...optionQueries.componentOptions({ page: 1, take: PICKER_TAKE, search: searchParam(search) }),
        staleTime: 30_000,
    });
}

/** Loads the recipe of a reference FG item on demand (step 3 copy). A repeat call for one item reads the cache. */
export function useProdevReferenceRecipeLoader() {
    const queryClient = useQueryClient();
    return useCallback(
        (itemId: string) => queryClient.query({ ...optionQueries.referenceRecipe(itemId), staleTime: 30_000 }),
        [queryClient],
    );
}
