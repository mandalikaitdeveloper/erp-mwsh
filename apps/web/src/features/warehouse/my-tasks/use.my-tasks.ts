import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { myTasksQueries } from "./my-tasks.queries";

/**
 * Menu badge counts of "Perlu Tindakan Saya" (BR17, AC22). `null` means no badge value: the query is
 * off, loading, failed (also a failed refetch after a success, F2), or the API left the field out (no read key for it, AB3).
 * The pathname is part of the query key, so each page change fetches the count again (A3, N10). `keepPreviousData`
 * keeps the last count while the next page's count loads. `staleTime: 0` and the window focus refetch it too.
 */
export function useMyTasksCount(enabled: boolean) {
    const pathname = useRouterState({ select: (state) => state.location.pathname });
    const query = useQuery({
        ...myTasksQueries.count(pathname),
        enabled,
        staleTime: 0,
        refetchOnWindowFocus: true,
        placeholderData: keepPreviousData,
    });
    const failed = query.isError;
    return {
        transfer: failed ? null : (query.data?.transfer ?? null),
        opname: failed ? null : (query.data?.opname ?? null),
        status: query.status,
    };
}
