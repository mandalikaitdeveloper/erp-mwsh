import { useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient, skipToken } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import * as unitService from "./unit.service";
import {
    QueryUnitSchema,
    type QueryUnitDTO,
    type RequestUnitDTO,
    type ResponseUnitDTO,
} from "@erp/shared/master/unit/unit.schema";

const ROUTE_ID = "/(application)/master/unit/";
const ROUTE_PATH = "/master/unit/";

export function useInventoryUnit(params?: QueryUnitDTO, id?: number) {
    const validId = typeof id === "number" && Number.isFinite(id) && id > 0;
    const isListActive = !!(params && !validId);
    const isDetailActive = !!(validId && !params);
    const list = useQuery({
        queryKey: ["inventory.unit", params],
        queryFn: params && !validId ? () => unitService.list(params) : skipToken,
    });
    const detail = useQuery({
        queryKey: ["inventory.unit", validId ? id : "noop"],
        queryFn: validId && !params ? () => unitService.detail(id) : skipToken,
    });
    return {
        units: list.data,
        unit: detail.data,
        isLoading: list.isLoading || detail.isLoading,
        isError: list.isError || detail.isError,
        isFetching: list.isFetching || detail.isFetching,
        refetch: async () => {
            if (isListActive) await list.refetch();
            if (isDetailActive) await detail.refetch();
        },
    };
}

export function useFormInventoryUnit() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () =>
        qc.invalidateQueries({ queryKey: ["inventory.unit"], type: "all" });

    const create = useMutation<ResponseUnitDTO, ApiClientError, RequestUnitDTO>({
        mutationKey: ["inventory.unit", "create"],
        mutationFn: (body) => unitService.create(body),
        onSuccess: () => {
            setNotif({ title: "Tambah Unit", message: "Unit berhasil ditambahkan" });
            invalidate();
        },
    });

    const update = useMutation<
        ResponseUnitDTO,
        ApiClientError,
        { id: number; body: Partial<RequestUnitDTO> }
    >({
        mutationKey: ["inventory.unit", "update"],
        mutationFn: ({ id, body }) => unitService.update(id, body),
        onSuccess: () => {
            setNotif({ title: "Ubah Unit", message: "Unit berhasil diperbarui" });
            invalidate();
        },
    });

    return { create, update };
}

export function useActionInventoryUnit() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();
    const invalidate = () =>
        qc.invalidateQueries({ queryKey: ["inventory.unit"], type: "all" });

    const deleteUnit = useMutation<{ deleted: number }, ApiClientError, number>({
        mutationFn: (id) => unitService.deleteUnit(id),
        onSuccess: () => {
            setNotif({ title: "Hapus Unit", message: "Unit dihapus" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal menghapus unit" }),
    });

    const bulkDelete = useMutation<{ deleted: number }, ApiClientError, number[]>({
        mutationFn: (ids) => unitService.bulkDelete(ids),
        onSuccess: (data) => {
            setNotif({ title: "Hapus Unit", message: `${data.deleted} unit dihapus` });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal menghapus unit" }),
    });

    return { deleteUnit, bulkDelete };
}

export function useInventoryUnitTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = QueryUnitSchema.parse(useSearch({ from: ROUTE_ID }));
    const patch = useCallback(
        (next: Partial<QueryUnitDTO>) =>
            navigate({
                from: ROUTE_PATH,
                search: (prev: QueryUnitDTO) => ({ ...prev, ...next }),
            }),
        [navigate],
    );

    const commitSearch = useCallback(
        (value: string) => {
            void patch({ search: value || undefined, page: 1 });
        },
        [patch],
    );
    const { value: searchInput, setValue: setSearchInput } = useDebouncedUrlInput(search.search ?? "", commitSearch);

    const sortBy = search.sortBy ?? "name";
    const sortOrder = search.sortOrder ?? "asc";
    const onSort = useCallback(
        (key: string) => {
            patch({
                sortBy: key as QueryUnitDTO["sortBy"],
                sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc",
                page: 1,
            });
        },
        [sortBy, sortOrder, patch],
    );

    const queryParams = useMemo<QueryUnitDTO>(
        () => ({
            take: search.take ?? 25,
            page: search.page ?? 1,
            search: search.search ?? undefined,
            sortBy,
            sortOrder,
        }),
        [search, sortBy, sortOrder],
    );

    return {
        search: searchInput,
        setSearch: setSearchInput,
        sortBy,
        sortOrder,
        onSort,
        queryParams,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
        patch,
    };
}

export function useInventoryUnitQuery(params: QueryUnitDTO) {
    const q = useInventoryUnit(params);
    return { data: q.units?.items ?? [], meta: q.units, ...q };
}
