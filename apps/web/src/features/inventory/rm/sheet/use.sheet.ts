import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { atom, useAtomValue, useSetAtom } from "jotai";
import { errorAtom, notificationAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";
import * as sheetService from "./sheet.service";
import type {
    ResponseEnqueueRMSheetSyncDTO,
    ResponseResyncFailedRMSheetDTO,
    ResponseResyncAllRMSheetDTO,
    ResponseResyncAllStatusRMSheetDTO,
} from "@erp/shared/inventory/rm/sheet/sheet.schema";

// Isolated from the supplier/fragrance sheet atoms so a 503 latch on one
// partition never disables another.
export const rmSheetSyncDisabledAtom = atom(false);

export function useRMSheetSync() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const setDisabled = useSetAtom(rmSheetSyncDisabledAtom);
    const disabled = useAtomValue(rmSheetSyncDisabledAtom);

    const handleError = (err: ApiClientError) => {
        if (err.status === 503) {
            setDisabled(true);
            setError({ message: "Sheet sync nonaktif di server" });
            return;
        }
        setError({ message: err.message ?? "Gagal menjalankan sync" });
    };

    const resyncOne = useMutation<ResponseEnqueueRMSheetSyncDTO, ApiClientError, string>({
        mutationKey: ["inventory.rm.sheet", "resyncOne"],
        mutationFn: (slug) => sheetService.resyncOne(slug),
        onSuccess: () =>
            setNotif({ title: "Sync Raw Material", message: "Sync ke sheet dijadwalkan" }),
        onError: handleError,
    });

    const resyncFailed = useMutation<ResponseResyncFailedRMSheetDTO, ApiClientError, void>({
        mutationKey: ["inventory.rm.sheet", "resyncFailed"],
        mutationFn: () => sheetService.resyncFailed(),
        onSuccess: (data) =>
            setNotif({
                title: "Resync Kegagalan",
                message:
                    data.total === 0
                        ? "Tidak ada kegagalan sync"
                        : `${data.enqueued} dari ${data.total} job dienqueue ulang`,
            }),
        onError: handleError,
    });

    return { resyncOne, resyncFailed, disabled };
}

const TERMINAL_STATES = ["completed", "failed"];
const POLL_INTERVAL_MS = 2000;

const isTerminal = (state?: string): boolean => !!state && TERMINAL_STATES.includes(state);

// Full-sheet resync with a polled progress bar (mirrors useSupplierResyncAll).
// `open` (the drawer's visibility) triggers a one-shot status fetch so an
// in-flight job is detected proactively; `polling` keeps the query enabled after
// a manual start. Any query error stops polling — no stuck-spinner failure mode.
export function useRMResyncAll(open = false) {
    const setError = useSetAtom(errorAtom);
    const setDisabled = useSetAtom(rmSheetSyncDisabledAtom);
    const [polling, setPolling] = useState(false);

    const status = useQuery<ResponseResyncAllStatusRMSheetDTO, ApiClientError>({
        queryKey: ["inventory.rm.sheet", "resyncAllStatus"],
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

    const state = status.data?.state;
    useEffect(() => {
        if (isTerminal(state)) setPolling(false);
    }, [state]);

    const statusError = status.error;
    useEffect(() => {
        if (!statusError) return;
        setPolling(false);
        if (statusError.status !== 404) {
            setError({ message: statusError.message ?? "Gagal memuat status sync" });
        }
    }, [statusError, setError]);

    const start = useMutation<ResponseResyncAllRMSheetDTO, ApiClientError, void>({
        mutationKey: ["inventory.rm.sheet", "resyncAll"],
        mutationFn: () => sheetService.resyncAll(),
        onSuccess: () => setPolling(true),
        onError: (err) => {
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

    const progress = statusError ? undefined : status.data;
    const isRunning = !!progress && !isTerminal(progress.state);

    return { start, progress, polling, isRunning };
}
