import { useCallback, useMemo, useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { rmStockQueries } from "./stock.queries";
import * as stockService from "./stock.service";
import type { QueryRMStockDTO, RequestAdjustRMStockDTO } from "./stock.schema";

const ROUTE_ID = "/(application)/inventory/rm/stock/";
const ROUTE_PATH = "/inventory/rm/stock/";

export function useRMStockQuery(params: QueryRMStockDTO) {
    const q = useQuery(rmStockQueries.list(params));
    return { data: q.data?.data ?? [], meta: q.data, isLoading: q.isLoading, isFetching: q.isFetching };
}

export function useRMStockSummary() {
    return useQuery(rmStockQueries.summary());
}

export function useAdjustRMStock() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: ["monitoring.rm.stock"], type: "all" });

    return useMutation<{ rm_id: number; location_id: number; qty: number; movement_id: number }, ApiClientError, RequestAdjustRMStockDTO>({
        mutationFn: (body) => stockService.adjust(body),
        onSuccess: () => { setNotif({ title: "Penyesuaian Stok", message: "Stok RM berhasil disesuaikan" }); invalidate(); },
    });
}

export function useRMStockTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });
    const patch = useCallback(
        (next: Partial<QueryRMStockDTO>) => navigate({ from: ROUTE_PATH, search: (prev: QueryRMStockDTO) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    useEffect(() => { patch({ search: debouncedSearch || undefined, page: 1 }); }, [debouncedSearch, patch]);

    const sortBy = search.sortBy ?? "updated_at";
    const sortOrder = search.sortOrder ?? "desc";
    const onSort = useCallback(
        (key: string) => patch({ sortBy: key as QueryRMStockDTO["sortBy"], sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc", page: 1 }),
        [sortBy, sortOrder, patch],
    );

    const resetFilters = () => { setSearchInput(""); patch({ search: undefined, sortBy: undefined, sortOrder: undefined, location_id: undefined, page: 1 }); };

    const queryParams = useMemo<QueryRMStockDTO>(
        () => ({ take: search.take ?? 25, page: search.page ?? 1, search: search.search, sortBy, sortOrder, location_id: search.location_id }),
        [search, sortBy, sortOrder],
    );

    return {
        search: searchInput, setSearch: setSearchInput,
        sortBy, sortOrder, onSort, resetFilters, queryParams,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
    };
}
