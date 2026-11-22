/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";

const warehouseServiceMock = vi.hoisted(() => ({
    create: vi.fn(), update: vi.fn(), softDelete: vi.fn(), restore: vi.fn(), clean: vi.fn(), list: vi.fn(), detail: vi.fn(),
}));
vi.mock("@/features/warehouse/warehouse.service", () => warehouseServiceMock);

import * as warehouseService from "@/features/warehouse/warehouse.service";
import { useWarehouseForm, useWarehouseSupplyOptions } from "@/features/warehouse/use.warehouse";
import { warehouseTransferKeys } from "@/features/warehouse/transfer/transfer.queries";
import { ApiClientError } from "@/lib/api";
import { notificationAtom } from "@/shared/store";

function makeWrapper() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const store = createStore();
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}><JotaiProvider store={store}>{children}</JotaiProvider></QueryClientProvider>;
    return { queryClient, store, wrapper };
}

afterEach(() => vi.clearAllMocks());

describe("warehouse supply update cache", () => {
    it("gates supply option reads and loads options through the query hook", async () => {
        vi.mocked(warehouseService.list).mockResolvedValue({ items: [], total: 0, page: 1, take: 500 } as never);
        const { wrapper } = makeWrapper();
        const { rerender } = renderHook(({ enabled }) => useWarehouseSupplyOptions(enabled), { initialProps: { enabled: false }, wrapper });
        expect(warehouseService.list).not.toHaveBeenCalled();

        rerender({ enabled: true });
        await waitFor(() => expect(warehouseService.list).toHaveBeenCalledWith({ stock_role: "STANDARD", take: 500 }));
    });

    it("invalidates Warehouse detail and transfer options after a one-sided supply update", async () => {
        vi.mocked(warehouseService.update).mockResolvedValue({ slug: "warehouse-a" } as never);
        const { queryClient, wrapper } = makeWrapper();
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useWarehouseForm(), { wrapper });

        await act(async () => {
            await result.current.update.mutateAsync({
                slug: "warehouse-a",
                body: { supplies_to_warehouse_slugs: ["warehouse-b"] },
            });
        });

        expect(warehouseService.update).toHaveBeenCalledWith("warehouse-a", { supplies_to_warehouse_slugs: ["warehouse-b"] });
        expect(invalidate.mock.calls.map(([filters]) => filters)).toEqual([
            { queryKey: ["warehouses", "warehouse-a"], type: "all" },
            { queryKey: ["warehouses"], type: "all" },
            { queryKey: warehouseTransferKeys.all, type: "all" },
        ]);
    });

    it("invalidates detail after a 404 and uses direction-specific success copy", async () => {
        const { queryClient, store, wrapper } = makeWrapper();
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        vi.mocked(warehouseService.update).mockResolvedValue({ slug: "warehouse-a" } as never);
        const { result } = renderHook(() => useWarehouseForm(), { wrapper });
        await act(async () => result.current.update.mutateAsync({
            slug: "warehouse-a",
            body: { supplied_from_warehouse_slugs: ["warehouse-b"] },
            successMessage: "Gudang pemasok disimpan.",
        }));
        expect(store.get(notificationAtom).message).toBe("Gudang pemasok disimpan.");

        invalidate.mockClear();
        vi.mocked(warehouseService.update).mockRejectedValue(new ApiClientError(404, "Gudang tidak ditemukan", { code: "NOT_FOUND", message: "Gudang tidak ditemukan" }));
        await act(async () => {
            await expect(result.current.update.mutateAsync({ slug: "warehouse-a", body: { supplies_to_warehouse_slugs: [] } })).rejects.toThrow("Gudang tidak ditemukan");
        });
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["warehouses", "warehouse-a"], type: "all" });
    });
});
