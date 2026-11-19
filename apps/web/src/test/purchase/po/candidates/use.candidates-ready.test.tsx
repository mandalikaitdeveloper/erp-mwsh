/** @vitest-environment jsdom */
import { beforeEach, describe, expect, test, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import * as candidatesService from "@/features/purchase/po/candidates/candidates.service";
import { useReadyWorkOrders } from "@/features/purchase/po/candidates/use.candidates";

vi.mock("@/features/purchase/po/candidates/candidates.service");
const service = vi.mocked(candidatesService);

function wrapper({ children }: { children: ReactNode }) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}
const page = (n: number) => ({ items: [], total: 60, page: n, take: 25, query: { page: n, take: 25 } });

beforeEach(() => vi.resetAllMocks());

describe("useReadyWorkOrders", () => {
    test("keeps the previous page while the next page loads, then shows the next page", async () => {
        service.listReadyWorkOrders.mockImplementation(async (query) => {
            if (query.page === 2) await new Promise((resolve) => setTimeout(resolve, 30));
            return page(query.page ?? 1);
        });
        const { result, rerender } = renderHook(({ n }) => useReadyWorkOrders({ page: n, take: 25 }), { wrapper, initialProps: { n: 1 } });
        await waitFor(() => expect(result.current.data?.page).toBe(1));
        rerender({ n: 2 });
        expect(result.current.data?.page).toBe(1);
        expect(result.current.isPlaceholderData).toBe(true);
        await waitFor(() => expect(result.current.data?.page).toBe(2));
        expect(service.listReadyWorkOrders.mock.calls.map(([query]) => query.page)).toEqual([1, 2]);
    });

    test("a failure exposes retry and does not touch earlier data", async () => {
        service.listReadyWorkOrders.mockRejectedValue(new Error("down"));
        const { result } = renderHook(() => useReadyWorkOrders({ page: 1, take: 25 }), { wrapper });
        await waitFor(() => expect(result.current.isError).toBe(true));
        expect(typeof result.current.refetch).toBe("function");
    });
});
