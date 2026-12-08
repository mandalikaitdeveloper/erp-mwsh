import { createElement, type ReactNode } from "react";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";
import { vi } from "vitest";
import { currentUserAtom } from "@/features/auth/auth.store";
import type { AuthUser } from "@/features/auth/auth.schema";
import type {
    ResponseSalesAnalyticsDTO,
    ResponseSalesAnalyticsListDTO,
    ResponseSalesAnalyticsSummaryDTO,
} from "@erp/shared/forecast/sales-analytics/sales-analytics.schema";

/** Renders children with a user that holds exactly these permissions. */
export function withUser(permissions: AuthUser["permissions"], children: ReactNode): ReactNode {
    const store = createStore();
    store.set(currentUserAtom, {
        id: "u1",
        email: "a@b.com",
        status: "ACTIVE",
        role: "STAFF",
        permissions,
        profile: { first_name: "Mika", last_name: null, photo: null },
    });
    return createElement(JotaiProvider, { store }, children);
}

export const PERIODS = [
    { year: 2026, month: 4 },
    { year: 2026, month: 5 },
];

export const salesRow = (overrides: Partial<ResponseSalesAnalyticsDTO> = {}): ResponseSalesAnalyticsDTO => ({
    item_id: "33333333-3333-4333-8333-333333333333",
    sku: "FG-001",
    name: "Aurora",
    category_name: "Eau de Parfum",
    size: 100,
    unit_name: "ML",
    months: [
        { year: 2026, month: 4, quantity: 100, percentage: null, trend: "UP" },
        { year: 2026, month: 5, quantity: 150, percentage: 50, trend: "UP" },
    ],
    total_quantity: 250,
    ...overrides,
});

export const listResponse = (items: ResponseSalesAnalyticsDTO[], total = items.length): ResponseSalesAnalyticsListDTO => ({
    items,
    total,
    page: 1,
    take: 25,
    query: { tab: "all", sort_by: "total_quantity", sort_order: "desc" },
    periods: PERIODS,
});

export const SUMMARY: ResponseSalesAnalyticsSummaryDTO = {
    periods: PERIODS,
    summary: [
        { year: 2026, month: 4, quantity: 12000, previous_quantity: 0, difference: 12000, percentage: null, trend: "UP" },
        { year: 2026, month: 5, quantity: 12400, previous_quantity: 12000, difference: 400, percentage: 3.3, trend: "UP" },
    ],
};

type Search = { tab: "all" | "hampers"; sort_by: "total_quantity" | "name" | "sku"; sort_order: "asc" | "desc"; page: number; take: number };
const SEARCH: Search = { tab: "all", sort_by: "total_quantity", sort_order: "desc", page: 1, take: 25 };

/** The return value of `useSalesAnalyticsTableState`, with a spy per action. */
export const makeTable = (overrides: Record<string, unknown> = {}) => ({
    tab: "all" as const,
    page: 1,
    take: 25,
    query: SEARCH,
    selectionQuery: { tab: "all" as const },
    search: "",
    setSearch: vi.fn(),
    start: undefined,
    end: undefined,
    channelCodes: [] as string[],
    sortBy: "total_quantity",
    sortOrder: "desc" as const,
    hasActiveFilter: false,
    onSort: vi.fn(),
    setTab: vi.fn(),
    setPeriod: vi.fn(),
    setChannels: vi.fn(),
    resetFilters: vi.fn(),
    setPage: vi.fn(),
    setPageSize: vi.fn(),
    ...overrides,
});

export const queryState = <T,>(data: T | undefined, state: { isLoading?: boolean; isError?: boolean } = {}) => ({
    data,
    isLoading: false,
    isError: false,
    isFetching: false,
    isSuccess: data !== undefined && !state.isError,
    refetch: vi.fn(),
    ...state,
});
