import { useState, useEffect, useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import type { FGStatusEnumDTO } from "@/shared/types";
import { inventoryFgQueries } from "./fg.queries";
import * as fgService from "./fg.service";
import type {
    RequestFGDTO,
    ResponseFGDTO,
    QueryFGDTO,
} from "./fg.schema";

// `useSearch` resolves `from` against the route ID (group included);
// `useNavigate` resolves `from` against the fullPath (group stripped).
const ROUTE_ID = "/(application)/inventory/fg/";
const ROUTE_PATH = "/inventory/fg/";

export function useInventoryFG(params?: QueryFGDTO, slug?: string) {
    const list = useQuery({
        ...inventoryFgQueries.list(params as QueryFGDTO),
        enabled: !!params && !slug,
    });
    const detail = useQuery({
        // `slug ?? ""` keeps the disabled key clean (no "undefined" literal in
        // the cache that invalidateQueries would needlessly sweep).
        ...inventoryFgQueries.detail(slug ?? ""),
        enabled: !!slug && !params,
    });
    return {
        fgs: list.data,
        fg: detail.data,
        isLoading: list.isLoading || detail.isLoading,
        isError: list.isError || detail.isError,
        isFetching: list.isFetching || detail.isFetching,
        refetch: async () => {
            await Promise.all([list.refetch(), detail.refetch()]);
        },
    };
}

export function useFormInventoryFG() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => {
        qc.invalidateQueries({ queryKey: ["inventory.fg"], type: "all" });
        qc.invalidateQueries({ queryKey: ["master.fg"], type: "all" });
    };

    const create = useMutation<ResponseFGDTO, ApiClientError, RequestFGDTO>({
        mutationKey: ["inventory.fg", "create"],
        mutationFn: (body) => fgService.create(body),
        onSuccess: () => {
            setNotif({ title: "Tambah FG", message: "Produk berhasil ditambahkan" });
            invalidate();
        },
    });

    const update = useMutation<
        ResponseFGDTO,
        ApiClientError,
        { slug: string; body: Partial<RequestFGDTO> }
    >({
        mutationKey: ["inventory.fg", "update"],
        mutationFn: ({ slug, body }) => fgService.update(slug, body),
        onSuccess: () => {
            setNotif({ title: "Ubah FG", message: "Produk berhasil diperbarui" });
            invalidate();
        },
    });

    return { create, update };
}

const STATUS_LABEL: Record<FGStatusEnumDTO, string> = {
    PENDING: "Pending",
    ACTIVE: "Aktif",
    FAVOURITE: "Favorit",
};

export function useActionInventoryFG() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();
    const invalidate = () => {
        qc.invalidateQueries({ queryKey: ["inventory.fg"], type: "all" });
        qc.invalidateQueries({ queryKey: ["master.fg"], type: "all" });
    };

    // Lifecycle is a status enum; the BE PATCH /status/:slug sets it directly.
    const changeStatus = useMutation<
        ResponseFGDTO,
        ApiClientError,
        { slug: string; status: FGStatusEnumDTO }
    >({
        mutationFn: ({ slug, status }) => fgService.changeStatus(slug, status),
        onSuccess: (_data, { status }) => {
            setNotif({
                title: "Status FG",
                message: `Status produk diubah ke ${STATUS_LABEL[status]}`,
            });
            invalidate();
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal mengubah status produk" });
        },
    });

    // Soft-delete moves the FG to trash (recoverable via restore).
    const remove = useMutation<{ slug: string }, ApiClientError, string>({
        mutationFn: (slug) => fgService.softDelete(slug),
        onSuccess: () => {
            setNotif({ title: "Hapus FG", message: "Produk dipindah ke trash" });
            invalidate();
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal menghapus produk" });
        },
    });

    const restore = useMutation<ResponseFGDTO, ApiClientError, string>({
        mutationFn: (slug) => fgService.restore(slug),
        onSuccess: () => {
            setNotif({ title: "Restore FG", message: "Produk dipulihkan" });
            invalidate();
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal memulihkan produk" });
        },
    });

    const clean = useMutation<{ count: number }, ApiClientError, void>({
        mutationFn: () => fgService.clean(),
        onSuccess: (data) => {
            setNotif({
                title: "Bersihkan Trash",
                message: `${data.count} produk dihapus permanen`,
            });
            invalidate();
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal membersihkan trash" });
        },
    });

    const exportCsv = useMutation<Blob, ApiClientError, QueryFGDTO>({
        mutationFn: (params) => fgService.exportCsv(params),
        onSuccess: (blob) => {
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.href = url;
            link.download = "data-finish-goods.csv";
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
            setNotif({ title: "Export FG", message: "Data berhasil diunduh" });
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal mengunduh data" });
        },
    });

    const printAll = useMutation<ResponseFGDTO[], ApiClientError, QueryFGDTO>({
        mutationFn: async (params) => {
            const MAX_ROWS = 5000;
            const PAGE_SIZE = 100; // mandalika caps `take` at 100
            const all: ResponseFGDTO[] = [];
            let page = 1;
            while (all.length < MAX_ROWS) {
                const res = await fgService.list({ ...params, page, take: PAGE_SIZE });
                all.push(...res.items);
                if (res.items.length < PAGE_SIZE) break;
                if (all.length >= (res.total ?? 0)) break;
                page++;
            }
            return all.slice(0, MAX_ROWS);
        },
        onError: (err) => {
            setError({ message: err.message || "Gagal memuat data untuk dicetak" });
        },
    });

    return {
        changeStatus,
        remove,
        restore,
        clean,
        exportCsv,
        printAll,
    };
}

export function useInventoryFGTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });
    const patch = useCallback(
        (next: Partial<QueryFGDTO>) =>
            navigate({
                from: ROUTE_PATH,
                search: (prev: QueryFGDTO) => ({ ...prev, ...next }),
            }),
        [navigate],
    );

    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    useEffect(() => {
        patch({ search: debouncedSearch || undefined, page: 1 });
    }, [debouncedSearch, patch]);

    const sortBy = search.sortBy ?? "updated_at";
    const sortOrder = search.sortOrder ?? "desc";
    const onSort = useCallback(
        (key: string) => {
            patch({
                sortBy: key as QueryFGDTO["sortBy"],
                sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc",
                page: 1,
            });
        },
        [sortBy, sortOrder, patch],
    );

    // "Trash" mode === viewing soft-deleted rows (BE `trash=true`).
    const isTrashMode = search.trash === true;
    const toggleTrashMode = () => patch({ trash: isTrashMode ? undefined : true, page: 1 });

    const resetFilters = () => {
        setSearchInput("");
        patch({
            search: undefined,
            gender: undefined,
            status: undefined,
            sortBy: undefined,
            sortOrder: undefined,
            page: 1,
        });
    };

    const queryParams = useMemo<QueryFGDTO>(
        () => ({
            take: search.take ?? 25,
            page: search.page ?? 1,
            search: search.search ?? undefined,
            sortBy,
            sortOrder,
            gender: search.gender,
            status: search.status,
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
        isTrashMode,
        toggleTrashMode,
        resetFilters,
        queryParams,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
        patch,
    };
}

export function useInventoryFGQuery(params: QueryFGDTO) {
    const q = useInventoryFG(params);
    return { data: q.fgs?.items ?? [], meta: q.fgs, ...q };
}
