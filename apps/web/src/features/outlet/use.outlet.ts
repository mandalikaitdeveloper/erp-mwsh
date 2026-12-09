import { useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient, skipToken } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { warehouseQueries } from "@/features/warehouse/warehouse.queries";
import { outletQueries } from "./outlet.queries";
import * as outletService from "./outlet.service";
import type {
    RequestOutletCreateDTO,
    RequestOutletDTO,
    ResponseOutletDTO,
    QueryOutletDTO,
} from "@erp/shared/outlet/outlet.schema";
import { OUTLET_KEY } from "./outlet.queries";
import { WAREHOUSE_KEY } from "@/features/warehouse/warehouse.queries";

// `useSearch` resolves `from` against the route ID (group included);
// `useNavigate` resolves `from` against the fullPath (group stripped).
const ROUTE_ID = "/(application)/outlet/";
const ROUTE_PATH = "/outlet/";

export function useOutlet(params?: QueryOutletDTO, slug?: string) {
    const isListActive = !!(params && !slug);
    const isDetailActive = !!(slug && !params);
    const list = useQuery({
        queryKey: outletQueries.list(params as QueryOutletDTO).queryKey,
        queryFn: params && !slug ? outletQueries.list(params).queryFn : skipToken,
    });
    const detail = useQuery({
        queryKey: outletQueries.detail(slug ?? "").queryKey,
        queryFn: slug && !params ? outletQueries.detail(slug).queryFn : skipToken,
    });
    return {
        outlets: list.data,
        outlet: detail.data,
        isLoading: list.isLoading || detail.isLoading,
        isError: list.isError || detail.isError,
        isFetching: list.isFetching || detail.isFetching,
        refetch: async () => {
            if (isListActive) await list.refetch();
            if (isDetailActive) await detail.refetch();
        },
    };
}

/**
 * Active FINISH_GOODS warehouses for the mandatory supply picker. The BE 400s
 * on any non-FG or soft-deleted slug, so the picker only ever offers these.
 */
export function useFgWarehouseOptions(enabled = true) {
    const q = useQuery({ ...warehouseQueries.fgOptions(), enabled });
    return {
        options: q.data?.items ?? [],
        isLoading: q.isLoading,
        isError: q.isError,
    };
}

/**
 * Every outlet mutation touches the outlet↔warehouse supply relation:
 * create/update rewrite the join rows outright, and soft-delete/restore flip
 * `outlet.deleted_at`, which drives both the warehouse soft-delete supply guard
 * and `warehouse.outlets[].deleted_at`. So all of them must refresh the
 * warehouse cache too — `["warehouses"]` is a prefix match, so this also
 * refreshes `fgOptions()` (`["warehouses","fg-options"]`).
 */
function useInvalidateOutletCaches() {
    const qc = useQueryClient();
    return () => {
        qc.invalidateQueries({ queryKey: [OUTLET_KEY], type: "all" });
        qc.invalidateQueries({ queryKey: [WAREHOUSE_KEY], type: "all" });
    };
}

export function useOutletForm() {
    const setNotif = useSetAtom(notificationAtom);
    const invalidate = useInvalidateOutletCaches();

    const create = useMutation<ResponseOutletDTO, ApiClientError, RequestOutletCreateDTO>({
        mutationKey: ["outlets", "create"],
        mutationFn: (body) => outletService.create(body),
        onSuccess: () => {
            setNotif({ title: "Tambah Outlet", message: "Outlet berhasil ditambahkan" });
            invalidate();
        },
    });

    const update = useMutation<
        ResponseOutletDTO,
        ApiClientError,
        { slug: string; body: Partial<RequestOutletDTO> }
    >({
        mutationKey: ["outlets", "update"],
        mutationFn: ({ slug, body }) => outletService.update(slug, body),
        onSuccess: () => {
            setNotif({ title: "Ubah Outlet", message: "Outlet berhasil diperbarui" });
            invalidate();
        },
    });

    return { create, update };
}

export function useOutletActions() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateOutletCaches();

    // Soft-delete moves the outlet to trash (recoverable via restore).
    const remove = useMutation<{ deleted: boolean }, ApiClientError, string>({
        mutationFn: (slug) => outletService.softDelete(slug),
        onSuccess: () => {
            setNotif({ title: "Hapus Outlet", message: "Outlet dipindah ke trash" });
            invalidate();
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal menghapus outlet" });
        },
    });

    const restore = useMutation<{ restored: boolean }, ApiClientError, string>({
        mutationFn: (slug) => outletService.restore(slug),
        onSuccess: () => {
            setNotif({ title: "Restore Outlet", message: "Outlet dipulihkan" });
            invalidate();
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal memulihkan outlet" });
        },
    });

    const clean = useMutation<{ deleted: number }, ApiClientError, void>({
        mutationFn: () => outletService.clean(),
        onSuccess: (data) => {
            setNotif({
                title: "Kosongkan Sampah",
                message: `${data.deleted} outlet dihapus permanen`,
            });
            invalidate();
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal mengosongkan Sampah" });
        },
    });

    return { remove, restore, clean };
}

export function useOutletTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });
    const patch = useCallback(
        (next: Partial<QueryOutletDTO>) =>
            navigate({
                from: ROUTE_PATH,
                search: (prev: QueryOutletDTO) => ({ ...prev, ...next }),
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

    const sortBy = search.sortBy ?? "updated_at";
    const sortOrder = search.sortOrder ?? "desc";
    const onSort = useCallback(
        (key: string) => {
            patch({
                sortBy: key as QueryOutletDTO["sortBy"],
                sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc",
                page: 1,
            });
        },
        [sortBy, sortOrder, patch],
    );

    // Single-value type filter (BE `type: query.type`); undefined = all.
    const typeFilter = search.type;
    const setTypeFilter = (type: QueryOutletDTO["type"]) => patch({ type, page: 1 });

    // "Trash" mode === viewing soft-deleted rows (BE `trash=true`).
    const isTrashMode = search.trash === true;
    const toggleTrashMode = () => patch({ trash: isTrashMode ? undefined : true, page: 1 });

    const resetFilters = () => {
        setSearchInput("");
        patch({ search: undefined, sortBy: undefined, sortOrder: undefined, type: undefined, page: 1 });
    };

    const queryParams = useMemo<QueryOutletDTO>(
        () => ({
            take: search.take ?? 25,
            page: search.page ?? 1,
            search: search.search ?? undefined,
            type: search.type,
            sortBy,
            sortOrder,
            trash: search.trash,
        }),
        [search, sortBy, sortOrder],
    );

    return {
        search: searchInput,
        setSearch: setSearchInput,
        sortBy,
        sortOrder,
        onSort,
        typeFilter,
        setTypeFilter,
        isTrashMode,
        toggleTrashMode,
        resetFilters,
        queryParams,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
        patch,
    };
}

export function useOutletQuery(params: QueryOutletDTO) {
    const q = useOutlet(params);
    return { data: q.outlets?.items ?? [], meta: q.outlets, ...q };
}
