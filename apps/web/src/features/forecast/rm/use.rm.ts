import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { useQuery, useMutation, useQueryClient, skipToken } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { useDebounce } from "@/shared/hooks";
import { notificationAtom, errorAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";
import {
    QueryForecastRmSchema,
    type ForecastRmWorkOrderQueryDTO,
    type QueryForecastRmDTO,
    type RequestForecastRmDTO,
    type ResponseForecastRmRunEnqueueDTO,
    type ResponseForecastRmCountDTO,
    type ResponseForecastRmResetDTO,
    type ResponseForecastRmMutationDTO,
    type ResponseForecastRmWorkOrderDTO,
} from "@erp/shared/forecast/rm/rm-forecast.schema";
import type {
    QueryRmWorkOrderHistoryDTO,
    RequestRmWorkOrderSaveDTO,
} from "@erp/shared/forecast/rm/work-order.schema";
import type { z } from "zod";
import { forecastRmQueries, forecastRmKeys, getCurrentPeriod, normalizeForecastRmQuery } from "./rm.queries";
import * as forecastRmService from "./rm.service";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { forecastOthersKeys } from "@/features/forecast/others/others.queries";
import { invalidateRecommendationQueries, invalidateRecommendationReads } from "@/features/forecast/recommendation/recommendation.queries";

const ROUTE_ID = "/(application)/forecast/rm";
const ROUTE_PATH = "/forecast/rm";

/* ─── READ ──────────────────────────────────────────────────────────────── */

export function useForecastRm(params: QueryForecastRmDTO) {
    const list = useQuery(forecastRmQueries.list(params));
    return {
        forecasts: list.data,
        isLoading: list.isLoading,
        isError: list.isError,
        isFetching: list.isFetching,
        refetch: list.refetch,
    };
}

export function useForecastRmQuery(params: QueryForecastRmDTO) {
    const query = useForecastRm(params);
    return {
        data: query.forecasts?.items ?? [],
        meta: query.forecasts,
        ...query,
    };
}

export function useForecastRmBulkMaterials(params: QueryForecastRmDTO) {
    return useQuery(forecastRmQueries.bulkMaterials(params));
}

export function useForecastRmWorkOrders(params: ForecastRmWorkOrderQueryDTO) {
    const query = useQuery(forecastRmQueries.workOrders(params));
    return {
        rows: query.data?.items ?? [],
        meta: query.data,
        isLoading: query.isLoading,
        isError: query.isError,
        isFetching: query.isFetching,
        refetch: query.refetch,
    };
}

export function useForecastRmWorkOrderHistory(
    item_id: string,
    query: QueryRmWorkOrderHistoryDTO,
    enabled: boolean = true,
) {
    return useQuery({
        ...forecastRmQueries.history(item_id, query),
        enabled: Boolean(item_id) && enabled,
    });
}

export function useForecastRmModelHistory(item_id: string, enabled: boolean = true) {
    return useQuery({
        ...forecastRmQueries.modelHistory(item_id),
        enabled: Boolean(item_id) && enabled,
    });
}

/* ─── TABLE STATE ─────────────────────────────────────────────────────────── */

export function useApplyRmFilters() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    return (draft: Pick<QueryForecastRmDTO, "category_slugs" | "status" | "work_order_review" | "priority">) =>
        navigate({ search: prev => ({ ...prev, ...draft, page: 1 }) });
}

export function useForecastRmTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });

    const patch = useCallback(
        (next: Partial<QueryForecastRmDTO>) =>
            navigate({ search: (prev) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const urlSearch = search.search ?? "";
    const [searchInput, setSearchInput] = useState(urlSearch);
    const observedUrlSearch = useRef(urlSearch);
    const selfNavigationSearch = useRef<string | null>(null);
    const externalSyncSearch = useRef<string | null>(null);
    const debouncedSearch = useDebounce(searchInput, 500);
    const setSearch = useCallback((value: string) => {
        externalSyncSearch.current = null;
        setSearchInput(value);
    }, []);

    useEffect(() => {
        if (urlSearch === observedUrlSearch.current) return;
        observedUrlSearch.current = urlSearch;
        if (urlSearch === selfNavigationSearch.current) {
            selfNavigationSearch.current = null;
            return;
        }
        selfNavigationSearch.current = null;
        externalSyncSearch.current = urlSearch;
        setSearchInput(urlSearch);
    }, [urlSearch]);

    useEffect(() => {
        if (externalSyncSearch.current !== null) {
            if (debouncedSearch === externalSyncSearch.current) {
                externalSyncSearch.current = null;
            }
            return;
        }
        if (debouncedSearch === urlSearch) return;
        selfNavigationSearch.current = debouncedSearch;
        patch({ search: debouncedSearch || undefined, page: 1 });
    }, [debouncedSearch, urlSearch, patch]);

    const { sortBy, sortOrder } = normalizeForecastRmQuery(search);
    const onSort = useCallback(
        (key: string) => {
            const nextSortBy = key as QueryForecastRmDTO["sortBy"];
            const nextSortOrder =
                sortBy === key && sortOrder === "asc" ? "desc" : "asc";
            patch({ sortBy: nextSortBy, sortOrder: nextSortOrder, page: 1 });
        },
        [sortBy, sortOrder, patch],
    );

    // Recommendation views (group set) read their horizons from the shared
    // per-group settings so every user sees the same periods; Master RM keeps
    // the URL value. `skipToken` keeps Master RM from ever loading settings.
    const group = search.group;
    const settingsOptions = forecastRmQueries.recommendationSettings();
    const settings = useQuery({
        queryKey: settingsOptions.queryKey,
        queryFn: group ? settingsOptions.queryFn : skipToken,
    });
    const groupSetting = group ? settings.data?.find((item) => item.group === group) : undefined;
    const horizon = group ? groupSetting?.need_horizon ?? 4 : search.horizon ?? 4;
    const po_months = group ? groupSetting?.open_po_months ?? 3 : search.po_months ?? 3;
    const currentPeriod = getCurrentPeriod();
    const start_month = search.start_month ?? currentPeriod.month;
    const start_year = search.start_year ?? currentPeriod.year;

    const setStatus = useCallback(
        (status: QueryForecastRmDTO["status"] | null) => patch({ status: status ?? undefined, page: 1 }),
        [patch],
    );
    const setWorkOrderReview = useCallback(
        (work_order_review: QueryForecastRmDTO["work_order_review"] | null) => patch({ work_order_review: work_order_review ?? undefined, page: 1 }),
        [patch],
    );
    // recommendation-approval AC3: the Priority of the row's WO; a change goes back to page 1.
    const setPriority = useCallback(
        (priority: QueryForecastRmDTO["priority"] | null) => patch({ priority: priority ?? undefined, page: 1 }),
        [patch],
    );
    const setPageSize = useCallback((take: number) => patch({ take, page: 1 }), [patch]);
    const setHorizon = useCallback((horizon: number) => patch({ horizon, page: 1 }), [patch]);
    const setPoMonths = useCallback((po_months: number) => patch({ po_months, page: 1 }), [patch]);
    const setStartPeriod = useCallback(
        (start_month: number, start_year: number) =>
            patch({ start_month, start_year, page: 1 }),
        [patch],
    );
    const setGroup = useCallback((group: QueryForecastRmDTO["group"]) => patch({ group, page: 1, sortBy: undefined, sortOrder: group ? "desc" : "asc" }), [patch]);
    const setVisibility = useCallback((visibility: QueryForecastRmDTO["visibility"]) => patch({ visibility, page: 1 }), [patch]);
    // rm-category-filter BR4, BR5: one comma-separated value in the URL; a change goes back to page 1.
    const setCategorySlugs = useCallback(
        (slugs: readonly string[]) => patch({ category_slugs: slugs.length > 0 ? slugs.join(",") : undefined, page: 1 }),
        [patch],
    );
    // Toggle against the search the router passes: during a pending navigation it holds the
    // previous tick, which the rendered `categorySlugs` does not yet show (UIT C-01).
    const toggleCategorySlug = useCallback(
        (slug: string) => navigate({ search: (prev) => {
            const current = prev.category_slugs?.split(",") ?? [];
            const next = current.includes(slug) ? current.filter((item) => item !== slug) : [...current, slug];
            return { ...prev, category_slugs: next.length > 0 ? next.join(",") : undefined, page: 1 };
        } }),
        [navigate],
    );
    const categorySlugs = useMemo(() => search.category_slugs?.split(",") ?? [], [search.category_slugs]);
    const resetFilters = useCallback(() => {
        externalSyncSearch.current = "";
        selfNavigationSearch.current = null;
        setSearchInput("");
        patch({ visibility: "VISIBLE", status: undefined, work_order_review: undefined, priority: undefined, search: undefined, category_slugs: undefined, page: 1 });
    }, [patch]);

    const queryParams = useMemo<z.infer<typeof QueryForecastRmSchema>>(
        () => normalizeForecastRmQuery({
            page: search.page ?? 1,
            take: search.take ?? 25,
            search: search.search ?? undefined,
            sortBy,
            sortOrder,
            horizon,
            start_month: search.start_month ?? undefined,
            start_year: search.start_year ?? undefined,
            status: search.status,
            work_order_review: search.work_order_review,
            priority: search.priority,
            category_slugs: search.category_slugs,
            month: search.month,
            year: search.year,
            po_months,
            group: search.group,
            visibility: search.visibility ?? "VISIBLE",
        }),
        [search, sortBy, sortOrder, horizon, po_months],
    );

    return {
        search: searchInput,
        setSearch,
        sortBy,
        sortOrder,
        onSort,
        status: search.status,
        setStatus,
        workOrderReview: search.work_order_review,
        setWorkOrderReview,
        priority: search.priority,
        setPriority,
        categorySlugs,
        setCategorySlugs,
        toggleCategorySlug,
        queryParams,
        horizon,
        po_months,
        start_month,
        start_year,
        setPage: (p: number) => patch({ page: p }),
        setPageSize,
        setHorizon,
        setPoMonths,
        setStartPeriod,
        group: search.group,
        visibility: search.visibility ?? "VISIBLE",
        setGroup,
        setVisibility,
        resetFilters,
    };
}

/* ─── CACHE INVALIDATION ──────────────────────────────────────────────────── */

function useInvalidateForecastRm() {
    const qc = useQueryClient();
    return useCallback(
        () => qc.invalidateQueries({
            // Halaman RM dan halaman Others membaca tabel yang sama lewat dua
            // namespace cache berbeda. Dialog seperti ResetConfirmDialog dipakai
            // ulang di kedua halaman, jadi invalidasi harus mengenai keduanya.
            predicate: (query) =>
                (query.queryKey[0] === forecastRmKeys.all[0] ||
                    query.queryKey[0] === forecastOthersKeys.all[0]) &&
                query.queryKey[1] !== "run",
            type: "all",
        }),
        [qc],
    );
}

/* ─── ACTION ──────────────────────────────────────────────────────────────── */

export function useActionRunForecastRm() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const [jobId, setJobId] = useState<string | null>(null);
    const mutation = useMutation<
        ResponseForecastRmRunEnqueueDTO,
        ApiClientError,
        Pick<RequestForecastRmDTO, "item_id" | "horizon" | "model_used"> &
            Required<Pick<RequestForecastRmDTO, "start_month" | "start_year">>
    >({
        mutationKey: ["forecast-rm", "run"],
        mutationFn: (body) => forecastRmService.run(body),
        onSuccess: (data) => {
            setJobId(data.jobId);
            setNotif({ title: "Run Forecast RM", message: "Forecast RM run masuk antrean" });
        },
        onError: (err) => setError({ message: err.message || "Gagal menjalankan forecast RM" }),
    });
    const clearJob = useCallback(() => setJobId(null), []);
    return { ...mutation, jobId, clearJob };
}

export function useForecastRmRunStatus(jobId: string | null) {
    const invalidate = useInvalidateForecastRm();
    const query = useQuery({
        ...forecastRmQueries.runStatus(jobId ?? ""),
        enabled: jobId !== null,
    });
    useEffect(() => {
        if (query.data?.state === "completed") invalidate();
    }, [query.data?.state, invalidate]);
    return query;
}

export function useActionFinalizeForecastRm() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecastRm();
    const qc = useQueryClient();
    return useMutation<
        ResponseForecastRmCountDTO,
        ApiClientError,
        Required<Pick<RequestForecastRmDTO, "month" | "year">>
    >({
        mutationKey: ["forecast-rm", "finalize"],
        mutationFn: (body) => forecastRmService.finalize(body),
        onSuccess: (data) => {
            setNotif({ title: "Finalize", message: data.count > 0 ? `${data.count} periode di-lock` : "Tidak ada periode RM yang dapat difinalize" });
            invalidate();
            // A finalize adds the RM_PERIOD_FINALIZED blocker to the Recommendation unit (T19, BR24).
            void invalidateRecommendationQueries(qc);
        },
        onError: (err) => setError({ message: err.message || "Gagal finalize periode" }),
    });
}

export function useActionUnfinalizeForecastRm() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecastRm();
    const qc = useQueryClient();
    return useMutation<
        ResponseForecastRmCountDTO,
        ApiClientError,
        Required<Pick<RequestForecastRmDTO, "month" | "year">>
    >({
        mutationKey: ["forecast-rm", "unfinalize"],
        mutationFn: (body) => forecastRmService.unfinalize(body),
        onSuccess: (data) => {
            setNotif({ title: "Unfinalize", message: data.count > 0 ? `${data.count} forecast RM dibuka kembali` : "Tidak ada forecast RM finalized pada periode ini" });
            invalidate();
            // An unfinalize removes the RM_PERIOD_FINALIZED blocker from the Recommendation unit (T19, BR24).
            void invalidateRecommendationQueries(qc);
        },
        onError: (err) => setError({ message: err.message || "Gagal unfinalize periode" }),
    });
}

export function useActionDeleteForecastRmPeriod() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecastRm();
    return useMutation<
        ResponseForecastRmResetDTO,
        ApiClientError,
        Required<Pick<QueryForecastRmDTO, "month" | "year">>
    >({
        mutationFn: (params) => forecastRmService.deleteByPeriod(params),
        onSuccess: () => {
            setNotif({ title: "Hapus Periode", message: "Forecast RM periode dihapus" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal menghapus periode" }),
    });
}

export function useActionResetForecastRm() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecastRm();
    return useMutation<ResponseForecastRmResetDTO, ApiClientError, { item_id: string; month: number; year: number }>({
        mutationFn: ({ item_id, month, year }) => forecastRmService.resetByRm(item_id, { month, year }),
        onSuccess: (data) => {
            setNotif({
                title: "Reset Forecast RM",
                message: data.forecast > 0
                    ? `${data.forecast} forecast dan ${data.safety_stock} safety stock dihapus. Master RM dan Work Order tetap tersimpan.`
                    : data.skipped_count > 0
                        ? "Forecast sudah finalized, tidak ada yang direset"
                        : "Tidak ada forecast yang dapat direset pada periode pilihan dan setelahnya.",
            });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal reset forecast RM" }),
    });
}

export function useActionBulkResetForecastRm() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecastRm();
    return useMutation<
        ResponseForecastRmResetDTO,
        ApiClientError,
        Required<Pick<RequestForecastRmDTO, "item_ids" | "month" | "year">>
    >({
        mutationFn: (body) => forecastRmService.bulkReset(body),
        onSuccess: (data) => {
            setNotif({
                title: "Bulk Reset",
                message: data.skipped_count > 0
                    ? `${data.forecast} forecast RM direset, ${data.skipped_count} RM dilewati (sudah finalized)`
                    : `${data.forecast} forecast RM direset`,
            });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal bulk reset forecast RM" }),
    });
}

/* ─── WRITE ───────────────────────────────────────────────────────────────── */

export function useFormForecastRmManualUpdate() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecastRm();
    return useMutation<
        ResponseForecastRmMutationDTO,
        ApiClientError,
        Required<Pick<RequestForecastRmDTO, "item_id" | "month" | "year">> &
            (
                | {
                      final_forecast: NonNullable<RequestForecastRmDTO["final_forecast"]>;
                      additional_ratio?: never;
                  }
                | {
                      final_forecast?: never;
                      additional_ratio: NonNullable<RequestForecastRmDTO["additional_ratio"]>;
                  }
            )
    >({
        mutationFn: (body) => forecastRmService.manualUpdate(body),
        onSuccess: () => {
            setNotif({ title: "Manual Override", message: "Forecast RM diperbarui" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal memperbarui forecast RM" }),
    });
}

export function useFormForecastRmSafetyRatio() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecastRm();
    return useMutation<
        ResponseForecastRmMutationDTO,
        ApiClientError,
        Required<Pick<RequestForecastRmDTO, "item_id" | "month" | "year" | "add_ss_ratio">>
    >({
        mutationFn: (body) => forecastRmService.upsertSafetyRatio(body),
        onSuccess: () => {
            setNotif({ title: "%SAFETY", message: "Safety ratio diperbarui" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal memperbarui safety ratio" }),
    });
}

export function useFormForecastRmTotalNeedHorizon() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecastRm();
    return useMutation<
        ResponseForecastRmMutationDTO,
        ApiClientError,
        Required<Pick<RequestForecastRmDTO, "item_id" | "total_need_horizon">>
    >({
        mutationFn: (body) => forecastRmService.upsertTotalNeedHorizon(body),
        onSuccess: () => {
            setNotif({ title: "Total Need", message: "Horizon Total Need disimpan" });
            invalidate();
        },
        onError: (err) => setError({ message: err.message || "Gagal menyimpan horizon Total Need" }),
    });
}

export function useActionForecastRmWorkOrder() {
    const setNotif = useSetAtom(notificationAtom);
    const setError = useSetAtom(errorAtom);
    const invalidate = useInvalidateForecastRm();
    // Saving/approving/resetting an RM Work Order changes which RMs surface as
    // "perlu diorder" candidates on the purchase PO page — that card reads a
    // different query, so it must be invalidated too or it stays stale.
    const queryClient = useQueryClient();
    // The save and the reset also change the content, fingerprint, and totals of the Recommendation unit (T19 extension,
    // BR14b).
    const workOrderInvalidate = () => {
        invalidate();
        void queryClient.invalidateQueries({ queryKey: candidatesKeys.all, type: "all" });
        void invalidateRecommendationReads(queryClient);
    };
    const onError = (err: ApiClientError) => setError({ message: err.message || "Gagal memproses Workorder" });

    const save = useMutation<
        ResponseForecastRmWorkOrderDTO,
        ApiClientError,
        RequestRmWorkOrderSaveDTO
    >({
        mutationFn: forecastRmService.saveWorkOrder,
        onSuccess: () => {
            setNotif({ title: "Workorder", message: "Draft Workorder disimpan" });
            workOrderInvalidate();
        },
    });
    const reset = useMutation<
        ResponseForecastRmWorkOrderDTO,
        ApiClientError,
        { item_id: string; month: number; year: number; work_order_id: number; expected_version: number }
    >({
        mutationFn: ({ item_id, ...params }) => forecastRmService.resetWorkOrder(item_id, params),
        onSuccess: () => {
            setNotif({ title: "Workorder", message: "Workorder direset" });
            workOrderInvalidate();
        },
        onError,
    });

    return { save, reset };
}
