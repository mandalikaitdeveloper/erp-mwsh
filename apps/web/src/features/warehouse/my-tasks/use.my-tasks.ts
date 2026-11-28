import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRouterState } from "@tanstack/react-router";
import { myTasksQueries } from "./my-tasks.queries";

/**
 * Menu badge counts of "Perlu Tindakan Saya" (BR17, AC22). `null` means no badge value: the query is
 * off, loading, failed (also a failed refetch after a success, F2), or the API left the field out (no read key for it, AB3).
 * `staleTime: 0` and the pathname refetch refresh the count on each page change (A3, N10); the window focus refetches it too.
 */
export function useMyTasksCount(enabled: boolean) {
    const pathname = useRouterState({ select: (state) => state.location.pathname });
    const query = useQuery({ ...myTasksQueries.count(), enabled, staleTime: 0, refetchOnWindowFocus: true });
    const { refetch } = query;
    // The shell stays mounted across pages, so the count refetches on a pathname change instead of a remount (A3).
    const lastPathname = useRef(pathname);
    useEffect(() => {
        if (lastPathname.current === pathname) return;
        lastPathname.current = pathname;
        if (enabled) void refetch();
    }, [enabled, pathname, refetch]);
    const failed = query.isError;
    return {
        transfer: failed ? null : (query.data?.transfer ?? null),
        opname: failed ? null : (query.data?.opname ?? null),
        status: query.status,
    };
}
