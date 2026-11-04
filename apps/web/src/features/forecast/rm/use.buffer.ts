import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { errorAtom, notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import * as bufferService from "./buffer.service";
import { BUFFER_KEY, bufferQueries } from "./buffer.queries";
import type {
    QueryRmForecastBufferDTO,
    RequestRmForecastBufferDTO,
    RequestUpdateRmForecastBufferDTO,
    ResponseRmForecastBufferDTO,
} from "@erp/shared/forecast/rm/buffer.schema";

const NOTIF_TITLE = "Buffer RM";

/* ─── READ HOOKS ───────────────────────────────────────────────────────────── */

export function useForecastBuffers(params: QueryRmForecastBufferDTO = {}) {
    return useQuery(bufferQueries.list(params));
}

/** Every buffer (take 100) for the chip picker dialog. */
export function useForecastBufferChoices(enabled = true) {
    return useQuery({ ...bufferQueries.choices(), enabled });
}

export function useForecastBufferActive() {
    return useQuery(bufferQueries.active());
}

/* ─── MUTATION HELPERS ─────────────────────────────────────────────────────── */

function useInvalidateBuffers() {
    const qc = useQueryClient();
    return () => {
        void qc.invalidateQueries({ queryKey: [BUFFER_KEY, "list"], type: "all" });
        void qc.invalidateQueries({ queryKey: [BUFFER_KEY, "active"], type: "all" });
    };
}

/* ─── WRITE HOOKS ──────────────────────────────────────────────────────────── */

export function useFormForecastBuffer() {
    const setNotif = useSetAtom(notificationAtom);
    const invalidate = useInvalidateBuffers();

    const create = useMutation<ResponseRmForecastBufferDTO, ApiClientError, RequestRmForecastBufferDTO>({
        mutationKey: [BUFFER_KEY, "create"],
        mutationFn: (body) => bufferService.create(body),
        onSuccess: () => {
            setNotif({ title: NOTIF_TITLE, message: "Buffer berhasil ditambahkan" });
            invalidate();
        },
    });

    const update = useMutation<
        ResponseRmForecastBufferDTO,
        ApiClientError,
        { id: number; body: RequestUpdateRmForecastBufferDTO }
    >({
        mutationKey: [BUFFER_KEY, "update"],
        mutationFn: ({ id, body }) => bufferService.update(id, body),
        onSuccess: () => {
            setNotif({ title: NOTIF_TITLE, message: "Buffer berhasil diperbarui" });
            invalidate();
        },
    });

    return { create, update };
}

/* ─── ACTION HOOKS ─────────────────────────────────────────────────────────── */

export function useActionForecastBuffer() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateBuffers();

    // Activate and deactivate report errors to the caller (switch reverts, chip toasts and refetches).
    const activate = useMutation<ResponseRmForecastBufferDTO, ApiClientError, number>({
        mutationKey: [BUFFER_KEY, "activate"],
        mutationFn: (id) => bufferService.update(id, { is_active: true }),
        onSuccess: invalidate,
    });

    const deactivate = useMutation<ResponseRmForecastBufferDTO, ApiClientError, number>({
        mutationKey: [BUFFER_KEY, "deactivate"],
        mutationFn: (id) => bufferService.update(id, { is_active: false }),
        onSuccess: invalidate,
    });

    const remove = useMutation<void, ApiClientError, number>({
        mutationKey: [BUFFER_KEY, "delete"],
        mutationFn: (id) => bufferService.remove(id),
        onSuccess: () => {
            setNotif({ title: NOTIF_TITLE, message: "Buffer berhasil dihapus" });
            invalidate();
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal menghapus buffer" });
        },
    });

    return { activate, deactivate, remove };
}
