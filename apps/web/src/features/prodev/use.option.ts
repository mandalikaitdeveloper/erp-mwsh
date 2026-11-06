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
    groupName: string;
    referenceGroupId: string;
}

/** Loads the step-2 rows on demand: one per reference member with its matching FG (BR1). Never cached. */
export function useProdevFgOptionRowsLoader() {
    const queryClient = useQueryClient();
    return useCallback(
        async ({ groupName, referenceGroupId }: FgOptionRowsInput) => {
            const params = { page: 1, take: MEMBERS_TAKE, group_name: groupName.trim(), reference_group_id: referenceGroupId };
            const data = await queryClient.fetchQuery({ ...optionQueries.fgOptions(params), staleTime: 0 });
            return data.rows ?? [];
        },
        [queryClient],
    );
}

/** `NEW_LAUNCHING` FG without a Projection, for the FG select of a row. */
export function useProdevFgOptions(search: string) {
    return useQuery({
        ...optionQueries.fgOptions({ page: 1, take: PICKER_TAKE, search: searchParam(search) }),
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
        (fgSlug: string) => queryClient.fetchQuery({ ...optionQueries.referenceBom(fgSlug), staleTime: 30_000 }),
        [queryClient],
    );
}
