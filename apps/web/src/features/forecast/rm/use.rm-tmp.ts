// Recommendation Sementara (docs/plans/2026-12-08-forecast-fg-tmp.md): a copy of useForecastRmTableState bound to
// /forecast/rm-tmp. Every query reads Forecast FG Sementara (no Toko and Gudang, Top 6 safety boost).
import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { useQuery, skipToken } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useDebounce } from "@/shared/hooks";
import { QueryForecastRmSchema, type QueryForecastRmDTO } from "@erp/shared/forecast/rm/rm-forecast.schema";
import type { z } from "zod";
import { forecastRmQueries, getCurrentPeriod, normalizeForecastRmQuery } from "./rm.queries";

const ROUTE_ID = "/(application)/forecast/rm-tmp";
const ROUTE_PATH = "/forecast/rm-tmp";

export function useForecastRmTmpTableState() {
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
            temporary_view: true,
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
