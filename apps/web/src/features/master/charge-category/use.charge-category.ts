import { useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient, skipToken } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { notificationAtom, errorAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import * as chargeCategoryService from "./charge-category.service";
import { CHARGE_CATEGORY_KEY, chargeCategoryQueries } from "./charge-category.queries";
import {
    QueryChargeCategorySchema,
    type QueryChargeCategoryDTO,
    type RequestChargeCategoryDTO,
    type ResponseChargeCategoryDTO,
} from "@erp/shared/master/charge-category/charge-category.schema";

export function useChargeCategory(params?: QueryChargeCategoryDTO, id?: number) {
    const validId = typeof id === "number" && Number.isFinite(id) && id > 0;
    const isListActive = !!(params && !validId);
    const isDetailActive = !!(validId && !params);
    const list = useQuery({
        queryKey: chargeCategoryQueries.list(params ?? {}).queryKey,
        queryFn: params && !validId ? chargeCategoryQueries.list(params).queryFn : skipToken,
    });
    const detail = useQuery({
        queryKey: chargeCategoryQueries.detail(validId ? id : 0).queryKey,
        queryFn: validId && !params ? chargeCategoryQueries.detail(id).queryFn : skipToken,
    });
    return {
        chargeCategories: list.data,
        chargeCategory: detail.data,
        isLoading: list.isLoading || detail.isLoading,
        isError: list.isError || detail.isError,
        isFetching: list.isFetching || detail.isFetching,
        refetch: async () => {
            if (isListActive) await list.refetch();
            if (isDetailActive) await detail.refetch();
        },
    };
}

export function useFormChargeCategory() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: [CHARGE_CATEGORY_KEY], type: "all" });

    const create = useMutation<ResponseChargeCategoryDTO, ApiClientError, RequestChargeCategoryDTO>({
        mutationKey: [CHARGE_CATEGORY_KEY, "create"],
        mutationFn: (body) => chargeCategoryService.create(body),
        onSuccess: () => {
            setNotif({ title: "Jenis Biaya PO", message: "Jenis biaya berhasil ditambahkan" });
            void invalidate();
        },
    });
    const update = useMutation<ResponseChargeCategoryDTO, ApiClientError, { id: number; body: Partial<RequestChargeCategoryDTO> }>({
        mutationKey: [CHARGE_CATEGORY_KEY, "update"],
        mutationFn: ({ id, body }) => chargeCategoryService.update(id, body),
        onSuccess: () => {
            setNotif({ title: "Jenis Biaya PO", message: "Jenis biaya berhasil diperbarui" });
            void invalidate();
        },
    });
    return { create, update };
}

export function useActionChargeCategory() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const qc = useQueryClient();

    const remove = useMutation<{ deleted: number }, ApiClientError, number>({
        mutationFn: (id) => chargeCategoryService.remove(id),
        onSuccess: () => {
            setNotif({ title: "Jenis Biaya PO", message: "Jenis biaya dihapus" });
            void qc.invalidateQueries({ queryKey: [CHARGE_CATEGORY_KEY], type: "all" });
        },
        onError: (err) => setError({ message: err.message || "Gagal menghapus jenis biaya" }),
    });
    return { remove };
}

const ROUTE_ID = "/(application)/master/charge-category/";
const ROUTE_PATH = "/master/charge-category/";

export function useChargeCategoryTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = QueryChargeCategorySchema.parse(useSearch({ from: ROUTE_ID }));
    const patch = useCallback(
        (next: Partial<QueryChargeCategoryDTO>) =>
            navigate({ from: ROUTE_PATH, search: (prev: QueryChargeCategoryDTO) => ({ ...prev, ...next }) }),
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
            if (key !== "name" && key !== "created_at") return;
            patch({ sortBy: key, sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc", page: 1 });
        },
        [sortBy, sortOrder, patch],
    );

    const queryParams = useMemo<QueryChargeCategoryDTO>(
        () => ({
            take: search.take ?? 25,
            page: search.page ?? 1,
            search: search.search ?? undefined,
            is_active: search.is_active,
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
        activeOnly: search.is_active === true,
        setActiveOnly: (activeOnly: boolean) => patch({ is_active: activeOnly ? true : undefined, page: 1 }),
        queryParams,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
    };
}

export function useChargeCategoryQuery(params: QueryChargeCategoryDTO) {
    const q = useChargeCategory(params);
    return { data: q.chargeCategories?.items ?? [], meta: q.chargeCategories, ...q };
}
