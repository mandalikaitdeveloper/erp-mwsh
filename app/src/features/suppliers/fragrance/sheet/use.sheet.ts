import { useEffect, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { atom, useAtomValue, useSetAtom } from "jotai";
import { errorAtom, notificationAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";
import * as sheetService from "./sheet.service";
import type {
    ResponseEnqueueFragranceSheetSyncDTO,
    ResponseResyncFailedFragranceSheetDTO,
    ResponseResyncAllFragranceSheetDTO,
    ResponseResyncAllStatusFragranceSheetDTO,
} from "./sheet.schema";

// Isolated from the supplier-master disabled atom — the two partitions can be
// toggled independently on the server (FRAGRANCE_SHEET_SYNC_ENABLED).
export const fragranceSheetSyncDisabledAtom = atom(false);

export function useFragranceSheetSync() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const setDisabled = useSetAtom(fragranceSheetSyncDisabledAtom);
    const disabled = useAtomValue(fragranceSheetSyncDisabledAtom);

    const handleError = (err: ApiClientError) => {
        if (err.status === 503) {
            setDisabled(true);
            setError({ message: "Sheet sync nonaktif di server" });
            return;
        }
        setError({ message: err.message ?? "Gagal menjalankan sync" });
    };

    const resyncOne = useMutation<ResponseEnqueueFragranceSheetSyncDTO, ApiClientError, string>({
        mutationKey: ["fragrance-suppliers.sheet", "resyncOne"],
        mutationFn: (slug) => sheetService.resyncOne(slug),
        onSuccess: () =>
            setNotif({ title: "Sync Fragrance", message: "Sync ke sheet dijadwalkan" }),
        onError: handleError,
    });

    const resyncFailed = useMutation<
        ResponseResyncFailedFragranceSheetDTO,
        ApiClientError,
        void
    >({
        mutationKey: ["fragrance-suppliers.sheet", "resyncFailed"],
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

// Full-sheet resync with a polled progress bar (mirrors useFGResyncAll /
// useSupplierResyncAll). Isolated `fragranceSheetSyncDisabledAtom` + query key.
export function useFragranceResyncAll(open = false) {
    const setError = useSetAtom(errorAtom);
    const setDisabled = useSetAtom(fragranceSheetSyncDisabledAtom);
    const [polling, setPolling] = useState(false);

    const status = useQuery<ResponseResyncAllStatusFragranceSheetDTO, ApiClientError>({
        queryKey: ["fragrance-suppliers.sheet", "resyncAllStatus"],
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

    const start = useMutation<ResponseResyncAllFragranceSheetDTO, ApiClientError, void>({
        mutationKey: ["fragrance-suppliers.sheet", "resyncAll"],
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
