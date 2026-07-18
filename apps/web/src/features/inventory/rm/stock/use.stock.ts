import { useState, useEffect, useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { stockQueries } from "./stock.queries";
import * as stockService from "./stock.service";
import type {
    QueryRMStockDTO,
    RequestAdjustRMStockDTO,
    ResponseRMStockAdjustDTO,
} from "@erp/shared/inventory/rm/stock/stock.schema";
import { QueryRMStockSchema } from "@erp/shared/inventory/rm/stock/stock.schema";
import type { z } from "zod";

type QueryRMStockOutput = z.infer<typeof QueryRMStockSchema>;

const ROUTE_ID = "/(application)/inventory/rm/stock/";
const ROUTE_PATH = "/inventory/rm/stock/";

// 1. READ — list
export function useRMStockList(params: QueryRMStockDTO) {
    return useQuery(stockQueries.list(params));
}

// 2. READ — summary
export function useRMStockSummary() {
    return useQuery(stockQueries.summary());
}

// 3. WRITE — adjust
export function useFormRMStockAdjust() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => qc.invalidateQueries({ queryKey: ["inventory.rm.stock"], type: "all" });

    return useMutation<ResponseRMStockAdjustDTO, ApiClientError, RequestAdjustRMStockDTO>({
        mutationKey: ["inventory.rm.stock", "adjust"],
        mutationFn: (body) => stockService.adjust(body),
        onSuccess: () => {
            setNotif({ title: "Adjust Stok RM", message: "Stok berhasil diadjust" });
            invalidate();
        },
    });
}

// 4. TABLE STATE — URL-based
export function useRMStockTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });
    const patch = useCallback(
        (next: Partial<QueryRMStockOutput>) =>
            navigate({
                from: ROUTE_PATH,
                search: (prev: QueryRMStockOutput) => ({ ...prev, ...next }),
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
                sortBy: key as QueryRMStockDTO["sortBy"],
                sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc",
                page: 1,
            });
        },
        [sortBy, sortOrder, patch],
    );

    const resetFilters = () => {
        setSearchInput("");
        patch({ search: undefined, location_id: undefined, sortBy: undefined, sortOrder: undefined, page: 1 });
    };

    const queryParams = useMemo<QueryRMStockDTO>(
        () => ({
            take: Number(search.take) || 25,
            page: Number(search.page) || 1,
            search: search.search ?? undefined,
            location_id: search.location_id ?? undefined,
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
        resetFilters,
        queryParams,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
        hasActiveFilters: !!searchInput || !!search.location_id,
    };
}

// 5. QUERY WRAPPER
export function useRMStockQuery(params: QueryRMStockDTO) {
    const q = useRMStockList(params);
    return {
        data: q.data?.items ?? [],
        meta: q.data,
        isLoading: q.isLoading,
        isFetching: q.isFetching,
        isError: q.isError,
        refetch: q.refetch,
    };
}
