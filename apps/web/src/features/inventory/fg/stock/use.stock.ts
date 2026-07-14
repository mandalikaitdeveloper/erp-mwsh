import { useCallback, useMemo, useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { fgStockQueries } from "./stock.queries";
import * as stockService from "./stock.service";
import type { QueryFGStockDTO, RequestAdjustFGStockDTO } from "./stock.schema";

const ROUTE_ID = "/(application)/inventory/fg/stock/";
const ROUTE_PATH = "/inventory/fg/stock/";

export function useFGStockQuery(params: QueryFGStockDTO) {
    const q = useQuery(fgStockQueries.list(params));
    return { data: q.data?.data ?? [], meta: q.data, isLoading: q.isLoading, isFetching: q.isFetching };
}

export function useFGStockSummary() {
    return useQuery(fgStockQueries.summary());
}

export function useAdjustFGStock() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: ["monitoring.fg.stock"], type: "all" });

    return useMutation<{ fg_id: number; location_id: number; qty: number; movement_id: number }, ApiClientError, RequestAdjustFGStockDTO>({
        mutationFn: (body) => stockService.adjust(body),
        onSuccess: () => { setNotif({ title: "Penyesuaian Stok", message: "Stok FG berhasil disesuaikan" }); invalidate(); },
    });
}

export function useFGStockTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });
    const patch = useCallback(
        (next: Partial<QueryFGStockDTO>) => navigate({ from: ROUTE_PATH, search: (prev: QueryFGStockDTO) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    useEffect(() => { patch({ search: debouncedSearch || undefined, page: 1 }); }, [debouncedSearch, patch]);

    const sortBy = search.sortBy ?? "updated_at";
    const sortOrder = search.sortOrder ?? "desc";
    const onSort = useCallback(
        (key: string) => patch({ sortBy: key as QueryFGStockDTO["sortBy"], sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc", page: 1 }),
        [sortBy, sortOrder, patch],
    );

    const resetFilters = () => { setSearchInput(""); patch({ search: undefined, sortBy: undefined, sortOrder: undefined, location_id: undefined, page: 1 }); };

    const queryParams = useMemo<QueryFGStockDTO>(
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
