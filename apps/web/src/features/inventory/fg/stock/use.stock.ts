import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { invalidateRecipeBom } from "@/features/forecast/recipe-bom-cache";
import { invalidateAllFGStockCaches } from "./reject/use.reject";
import { stockQueries } from "./stock.queries";
import * as stockService from "./stock.service";
import type {
    QueryFGStockDTO,
    RequestAdjustFGStockDTO,
    ResponseFGStockAdjustDTO,
    QueryFGStockSummaryDTO,
} from "@erp/shared/inventory/fg/stock/stock.schema";
import { QueryFGStockSchema, QueryFGStockSummarySchema } from "@erp/shared/inventory/fg/stock/stock.schema";
import type { FGStockConditionDTO } from "@erp/shared/enums";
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

// 3. WRITE — adjust with idempotency key lifecycle (S07 Langkah 6)
export function useFormFGStockAdjust(open?: boolean) {
    const setNotif = useSetAtom(notificationAtom);
    const qc = useQueryClient();
    const [idempotencyKey, setIdempotencyKey] = useState<string>(() => crypto.randomUUID());
    const prevOpenRef = useRef<boolean | undefined>(open);
    const lastPayloadKeyRef = useRef<string | null>(null);

    const resetIdempotencyKey = useCallback(() => {
        const next = crypto.randomUUID();
        setIdempotencyKey(next);
        lastPayloadKeyRef.current = null;
        return next;
    }, []);

    useEffect(() => {
        if (open && !prevOpenRef.current) {
            resetIdempotencyKey();
        }
        prevOpenRef.current = open;
    }, [open, resetIdempotencyKey]);

    const invalidate = () => Promise.all([invalidateAllFGStockCaches(qc), invalidateRecipeBom(qc)]);

    const mutation = useMutation<ResponseFGStockAdjustDTO, ApiClientError, RequestAdjustFGStockDTO>({
        mutationKey: ["inventory.fg.stock", "adjust"],
        mutationFn: (body) => {
            const payloadCopy = { ...body, idempotency_key: undefined };
            const payloadKey = JSON.stringify(payloadCopy);
            let activeKey = body.idempotency_key || idempotencyKey;

            if (lastPayloadKeyRef.current !== null && lastPayloadKeyRef.current !== payloadKey) {
                activeKey = crypto.randomUUID();
                setIdempotencyKey(activeKey);
            }
            lastPayloadKeyRef.current = payloadKey;
            return stockService.adjust({ ...body, idempotency_key: activeKey });
        },
        onSuccess: () => {
            setNotif({ title: "Adjust Stok FG", message: "Stok berhasil diadjust" });
            resetIdempotencyKey();
            void invalidate();
        },
    });

    return {
        ...mutation,
        idempotencyKey,
        idempotency_key: idempotencyKey,
        resetIdempotencyKey,
    };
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
                sortBy: key as QueryFGStockDTO["sortBy"],
                sortOrder: sortBy === key && sortOrder === "asc" ? "desc" : "asc",
                page: 1,
            });
        },
        [sortBy, sortOrder, patch],
    );

    const resetFilters = () => {
        setSearchInput("");
        patch({ search: undefined, location_slug: undefined, period_month: undefined, stock_condition: undefined, sortBy: undefined, sortOrder: undefined, page: 1 });
    };

    const queryParams = useMemo<QueryFGStockDTO>(
        () => ({
            take: Number(search.take) || 25,
            page: Number(search.page) || 1,
            search: search.search ?? undefined,
            location_slug: search.location_slug ?? undefined,
            period_month: search.period_month ?? undefined,
            stock_condition: search.stock_condition ?? undefined,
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
        setStockCondition: (c: FGStockConditionDTO | undefined) => patch({ stock_condition: c, page: 1 }),
        hasActiveFilters: !!searchInput || !!search.location_slug || !!search.period_month || !!search.stock_condition,
        location_slug: search.location_slug ?? undefined,
        stock_condition: search.stock_condition ?? undefined,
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

    const commitSearch = useCallback(
        (value: string) => {
            void patch({ search: value || undefined, page: 1 });
        },
        [patch],
    );
    const { value: searchInput, setValue: setSearchInput } = useDebouncedUrlInput(search.search ?? "", commitSearch);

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
