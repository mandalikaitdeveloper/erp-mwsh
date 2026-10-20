import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { useSearch, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebouncedUrlInput } from "@/shared/hooks";
import { notificationAtom } from "@/shared/store";
import type { ApiClientError } from "@/lib/api";
import { invalidateRecipeBom } from "@/lib/recipe-bom-cache";
import { OUTLET_STOCK_QUERY_ROOT } from "@/features/outlet/stock/stock.queries";
import { forecastKeys } from "@/features/forecast/forecast.queries";
import { forecastOthersKeys } from "@/features/forecast/others/others.queries";
import { stockQueries } from "./stock.queries";
import * as stockService from "./stock.service";
import type {
    QueryRMStockDTO,
    RequestAdjustRMStockDTO,
    ResponseRMStockAdjustDTO,
    QueryRMStockSummaryDTO,
} from "@erp/shared/inventory/rm/stock/stock.schema";
import { QueryRMStockSchema, QueryRMStockSummarySchema } from "@erp/shared/inventory/rm/stock/stock.schema";
import type { RMStockConditionDTO } from "@erp/shared/enums";
import type { z } from "zod";
import type { Option } from "@/components/ui/form/select";
import { warehouseQueries } from "@/features/warehouse/warehouse.queries";
import type { ResponseWarehouseDTO } from "@erp/shared/warehouse/warehouse.schema";
import { inventoryRmQueries } from "@/features/inventory/rm/rm.queries";
import type { ResponseRMDTO } from "@erp/shared/inventory/rm/rm.schema";

export const invalidateAllRMStockCaches = (qc: QueryClient) =>
    Promise.all([
        qc.invalidateQueries({ queryKey: ["inventory.rm.stock"], type: "all" }),
        qc.invalidateQueries({ queryKey: ["inventory.rm.stock.summary"], type: "all" }),
        qc.invalidateQueries({ queryKey: ["inventory", "rm", "stock", "summary"], type: "all" }),
        qc.invalidateQueries({ queryKey: ["inventory-rm-stock"], type: "all" }),
        qc.invalidateQueries({ queryKey: OUTLET_STOCK_QUERY_ROOT, type: "all" }),
        qc.invalidateQueries({ queryKey: forecastKeys.all, type: "all" }),
        qc.invalidateQueries({ queryKey: forecastOthersKeys.all, type: "all" }),
    ]);


type QueryRMStockOutput = z.infer<typeof QueryRMStockSchema>;
type QueryRMStockSummaryOutput = z.infer<typeof QueryRMStockSummarySchema>;

const ROUTE_ID = "/(application)/inventory/rm/stock/";
const ROUTE_PATH = "/inventory/rm/stock/";

// 1. READ — list
export function useRMStockList(params: QueryRMStockDTO) {
    return useQuery(stockQueries.list(params));
}

// 2. READ — summary
export function useRMStockSummary(params: QueryRMStockSummaryDTO) {
    return useQuery(stockQueries.summary(params));
}

// 3. WRITE — adjust with idempotency key lifecycle (S07 Langkah 6)
export function useFormRMStockAdjust(open?: boolean) {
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

    const invalidate = () => Promise.all([invalidateAllRMStockCaches(qc), invalidateRecipeBom(qc)]);

    const mutation = useMutation<ResponseRMStockAdjustDTO, ApiClientError, RequestAdjustRMStockDTO>({
        mutationKey: ["inventory.rm.stock", "adjust"],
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
            setNotif({ title: "Adjust Stok RM", message: "Stok berhasil diadjust" });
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
                sortBy: key as QueryRMStockDTO["sortBy"],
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

    const queryParams = useMemo<QueryRMStockDTO>(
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
        setStockCondition: (c: RMStockConditionDTO | undefined) => patch({ stock_condition: c, page: 1 }),
        hasActiveFilters: !!searchInput || !!search.location_slug || !!search.period_month || !!search.stock_condition,
        location_slug: search.location_slug ?? undefined,
        stock_condition: search.stock_condition ?? undefined,
    };
}

// Location options — RAW_MATERIAL warehouses only (no outlets for RM). Single
// source consumed by both the list filter dialog and the adjust dialog's
// location select — was previously duplicated inline in both components.
export function useRMStockLocationOptions() {
    const wh = useQuery(
        warehouseQueries.list({ type: "RAW_MATERIAL", take: 100, sortBy: "name", sortOrder: "asc" }),
    );

    const options = useMemo<Option[]>(
        () => (wh.data?.items ?? []).map((w: ResponseWarehouseDTO) => ({
            value: w.slug,
            label: `[WH] ${w.name}`,
        })),
        [wh.data],
    );

    return { options, isLoading: wh.isLoading };
}

// RM picker options for the adjust dialog's "switch RM" select.
export function useRMStockPickerOptions() {
    const rmList = useQuery(inventoryRmQueries.list({ take: 500, sortOrder: "asc" }));

    const options = useMemo<Option[]>(
        () => (rmList.data?.items ?? []).map((rm: ResponseRMDTO) => ({
            value: rm.slug,
            label: `${rm.name}${rm.raw_mat_category?.name ? ` - ${rm.raw_mat_category.name}` : ""}`,
        })),
        [rmList.data],
    );

    return { options, isLoading: rmList.isLoading };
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

const SUMMARY_ROUTE_ID = "/(application)/inventory/rm/stock/summary/";
const SUMMARY_ROUTE_PATH = "/inventory/rm/stock/summary/";

export function useRMStockSummaryTableState() {
    const navigate = useNavigate({ from: SUMMARY_ROUTE_PATH });
    const search = useSearch({ from: SUMMARY_ROUTE_ID });
    const patch = useCallback(
        (next: Partial<QueryRMStockSummaryOutput>) =>
            navigate({
                from: SUMMARY_ROUTE_PATH,
                search: (prev: QueryRMStockSummaryOutput) => ({ ...prev, ...next }),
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

    const queryParams = useMemo<QueryRMStockSummaryDTO>(
        () => ({
            take: Number(search.take) || 25,
            page: Number(search.page) || 1,
            search: search.search ?? undefined,
            sortBy: search.sortBy ?? "barcode",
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

export function useRMStockSummaryQuery(params: QueryRMStockSummaryDTO) {
    const q = useRMStockSummary(params);
    return {
        data: q.data?.items ?? [],
        meta: q.data,
        isLoading: q.isLoading,
        isFetching: q.isFetching,
        isError: q.isError,
        refetch: q.refetch,
    };
}
