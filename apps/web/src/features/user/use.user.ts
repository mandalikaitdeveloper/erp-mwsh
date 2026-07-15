import { useCallback, useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { errorAtom, notificationAtom } from "@/shared/store";
import { FetchError, type ResponseError } from "@/lib/utils/error";
import { useDebounce } from "@/shared/hooks";
import { userQueries } from "./user.queries";
import * as userService from "./user.service";
import type {
    ChangePositionDTO,
    ChangeStatusDTO,
    CreateUserDTO,
    QueryUserDTO,
    QueryUserOutputDTO,
    ResponseUserDTO,
    UpdateProfileDTO,
} from "./user.schema";

// `useSearch` resolves `from` against the route ID (group included);
// `useNavigate` resolves `from` against the fullPath (group stripped).
const ROUTE_ID = "/(application)/user/";
const ROUTE_PATH = "/user/";

// 6.1 READ
export function useUserList(params: QueryUserDTO = {}) {
    return useQuery(userQueries.list(params));
}

export function useUserDetail(id: string) {
    return useQuery(userQueries.detail(id));
}

// 6.2 WRITE — create + update profile
export function useFormUser(id?: string) {
    const setErr = useSetAtom(errorAtom);
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: ["user.list"] });

    const create = useMutation<ResponseUserDTO, ResponseError, CreateUserDTO>({
        mutationFn: (body) => userService.create(body),
        onSuccess: () => {
            setNotif({ title: "Tambah User", message: "User berhasil dibuat" });
            invalidate();
        },
        onError: (err) => FetchError(err, setErr),
    });

    const updateProfile = useMutation<unknown, ResponseError, UpdateProfileDTO>({
        mutationFn: (body) => {
            if (!id) throw new Error("id required");
            return userService.updateProfile(id, body);
        },
        onSuccess: () => {
            setNotif({ title: "Update Profil", message: "Profil berhasil diperbarui" });
            if (id) qc.invalidateQueries({ queryKey: ["user.detail", id] });
            invalidate();
        },
        onError: (err) => FetchError(err, setErr),
    });

    return { create, updateProfile };
}

// 6.3 ACTION — changePosition, changeStatus, resetPassword, hardDelete, suspend, unsuspend
export function useActionUser(id: string) {
    const setErr = useSetAtom(errorAtom);
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => {
        qc.invalidateQueries({ queryKey: ["user.list"] });
        qc.invalidateQueries({ queryKey: ["user.detail", id] });
    };

    const changePosition = useMutation<unknown, ResponseError, ChangePositionDTO>({
        mutationFn: (body) => userService.changePosition(id, body),
        onSuccess: () => {
            setNotif({ title: "Ganti Posisi", message: "Posisi berhasil diubah" });
            invalidate();
        },
        onError: (err) => FetchError(err, setErr),
    });

    const changeStatus = useMutation<unknown, ResponseError, ChangeStatusDTO>({
        mutationFn: (body) => userService.changeStatus(id, body),
        onSuccess: () => {
            setNotif({ title: "Ubah Status", message: "Status berhasil diubah" });
            invalidate();
        },
        onError: (err) => FetchError(err, setErr),
    });

    // Caller generates the temp password, shows it ONCE; intentionally no notif here.
    const resetPassword = useMutation<{ success: true }, ResponseError, string>({
        mutationFn: (password) => userService.resetPassword(id, password),
        onError: (err) => FetchError(err, setErr),
    });

    const hardDelete = useMutation<unknown, ResponseError, void>({
        mutationFn: () => userService.hardDelete(id),
        onSuccess: () => {
            setNotif({ title: "Hapus Permanen", message: "User dihapus secara permanen" });
            invalidate();
        },
        onError: (err) => FetchError(err, setErr),
    });

    const suspend = useMutation<unknown, ResponseError, void>({
        mutationFn: () => userService.suspend(id),
        onSuccess: () => {
            setNotif({ title: "Suspend User", message: "User berhasil di-suspend" });
            invalidate();
        },
        onError: (err) => FetchError(err, setErr),
    });

    const unsuspend = useMutation<unknown, ResponseError, void>({
        mutationFn: () => userService.unsuspend(id),
        onSuccess: () => {
            setNotif({ title: "Unsuspend User", message: "User berhasil diaktifkan kembali" });
            invalidate();
        },
        onError: (err) => FetchError(err, setErr),
    });

    return { changePosition, changeStatus, resetPassword, hardDelete, suspend, unsuspend };
}

// 6.4 TableState — URL state via TanStack Router
export function useUserTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });
    const patch = useCallback(
        (next: Partial<QueryUserOutputDTO>) =>
            navigate({
                from: ROUTE_PATH,
                search: (prev: QueryUserOutputDTO) => ({ ...prev, ...next }),
            }),
        [navigate],
    );

    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    useEffect(() => {
        patch({ search: debouncedSearch || undefined, page: 1 });
    }, [debouncedSearch, patch]);

    const queryParams = useMemo<QueryUserDTO>(
        () => ({
            take: search.take ?? 20,
            page: search.page ?? 1,
            search: search.search,
            position_id: search.position_id,
            status: search.status,
        }),
        [search],
    );

    return {
        search: searchInput,
        setSearch: setSearchInput,
        status: search.status,
        positionId: search.position_id,
        page: search.page ?? 1,
        take: search.take ?? 20,
        queryParams,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
        setStatus: (s?: QueryUserOutputDTO["status"]) => patch({ status: s, page: 1 }),
        setPosition: (pid?: string) => patch({ position_id: pid, page: 1 }),
    };
}

// 6.5 Query-wrapper — bundle list + derived totals for the page consumer
export function useUserQuery(params: QueryUserDTO) {
    const q = useUserList(params);
    return {
        items: q.data?.items ?? [],
        total: q.data?.total ?? 0,
        isLoading: q.isLoading,
        isFetching: q.isFetching,
        isError: q.isError,
    };
}
