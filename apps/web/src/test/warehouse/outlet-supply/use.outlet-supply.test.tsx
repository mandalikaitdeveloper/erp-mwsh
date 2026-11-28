/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";

vi.mock("@/lib/api", async (importOriginal) => ({
    ...(await importOriginal<typeof import("@/lib/api")>()),
    apiFetch: vi.fn(),
}));

import { apiFetch, ApiClientError } from "@/lib/api";
import { useFormWarehouseOutletSupply, useOutletSupplyOptions } from "@/features/warehouse/outlet-supply/use.outlet-supply";
import { warehouseQueries } from "@/features/warehouse/warehouse.queries";
import { notificationAtom } from "@/shared/store";

const apiFetchMock = vi.mocked(apiFetch);

function makeWrapper() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const store = createStore();
    const wrapper = ({ children }: { children: ReactNode }) => (
        <QueryClientProvider client={queryClient}>
            <JotaiProvider store={store}>{children}</JotaiProvider>
        </QueryClientProvider>
    );
    return { queryClient, store, wrapper };
}

afterEach(() => {
    apiFetchMock.mockReset();
});

describe("useOutletSupplyOptions", () => {
    it("does not read the Outlet options while the dialog is closed", () => {
        const { wrapper } = makeWrapper();
        renderHook(() => useOutletSupplyOptions(false), { wrapper });

        expect(apiFetchMock).not.toHaveBeenCalled();
    });

    it("reads the Outlet options once when the dialog opens", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 500 } as never);
        const { wrapper } = makeWrapper();
        renderHook(() => useOutletSupplyOptions(true), { wrapper });

        await waitFor(() => expect(apiFetchMock.mock.calls).toEqual([["/outlet", { searchParams: { take: 500 } }]]));
    });
});

describe("useFormWarehouseOutletSupply (AC10)", () => {
    it("saves the Outlet set once, toasts the success, and invalidates the Warehouse detail and the Outlet cache", async () => {
        apiFetchMock.mockResolvedValueOnce({ slug: "gfg-sby" } as never);
        const { queryClient, store, wrapper } = makeWrapper();
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useFormWarehouseOutletSupply("gfg-sby"), { wrapper });

        await act(async () => {
            await result.current.mutateAsync({ outlet_slugs: ["outlet-1", "outlet-2"] });
        });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/warehouse/gfg-sby/outlet-supplies", { method: "PUT", json: { outlet_slugs: ["outlet-1", "outlet-2"] } }],
        ]);
        expect(store.get(notificationAtom).message).toBe("Outlet yang disuplai disimpan.");
        expect(invalidate).toHaveBeenCalledWith({ queryKey: warehouseQueries.detail("gfg-sby").queryKey, type: "all" });
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["warehouses"], type: "all" });
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["outlets"], type: "all" });
    });
});

describe("useFormWarehouseOutletSupply error path (AC13, AC12)", () => {
    it("reloads the Warehouse detail after a 404 and keeps the error for the caller", async () => {
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(404, "Gudang tidak ditemukan", { code: "NOT_FOUND", message: "Gudang tidak ditemukan" }));
        const { queryClient, wrapper } = makeWrapper();
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useFormWarehouseOutletSupply("gfg-sby"), { wrapper });

        await act(async () => {
            await expect(result.current.mutateAsync({ outlet_slugs: [] })).rejects.toThrow("Gudang tidak ditemukan");
        });
        expect(invalidate).toHaveBeenCalledWith({ queryKey: warehouseQueries.detail("gfg-sby").queryKey, type: "all" });
    });
});
