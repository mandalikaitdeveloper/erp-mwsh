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

/** Step-1 preview: the members of the chosen reference group with their sales. */
export function useProdevReferenceMembers(groupId: string | undefined) {
    const params = { page: 1, take: MEMBERS_TAKE };
    return useQuery({
        queryKey: optionQueries.referenceMembers(groupId ?? "", params).queryKey,
        queryFn: groupId ? optionQueries.referenceMembers(groupId, params).queryFn : skipToken,
        staleTime: 30_000,
    });
}

interface FgOptionRowsInput {
    referenceGroupId: string;
    abbreviation: string;
    adoptGroupId?: string;
}

/**
 * Loads the step-2 rows on demand: one per reference member, as a new FG with a suggested code or an FG of
 * the adopted group (BR1, BR24, BR25). Never cached.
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

export function useProdevRmOptions(search: string) {
    return useQuery({
        ...optionQueries.rmOptions({ page: 1, take: PICKER_TAKE, search: searchParam(search) }),
        staleTime: 30_000,
    });
}

/** Loads the BOM of a reference FG on demand (step 3 copy). A repeat call for one FG reads the cache. */
export function useProdevReferenceBomLoader() {
    const queryClient = useQueryClient();
    return useCallback(
        (fgSlug: string) => queryClient.query({ ...optionQueries.referenceBom(fgSlug), staleTime: 30_000 }),
        [queryClient],
    );
}
