import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { atom, useAtomValue, useSetAtom } from "jotai";
import { errorAtom, notificationAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";
import * as sheetService from "./sheet.service";
import type {
    ResponseResyncOneDTO,
    ResponseResyncFailedDTO,
    ResponseResyncAllDTO,
    ResponseResyncAllStatusDTO,
} from "./sheet.schema";

export const sheetSyncDisabledAtom = atom(false);

export function useFGSheetSync() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const setDisabled = useSetAtom(sheetSyncDisabledAtom);
    const disabled = useAtomValue(sheetSyncDisabledAtom);

    const handleError = (err: ApiClientError) => {
        if (err.status === 503) {
            setDisabled(true);
            setError({ message: "Sheet sync nonaktif di server" });
            return;
        }
        setError({ message: err.message ?? "Gagal menjalankan sync" });
    };

    const resyncOne = useMutation<ResponseResyncOneDTO, ApiClientError, string>({
        mutationKey: ["inventory.fg.sheet", "resyncOne"],
        mutationFn: (slug) => sheetService.resyncOne(slug),
        onSuccess: () =>
            setNotif({ title: "Resync FG", message: "Job sync dienqueue ulang" }),
        onError: handleError,
    });

    const resyncFailed = useMutation<ResponseResyncFailedDTO, ApiClientError, void>({
        mutationKey: ["inventory.fg.sheet", "resyncFailed"],
        mutationFn: () => sheetService.resyncFailed(),
        onSuccess: (data) =>
            setNotif({
                title: "Resync Issues",
                message:
                    data.total === 0
                        ? "Tidak ada kegagalan sync"
                        : `${data.enqueued} dari ${data.total} job dienqueue ulang`,
            }),
        onError: handleError,
    });

    return { resyncOne, resyncFailed, disabled };
}

const TERMINAL_STATES = ["completed", "failed"] as const;
const POLL_INTERVAL_MS = 2000;

const isTerminal = (state?: string): boolean =>
    !!state && TERMINAL_STATES.includes(state as (typeof TERMINAL_STATES)[number]);

// Full-sheet resync with a polled progress bar. `open` (the drawer's visibility)
// enables a one-shot status fetch on open so an already-running job — e.g. the
// resync-all auto-triggered after an FG import — is detected proactively;
// `polling` keeps the query enabled after a manual start even if the drawer is
// closed. The refetch loop is data-driven (poll while the job is non-terminal),
// so any query error stops it and there is no stuck-spinner failure mode.
export function useFGResyncAll(open = false) {
    const setError = useSetAtom(errorAtom);
    const setDisabled = useSetAtom(sheetSyncDisabledAtom);
    const [polling, setPolling] = useState(false);

    const status = useQuery<ResponseResyncAllStatusDTO, ApiClientError>({
        queryKey: ["inventory.fg.sheet", "resyncAllStatus"],
        queryFn: () => sheetService.getResyncAllStatus(),
        enabled: open || polling,
        retry: false,
        staleTime: 0,
        gcTime: 0,
        refetchInterval: (query) => {
            if (query.state.status === "error") return false;
            return isTerminal(query.state.data?.state) ? false : POLL_INTERVAL_MS;
        },
    });

    // Stop forced polling once the job reaches a terminal state.
    const state = status.data?.state;
    useEffect(() => {
        if (isTerminal(state)) setPolling(false);
    }, [state]);

    // Any query error stops polling. 404 = job expired (>1h) / never ran → just
    // hide the bar; other errors (5xx, network) additionally surface a toast so
    // the control never gets stuck spinning silently.
    const statusError = status.error;
    useEffect(() => {
        if (!statusError) return;
        setPolling(false);
        if (statusError.status !== 404) {
            setError({ message: statusError.message ?? "Gagal memuat status sync" });
        }
    }, [statusError, setError]);

    const start = useMutation<ResponseResyncAllDTO, ApiClientError, void>({
        mutationKey: ["inventory.fg.sheet", "resyncAll"],
        mutationFn: () => sheetService.resyncAll(),
        onSuccess: () => setPolling(true),
        onError: (err) => {
            // 409 = a resync-all is already running (e.g. auto-triggered after
            // import) — not an error, just start polling its progress.
            if (err.status === 409) {
                setPolling(true);
                return;
            }
            if (err.status === 503) {
                setDisabled(true);
                setError({ message: "Sheet sync nonaktif di server" });
                return;
            }
            setError({ message: err.message ?? "Gagal memulai resync" });
        },
    });

    // Drop stale status on any query error; a "failed" job STATE (a 200 body) is
    // distinct from an HTTP error and stays visible via `progress`.
    const progress = statusError ? undefined : status.data;
    const isRunning = !!progress && !isTerminal(progress.state);

    return { start, progress, polling, isRunning };
}
