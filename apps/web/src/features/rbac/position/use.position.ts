import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { positionQueries } from "./position.queries";
import * as positionService from "./position.service";
import type { RequestPositionPermissionDTO } from "@erp/shared/rbac/position/position.schema";
import type {
    RequestPositionDTO,
    QueryPositionDTO,
    ResponsePositionDTO,
} from "@erp/shared/rbac/position/position.schema";

function invalidate(qc: ReturnType<typeof useQueryClient>) {
    qc.invalidateQueries({ queryKey: ["rbac.position"], type: "all" });
    // The user module reads the position dropdown from this data.
    qc.invalidateQueries({ queryKey: ["user.position-options"], type: "all" });
}

// ── READ ──────────────────────────────────────────────────────────────────────
export function usePositions(params: QueryPositionDTO) {
    const q = useQuery(positionQueries.list(params));
    return {
        data: q.data?.items ?? [],
        total: q.data?.total ?? 0,
        isLoading: q.isLoading,
        isFetching: q.isFetching,
    };
}

// ── WRITE ─────────────────────────────────────────────────────────────────────
export function useFormPosition() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    const create = useMutation<ResponsePositionDTO, ApiClientError, RequestPositionDTO>({
        mutationFn: (body) => positionService.create(body),
        onSuccess: () => {
            setNotif({ title: "Tambah Posisi", message: "Posisi berhasil ditambahkan" });
            invalidate(qc);
        },
    });

    const update = useMutation<
        ResponsePositionDTO,
        ApiClientError,
        { id: string; body: Partial<Omit<RequestPositionDTO, "permissions">> }
    >({
        mutationFn: ({ id, body }) => positionService.update(id, body),
        onSuccess: () => {
            setNotif({ title: "Ubah Posisi", message: "Posisi berhasil diperbarui" });
            invalidate(qc);
        },
    });

    const updatePermissions = useMutation<
        ResponsePositionDTO,
        ApiClientError,
        { id: string; body: RequestPositionPermissionDTO }
    >({
        mutationFn: ({ id, body }) => positionService.updatePermissions(id, body),
        onSuccess: () => {
            setNotif({ title: "Ubah Hak Akses", message: "Permission posisi diperbarui" });
            invalidate(qc);
        },
        onError: (err) => setError({ message: err.message || "Gagal memperbarui hak akses" }),
    });

    return { create, update, updatePermissions };
}

// ── ACTION ────────────────────────────────────────────────────────────────────
export function useActionPosition() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    const softDelete = useMutation<{ message: string }, ApiClientError, string>({
        mutationFn: (id) => positionService.softDelete(id),
        onSuccess: () => {
            setNotif({ title: "Hapus Posisi", message: "Posisi dihapus" });
            invalidate(qc);
        },
        onError: (err) => setError({ message: err.message || "Gagal menghapus posisi" }),
    });

    const hardDelete = useMutation<{ message: string }, ApiClientError, string>({
        mutationFn: (id) => positionService.hardDelete(id),
        onSuccess: () => {
            setNotif({ title: "Hapus Posisi", message: "Posisi dihapus permanen" });
            invalidate(qc);
        },
        onError: (err) => setError({ message: err.message || "Gagal menghapus posisi" }),
    });

    return { softDelete, hardDelete };
}
