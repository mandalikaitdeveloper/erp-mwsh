import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { divisionQueries } from "./division.queries";
import * as divisionService from "./division.service";
import type { ResponseDivisionDTO } from "@erp/shared/rbac/division/division.schema";
import type { RequestDivisionDTO, QueryDivisionDTO } from "@erp/shared/rbac/division/division.schema";

function invalidate(qc: ReturnType<typeof useQueryClient>) {
    qc.invalidateQueries({ queryKey: ["rbac.division"], type: "all" });
    // Position forms read the division dropdown — refresh those too.
    qc.invalidateQueries({ queryKey: ["rbac.position"], type: "all" });
    qc.invalidateQueries({ queryKey: ["user.position-options"], type: "all" });
}

// ── READ ──────────────────────────────────────────────────────────────────────
export function useDivisions(params: QueryDivisionDTO) {
    const q = useQuery(divisionQueries.list(params));
    return {
        data: q.data?.items ?? [],
        total: q.data?.total ?? 0,
        isLoading: q.isLoading,
        isFetching: q.isFetching,
    };
}

// ── WRITE ─────────────────────────────────────────────────────────────────────
export function useFormDivision() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();

    const create = useMutation<ResponseDivisionDTO, ApiClientError, RequestDivisionDTO>({
        mutationFn: (body) => divisionService.create(body),
        onSuccess: () => {
            setNotif({ title: "Tambah Divisi", message: "Divisi berhasil ditambahkan" });
            invalidate(qc);
        },
    });

    const update = useMutation<
        ResponseDivisionDTO,
        ApiClientError,
        { id: string; body: Partial<RequestDivisionDTO> }
    >({
        mutationFn: ({ id, body }) => divisionService.update(id, body),
        onSuccess: () => {
            setNotif({ title: "Ubah Divisi", message: "Divisi berhasil diperbarui" });
            invalidate(qc);
        },
    });

    return { create, update };
}

// ── ACTION ────────────────────────────────────────────────────────────────────
export function useActionDivision() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    const hide = useMutation<{ message: string }, ApiClientError, string>({
        mutationFn: (id) => divisionService.changeVisibility(id, "hide"),
        onSuccess: () => {
            setNotif({ title: "Sembunyikan Divisi", message: "Divisi disembunyikan" });
            invalidate(qc);
        },
        onError: (err) => setError({ message: err.message || "Gagal menyembunyikan divisi" }),
    });

    const hardDelete = useMutation<{ message: string }, ApiClientError, string>({
        mutationFn: (id) => divisionService.hardDelete(id),
        onSuccess: () => {
            setNotif({ title: "Hapus Divisi", message: "Divisi dihapus permanen" });
            invalidate(qc);
        },
        onError: (err) => setError({ message: err.message || "Gagal menghapus divisi" }),
    });

    return { hide, hardDelete };
}
