import { useCallback, useMemo } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { SALES_ANALYTICS_SORT_KEYS } from "@erp/shared/forecast/sales-analytics/sales-analytics.schema";
import { useDebouncedUrlInput } from "@/shared/hooks";
import type { SalesAnalyticsSearch } from "./sales-analytics-search.schema";
import type { SalesAnalyticsMonth } from "./sales-analytics-format";
import { toListQuery, toSelectionQuery } from "./sales-analytics-state";

const ROUTE_ID = "/(application)/forecast/sales-analytics";
const ROUTE_PATH = "/forecast/sales-analytics";

// TABLE STATE — URL-based: the tab, the filters, the sort, and the paging (FD04).
// A change of the tab, the search, the period, or the channels resets the page to 1. The row
// selection resets with it, because the selection fingerprint holds those fields.
export function useSalesAnalyticsTableState() {
    const navigate = useNavigate({ from: ROUTE_PATH });
    const search = useSearch({ from: ROUTE_ID });
    const patch = useCallback(
        (next: Partial<SalesAnalyticsSearch>) =>
            navigate({ from: ROUTE_PATH, search: (prev: SalesAnalyticsSearch) => ({ ...prev, ...next }) }),
        [navigate],
    );

    const commitSearch = useCallback((value: string) => {
        void patch({ search: value.trim() || undefined, page: 1 });
    }, [patch]);
    const { value: searchInput, setValue: setSearchInput } = useDebouncedUrlInput(search.search ?? "", commitSearch);

    const query = useMemo(() => toListQuery(search), [search]);
    const selectionQuery = useMemo(() => toSelectionQuery(query), [query]);
    const channelCodes = useMemo(() => (search.channel_codes ? search.channel_codes.split(",") : []), [search.channel_codes]);
    const start = useMemo<SalesAnalyticsMonth | undefined>(
        () => (search.start_year !== undefined && search.start_month !== undefined ? { year: search.start_year, month: search.start_month } : undefined),
        [search.start_year, search.start_month],
    );
    const end = useMemo<SalesAnalyticsMonth | undefined>(
        () => (search.end_year !== undefined && search.end_month !== undefined ? { year: search.end_year, month: search.end_month } : undefined),
        [search.end_year, search.end_month],
    );

    const onSort = useCallback((key: string) => {
        const next = SALES_ANALYTICS_SORT_KEYS.find((item) => item === key);
        if (!next) return;
        const flip = search.sort_by === next;
        const firstOrder = next === "total_quantity" ? "desc" : "asc";
        void patch({
            sort_by: next,
            sort_order: flip ? (search.sort_order === "asc" ? "desc" : "asc") : firstOrder,
            page: 1,
        });
    }, [search.sort_by, search.sort_order, patch]);

    return {
        tab: search.tab,
        page: search.page,
        take: search.take,
        query,
        selectionQuery,
        search: searchInput,
        setSearch: setSearchInput,
        start,
        end,
        channelCodes,
        sortBy: search.sort_by,
        sortOrder: search.sort_order,
        hasActiveFilter: Boolean(search.search) || start !== undefined || end !== undefined || channelCodes.length > 0,
        onSort,
        // Semua FG is the default tab, so its param stays out of the URL.
        setTab: (tab: SalesAnalyticsSearch["tab"]): void => void patch({ tab: tab === "all" ? undefined : tab, page: 1 }),
        setPeriod: (from: SalesAnalyticsMonth, to: SalesAnalyticsMonth): void =>
            void patch({ start_year: from.year, start_month: from.month, end_year: to.year, end_month: to.month, page: 1 }),
        setChannels: (codes: readonly string[]): void => void patch({ channel_codes: codes.length > 0 ? codes.join(",") : undefined, page: 1 }),
        resetFilters: (): void => {
            // Clear the typed text too, or a pending debounce writes it back to the URL.
            setSearchInput("");
            void patch({
                search: undefined,
                channel_codes: undefined,
                start_year: undefined,
                start_month: undefined,
                end_year: undefined,
                end_month: undefined,
                page: 1,
            });
        },
        setPage: (page: number): void => void patch({ page }),
        setPageSize: (take: number): void => void patch({ take, page: 1 }),
    };
}
