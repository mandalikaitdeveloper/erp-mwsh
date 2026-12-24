import { QueryClient, QueryClientProvider, type QueryKey } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { ITEM_STOCK_QUERY_ROOT } from "@/features/warehouse/stock/stock/stock.queries";
import { ITEM_STOCK_TAB_QUERY_ROOT } from "@/features/warehouse/stock/tab/tab.queries";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, vi, type MockInstance } from "vitest";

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

// One item stock model for RM and FG items (`invalidateItemStockCaches`, BR13): the FG set adds no key of its own.
export const RM_STOCK_KEYS: QueryKey[] = [
    [ITEM_STOCK_QUERY_ROOT],
    [ITEM_STOCK_TAB_QUERY_ROOT],
    ["forecast"],
    ["forecast-others"],
];

export const FG_STOCK_KEYS: QueryKey[] = [];

// INCOMING_PURCHASE_KEYS: the Purchase keys that every Incoming write refreshes.
export const PURCHASE_KEYS: QueryKey[] = [["purchase-po"], ["forecast-rm"], ["purchase-tracking"]];
// The two calls of `invalidateRecommendationQueries` (T19). Only a write that moves the open PO quantity makes them (T20).
export const RECOMMENDATION_KEYS: QueryKey[] = [["forecast.recommendation"], ["purchase-po-candidates"]];

// The question of a dialog before it leaves a save with an unknown result (DS-M07).
const UNKNOWN_QUESTION = { name: "Tutup tanpa memastikan status?" };
async function answerUnknown(button: "Tutup" | "Batal") {
    fireEvent.click(within(await screen.findByRole("dialog", UNKNOWN_QUESTION)).getByRole("button", { name: button }));
    await waitFor(() => expect(screen.queryByRole("dialog", UNKNOWN_QUESTION)).toBeNull());
}
export const leaveUnknown = () => answerUnknown("Tutup");
export const stayUnknown = () => answerUnknown("Batal");
