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

// The full filters of each invalidateQueries call (the key and the options), so a test also sees a changed refetch option.
export type InvalidateFilter = { queryKey: QueryKey; type?: "all" | "active" | "inactive"; refetchType?: "all" | "active" | "inactive" | "none" };
const canonicalFilter = (filter: object): string =>
  JSON.stringify(Object.entries(filter).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

// A call is the filters and its second argument (`cancelRefetch`, `throwOnError`), so a changed option also fails a test (S2-R2-F2).
const canonicalCall = (filters: object, options: object | null | undefined): string => JSON.stringify([canonicalFilter(filters), options ?? null]);

/** The full arguments of the spied calls (both), sorted. */
export function invalidatedFilters(invalidate: MockInstance<QueryClient["invalidateQueries"]>): string[] {
  return invalidate.mock.calls.map(([filters, options]) => canonicalCall(filters ?? {}, options)).sort();
}

/** A plain key stands for `{ queryKey }` (no options). An expected call has no second argument. */
export const filterSet = (entries: ReadonlyArray<QueryKey | InvalidateFilter>): string[] =>
  entries.map((entry) => canonicalCall(Array.isArray(entry) ? { queryKey: entry } : entry, undefined)).sort();

// One item stock model for RM and FG items (`invalidateItemStockCaches`, BR13): the FG set adds no key of its own.
export const RM_STOCK_KEYS: QueryKey[] = [
    [ITEM_STOCK_QUERY_ROOT],
    [ITEM_STOCK_TAB_QUERY_ROOT],
    ["forecast"],
    ["forecast-others"],
];

export const FG_STOCK_KEYS: QueryKey[] = [];
// `invalidateItemStockCaches` marks each stock root with type "all".
export const RM_STOCK_FILTERS: InvalidateFilter[] = RM_STOCK_KEYS.map((queryKey) => ({ queryKey, type: "all" }));

// INCOMING_PURCHASE_KEYS: the Purchase keys that every Incoming write refreshes, without options (S2-R1-F4).
export const PURCHASE_KEYS: QueryKey[] = [["purchase-po"], ["forecast-rm"], ["purchase-tracking"]];
// The two calls of `invalidateRecommendationReads` (T20). Only a write that moves the open PO quantity makes them; the
// Kandidat WO root is not in PURCHASE_KEYS (that list holds only purchase-po, forecast-rm, and purchase-tracking), so no key is invalidated twice.
export const RECOMMENDATION_FILTERS: InvalidateFilter[] = [
  { queryKey: ["forecast.recommendation"], type: "all" },
  { queryKey: ["purchase.po.recommendation-approval"] },
];

// The question of a dialog before it leaves a save with an unknown result (DS-M07).
const UNKNOWN_QUESTION = { name: "Tutup tanpa memastikan status?" };
async function answerUnknown(button: "Tutup" | "Batal") {
    fireEvent.click(within(await screen.findByRole("dialog", UNKNOWN_QUESTION)).getByRole("button", { name: button }));
    await waitFor(() => expect(screen.queryByRole("dialog", UNKNOWN_QUESTION)).toBeNull());
}
export const leaveUnknown = () => answerUnknown("Tutup");
export const stayUnknown = () => answerUnknown("Batal");
