import { useQuery } from "@tanstack/react-query";
import { myTasksQueries } from "./my-tasks.queries";

/**
 * Menu badge counts of "Perlu Tindakan Saya" (BR17, AC22). `null` means no badge value: the query is
 * off, loading, failed, or the API left the field out (no read key for it, AB3).
 * `staleTime: 0` makes each page open and each window focus refetch the count (A3, N10).
 */
export function useMyTasksCount(enabled: boolean) {
    const query = useQuery({ ...myTasksQueries.count(), enabled, staleTime: 0, refetchOnWindowFocus: true });
    return {
        transfer: query.data?.transfer ?? null,
        opname: query.data?.opname ?? null,
        status: query.status,
    };
}
