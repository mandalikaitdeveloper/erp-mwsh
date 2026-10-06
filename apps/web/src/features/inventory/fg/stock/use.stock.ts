import { useState, useEffect, useCallback, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { invalidateRecipeBom } from "@/lib/recipe-bom-cache";
import { stockQueries } from "./stock.queries";
import * as stockService from "./stock.service";
import type {
    QueryFGStockDTO,
    RequestAdjustFGStockDTO,
    ResponseFGStockAdjustDTO,
    QueryFGStockSummaryDTO,
} from "@erp/shared/inventory/fg/stock/stock.schema";
import { QueryFGStockSchema, QueryFGStockSummarySchema } from "@erp/shared/inventory/fg/stock/stock.schema";
import type { z } from "zod";
import type { Option } from "@/components/ui/form/select";
import { warehouseQueries } from "@/features/warehouse/warehouse.queries";
import { outletQueries } from "@/features/outlet/outlet.queries";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import type { ResponseOutletDTO } from "@erp/shared/outlet/outlet.schema";

type QueryFGStockOutput = z.infer<typeof QueryFGStockSchema>;
type QueryFGStockSummaryOutput = z.infer<typeof QueryFGStockSummarySchema>;

const ROUTE_ID = "/(application)/inventory/fg/stock/";
const ROUTE_PATH = "/inventory/fg/stock/";

// 1. READ — list
export function useFGStockList(params: QueryFGStockDTO) {
    return useQuery(stockQueries.list(params));
}

// 2. READ — summary
export function useFGStockSummary(params: QueryFGStockSummaryDTO) {
    return useQuery(stockQueries.summary(params));
}

// 3. WRITE — adjust
export function useFormFGStockAdjust() {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const invalidate = () => Promise.all([qc.invalidateQueries({ queryKey: ["inventory.fg.stock"], type: "all" }), invalidateRecipeBom(qc)]);

    return useMutation<ResponseFGStockAdjustDTO, ApiClientError, RequestAdjustFGStockDTO>({
        mutationKey: ["inventory.fg.stock", "adjust"],
        mutationFn: (body) => stockService.adjust(body),
        onSuccess: () => {
            setNotif({ title: "Adjust Stok FG", message: "Stok berhasil diadjust" });
            invalidate();
        },
    });
}

// 4. TABLE STATE — URL-based
export function useFGStockTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });
    const patch = useCallback(
        (next: Partial<QueryFGStockOutput>) =>
            navigate({
                from: ROUTE_PATH,
                search: (prev: QueryFGStockOutput) => ({ ...prev, ...next }),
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
                sortBy: key as QueryFGStockDTO["sortBy"],
                sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc",
                page: 1,
            });
        },
        [sortBy, sortOrder, patch],
    );

    const resetFilters = () => {
        setSearchInput("");
        patch({ search: undefined, location_slug: undefined, period_month: undefined, sortBy: undefined, sortOrder: undefined, page: 1 });
    };

    const queryParams = useMemo<QueryFGStockDTO>(
        () => ({
            take: Number(search.take) || 25,
            page: Number(search.page) || 1,
            search: search.search ?? undefined,
            location_slug: search.location_slug ?? undefined,
            period_month: search.period_month ?? undefined,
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
        patch,
        queryParams,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
        setPeriodMonth: (m: string | undefined) => patch({ period_month: m, page: 1 }),
        hasActiveFilters: !!searchInput || !!search.location_slug || !!search.period_month,
        location_slug: search.location_slug ?? undefined,
    };
}

// Location options — FINISH_GOODS warehouses + all outlets. Single source consumed
// by both the list filter dialog and the adjust dialog's location select — was
// previously duplicated inline in both components.
export function useFGStockLocationOptions() {
    const wh = useQuery(warehouseQueries.fgOptions());
    const out = useQuery(outletQueries.list({ take: 100, sortOrder: "asc" }));

    const options = useMemo<Option[]>(() => {
        const whOps: Option[] = (wh.data?.items ?? []).map((w: ResponseWarehouseDTO) => ({
            value: w.slug,
            label: `[WH] ${w.name}`,
        }));
        const outOps: Option[] = (out.data?.items ?? []).map((o: ResponseOutletDTO) => ({
            value: o.code,
            label: `[Outlet] ${o.name}`,
        }));
        return [...whOps, ...outOps];
    }, [wh.data, out.data]);

    return { options, isLoading: wh.isLoading || out.isLoading };
}

// 5. QUERY WRAPPER
export function useFGStockQuery(params: QueryFGStockDTO) {
    const q = useFGStockList(params);
    return {
        data: q.data?.items ?? [],
        meta: q.data,
        isLoading: q.isLoading,
        isFetching: q.isFetching,
        isError: q.isError,
        refetch: q.refetch,
    };
}

const SUMMARY_ROUTE_ID = "/(application)/inventory/fg/stock/summary/";
const SUMMARY_ROUTE_PATH = "/inventory/fg/stock/summary/";

// 6. TABLE STATE — Summary page, URL-based
export function useFGStockSummaryTableState() {
    const navigate = useNavigate({ from: SUMMARY_ROUTE_PATH });
    const search = useSearch({ from: SUMMARY_ROUTE_ID });
    const patch = useCallback(
        (next: Partial<QueryFGStockSummaryOutput>) =>
            navigate({
                from: SUMMARY_ROUTE_PATH,
                search: (prev: QueryFGStockSummaryOutput) => ({ ...prev, ...next }),
            }),
        [navigate],
    );

    const [searchInput, setSearchInput] = useState(search.search ?? "");
    const debouncedSearch = useDebounce(searchInput, 500);
    useEffect(() => {
        patch({ search: debouncedSearch || undefined, page: 1 });
    }, [debouncedSearch, patch]);

    const resetFilters = () => {
        setSearchInput("");
        patch({ search: undefined, period_month: undefined, period_month_to: undefined, page: 1 });
    };

    const queryParams = useMemo<QueryFGStockSummaryDTO>(
        () => ({
            take: Number(search.take) || 25,
            page: Number(search.page) || 1,
            search: search.search ?? undefined,
            sortBy: search.sortBy ?? "code",
            sortOrder: search.sortOrder ?? "asc",
            period_month: search.period_month ?? undefined,
            period_month_to: search.period_month_to ?? undefined,
        }),
        [search],
    );

    const hasActiveFilters = !!searchInput || !!search.period_month || !!search.period_month_to;

    return {
        search: searchInput,
        setSearch: setSearchInput,
        queryParams,
        setPage: (p: number) => patch({ page: p }),
        setPageSize: (t: number) => patch({ take: t, page: 1 }),
        setPeriodMonth: (m: string | undefined) => patch({ period_month: m, page: 1 }),
        setPeriodMonthRange: (range: { from?: string; to?: string }) =>
            patch({ period_month: range.from, period_month_to: range.to, page: 1 }),
        resetFilters,
        hasActiveFilters,
        period_month: search.period_month ?? undefined,
        period_month_to: search.period_month_to ?? undefined,
    };
}

// 7. QUERY WRAPPER — Summary page
export function useFGStockSummaryQuery(params: QueryFGStockSummaryDTO) {
    const q = useFGStockSummary(params);
    return {
        data: q.data?.items ?? [],
        meta: q.data,
        isLoading: q.isLoading,
        isFetching: q.isFetching,
        isError: q.isError,
        refetch: q.refetch,
    };
}
