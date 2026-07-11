import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { errorAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";
import { FetchError, type ResponseError } from "@/lib/utils/error";
import { activityLogKeys, activityLogQueries } from "./activity-log.queries";
import * as activityLogService from "./activity-log.service";
import type { CleanEnqueueResult, CleanStatusResult } from "./activity-log.service";
import type { QueryActivityLogDTO, RequestActivityLogDTO } from "./activity-log.schema";

const POLL_INTERVAL_MS = 2000;
const isTerminal = (status?: string): boolean =>
    status === "completed" || status === "failed";

// ── READ ── (route loader: ensureQueryData(activityLogQueries.list(params)))
export function useActivityLogs(params: QueryActivityLogDTO = {}) {
    return useQuery(activityLogQueries.list(params));
}

// ── ACTION ── enqueue clean → keep jobId for polling. 409 = a clean is already
// running (BE lock); surface a clear message instead of the generic error.
export function useCleanActivityLogs() {
    const setErr = useSetAtom(errorAtom);
    const [jobId, setJobId] = useState<string | null>(null);

    const mutation = useMutation<CleanEnqueueResult, ResponseError, RequestActivityLogDTO>({
        mutationFn: (body) => activityLogService.clean(body),
        onSuccess: (res) => setJobId(res.jobId),
        onError: (err) => {
            if (err instanceof ApiClientError && err.status === 409) {
                setErr({ message: "Pembersihan log sedang berjalan di latar belakang." });
                return;
            }
            FetchError(err, setErr);
        },
    });

    return { ...mutation, jobId, resetJob: () => setJobId(null) };
}

// ── ACTION (poll status) ── refetch every 2s until terminal. `refetchInterval`
// only controls polling cadence (no side effects); the list invalidation runs
// once per job via the effect below.
export function useCleanStatus(jobId: string | null) {
    const qc = useQueryClient();
    const invalidatedFor = useRef<string | null>(null);

    const query = useQuery<CleanStatusResult>({
        queryKey: activityLogKeys.status(jobId ?? "__idle__"),
        queryFn: () => activityLogService.getCleanStatus(jobId as string),
        enabled: !!jobId,
        refetchInterval: (q) => (isTerminal(q.state.data?.status) ? false : POLL_INTERVAL_MS),
    });

    const status = query.data?.status;
    useEffect(() => {
        if (!jobId || !isTerminal(status) || invalidatedFor.current === jobId) return;
        invalidatedFor.current = jobId;
        qc.invalidateQueries({ queryKey: activityLogKeys.all });
    }, [jobId, status, qc]);

    return query;
}
