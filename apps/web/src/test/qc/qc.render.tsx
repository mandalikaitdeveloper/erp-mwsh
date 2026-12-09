import { QueryClient, QueryClientProvider, type QueryKey } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { INVENTORY_RM_STOCK_KEY, INVENTORY_RM_STOCK_SUMMARY_KEY } from "@/features/inventory/rm/stock/stock.queries";
import { vi, type MockInstance } from "vitest";

// Shared hook-test harness for the QC hooks: one QueryClient per test with a spy on invalidateQueries.
export function setupQueryClient() {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const invalidate = vi.spyOn(client, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
    return { client, invalidate, wrapper };
}

// Invalidated key prefixes, sorted, so a test can compare the exact set.
export function invalidatedKeys(invalidate: MockInstance<QueryClient["invalidateQueries"]>): string[] {
    return invalidate.mock.calls.map(([filters]) => JSON.stringify(filters?.queryKey)).sort();
}

export const keySet = (keys: readonly QueryKey[]): string[] => keys.map((key) => JSON.stringify(key)).sort();

export const RM_STOCK_KEYS: QueryKey[] = [
    [INVENTORY_RM_STOCK_KEY],
    [INVENTORY_RM_STOCK_SUMMARY_KEY],
    ["outlet-stock"],
    ["forecast"],
    ["forecast-others"],
];

export const PURCHASE_KEYS: QueryKey[] = [["purchase-po"], ["purchase-po-candidates"], ["forecast-rm"]];
