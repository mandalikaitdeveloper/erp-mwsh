import { useCallback, useMemo } from "react";
import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { errorAtom, notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { itemErrorMessage } from "@/lib/utils/error";
import {
    QueryGeneralItemSchema,
    type QueryGeneralItemDTO,
    type RequestGeneralItemDTO,
    type RequestGeneralItemStatusDTO,
    type RequestGeneralItemSuppliersDTO,
    type ResponseGeneralItemDTO,
    type ResponseGeneralItemSuppliersDTO,
} from "@erp/shared/purchase/general-item/general-item.schema";
import { GENERAL_ITEM_KEY, generalItemQueries } from "./general-item.queries";
import * as service from "./general-item.service";

const ROUTE_ID = "/(application)/purchase/general-items/";
const ROUTE_PATH = "/purchase/general-items/";
const TITLE = "Barang Umum";

export function useGeneralItemQuery(params: QueryGeneralItemDTO) {
    const query = useQuery(generalItemQueries.list(params));
    return { data: query.data?.items ?? [], meta: query.data, isLoading: query.isLoading, isFetching: query.isFetching, isError: query.isError, refetch: query.refetch };
}

// Supplier & Harga rows of one item. No slug means the dialog is closed: nothing is fetched (FD10).
export function useGeneralItemSuppliers(slug: string | undefined) {
    return useQuery({
        queryKey: [GENERAL_ITEM_KEY, slug ?? "noop", "suppliers"],
        queryFn: slug ? generalItemQueries.suppliers(slug).queryFn : skipToken,
    });
}

export function useFormGeneralItem() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: [GENERAL_ITEM_KEY], type: "all" });

    // Errors stay with the form: the dialog maps 409 and 422 onto its fields.
    const create = useMutation<ResponseGeneralItemDTO, ApiClientError, RequestGeneralItemDTO>({
        mutationKey: [GENERAL_ITEM_KEY, "create"],
        mutationFn: (body) => service.create(body),
        onSuccess: () => {
            setNotif({ title: TITLE, message: "Barang umum ditambahkan." });
            void invalidate();
        },
    });

    const update = useMutation<ResponseGeneralItemDTO, ApiClientError, { slug: string; body: Partial<RequestGeneralItemDTO> }>({
        mutationKey: [GENERAL_ITEM_KEY, "update"],
        mutationFn: ({ slug, body }) => service.update(slug, body),
        onSuccess: () => {
            setNotif({ title: TITLE, message: "Barang umum diperbarui." });
            void invalidate();
        },
    });

    return { create, update };
}

export function useFormGeneralItemSuppliers() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    return useMutation<ResponseGeneralItemSuppliersDTO, ApiClientError, { slug: string; body: RequestGeneralItemSuppliersDTO }>({
        mutationKey: [GENERAL_ITEM_KEY, "suppliers"],
        mutationFn: ({ slug, body }) => service.updateSuppliers(slug, body),
        onSuccess: () => {
            setNotif({ title: "Supplier & Harga", message: "Supplier dan harga disimpan." });
            void qc.invalidateQueries({ queryKey: [GENERAL_ITEM_KEY], type: "all" });
        },
    });
}

export function useActionGeneralItem() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: [GENERAL_ITEM_KEY], type: "all" });
    const onError = (error: ApiClientError, fallback: string) => {
        setError({ message: itemErrorMessage(error) ?? (error.message || fallback) });
        // 404: the item is gone or in Trash; refresh the list so the row disappears.
        if (error.status === 404) void invalidate();
    };

    const updateStatus = useMutation<ResponseGeneralItemDTO, ApiClientError, { slug: string; body: RequestGeneralItemStatusDTO }>({
        mutationKey: [GENERAL_ITEM_KEY, "status"],
        mutationFn: ({ slug, body }) => service.updateStatus(slug, body),
        onSuccess: () => {
            setNotif({ title: TITLE, message: "Status barang umum diubah." });
            void invalidate();
        },
        onError: (error) => onError(error, "Gagal mengubah status barang umum"),
    });

    const remove = useMutation<{ deleted: boolean }, ApiClientError, string>({
        mutationKey: [GENERAL_ITEM_KEY, "trash"],
        mutationFn: (slug) => service.remove(slug),
        onSuccess: () => {
            setNotif({ title: TITLE, message: "Barang umum dipindahkan ke Sampah." });
            void invalidate();
        },
        onError: (error) => onError(error, "Gagal memindahkan barang umum ke Sampah"),
    });

    const restore = useMutation<{ restored: boolean }, ApiClientError, string>({
        mutationKey: [GENERAL_ITEM_KEY, "restore"],
        mutationFn: (slug) => service.restore(slug),
        onSuccess: () => {
            setNotif({ title: TITLE, message: "Barang umum dipulihkan." });
            void invalidate();
        },
        onError: (error) => onError(error, "Gagal memulihkan barang umum"),
    });

    const clean = useMutation<{ deleted: number }, ApiClientError, void>({
        mutationKey: [GENERAL_ITEM_KEY, "clean"],
        mutationFn: () => service.clean(),
        onSuccess: (result) => {
            setNotif({ title: TITLE, message: `${result.deleted} barang umum dihapus permanen dari Sampah.` });
            void invalidate();
        },
        onError: (error) => onError(error, "Gagal mengosongkan Sampah"),
    });

    return { updateStatus, remove, restore, clean };
}

export function useGeneralItemTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = QueryGeneralItemSchema.parse(useSearch({ from: ROUTE_ID }));
    const patch = useCallback(
        (next: Partial<QueryGeneralItemDTO>) =>
            navigate({ from: ROUTE_PATH, search: (prev: QueryGeneralItemDTO) => ({ ...prev, ...next }) }),
        [navigate],
    );
    const commitSearch = useCallback((value: string) => { void patch({ search: value || undefined, page: 1 }); }, [patch]);
    const { value: searchInput, setValue: setSearchInput } = useDebouncedUrlInput(search.search ?? "", commitSearch);

    const onSort = useCallback(
        (key: string) => {
            void patch({
                sortBy: key as QueryGeneralItemDTO["sortBy"],
                sortOrder: search.sortBy === key && search.sortOrder === "asc" ? "desc" : "asc",
                page: 1,
            });
        },
        [search.sortBy, search.sortOrder, patch],
    );

    const queryParams = useMemo<QueryGeneralItemDTO>(() => search, [search]);

    return {
        search: searchInput,
        setSearch: setSearchInput,
        sortBy: search.sortBy,
        sortOrder: search.sortOrder,
        onSort,
        queryParams,
        isTrash: search.trash,
        // A view or filter change resets the page (frontend-route).
        setTrash: (trash: boolean) => patch({ trash, page: 1 }),
        setStatus: (status: QueryGeneralItemDTO["status"]) => patch({ status, page: 1 }),
        setPage: (page: number) => patch({ page }),
        setPageSize: (take: number) => patch({ take, page: 1 }),
    };
}
