import { QueryClient, QueryClientProvider, type QueryKey } from "@tanstack/react-query";
import type { ReactNode } from "react";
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

export const RM_STOCK_KEYS: QueryKey[] = [
    ["inventory.rm.stock"],
    ["inventory.rm.stock.summary"],
    ["inventory", "rm", "stock", "summary"],
    ["inventory-rm-stock"],
    ["outlet-stock"],
    ["forecast"],
    ["forecast-others"],
];

export const FG_STOCK_KEYS: QueryKey[] = [
    ["inventory.fg.stock.reject"],
    ["inventory.fg.stock"],
    ["inventory.fg.stock.summary"],
    ["inventory", "fg", "stock", "summary"],
    ["inventory-fg-stock"],
    ["outlet-stock"],
    ["forecast"],
    ["forecast-others"],
];

export const PURCHASE_KEYS: QueryKey[] = [["purchase-po"], ["purchase-po-candidates"], ["forecast-rm"], ["purchase-tracking"]];

// The question of a dialog before it leaves a save with an unknown result (DS-M07).
const UNKNOWN_QUESTION = { name: "Tutup tanpa memastikan status?" };
async function answerUnknown(button: "Tutup" | "Batal") {
    fireEvent.click(within(await screen.findByRole("dialog", UNKNOWN_QUESTION)).getByRole("button", { name: button }));
    await waitFor(() => expect(screen.queryByRole("dialog", UNKNOWN_QUESTION)).toBeNull());
}
export const leaveUnknown = () => answerUnknown("Tutup");
export const stayUnknown = () => answerUnknown("Batal");
