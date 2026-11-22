/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";

const warehouseServiceMock = vi.hoisted(() => ({
    create: vi.fn(), update: vi.fn(), softDelete: vi.fn(), restore: vi.fn(), clean: vi.fn(), list: vi.fn(), detail: vi.fn(),
}));
vi.mock("@/features/warehouse/warehouse.service", () => warehouseServiceMock);

import * as warehouseService from "@/features/warehouse/warehouse.service";
import { useWarehouseForm } from "@/features/warehouse/use.warehouse";
import { warehouseTransferKeys } from "@/features/warehouse/transfer/transfer.queries";

function makeWrapper() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const store = createStore();
    const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}><JotaiProvider store={store}>{children}</JotaiProvider></QueryClientProvider>;
    return { queryClient, wrapper };
}

afterEach(() => vi.clearAllMocks());

describe("warehouse supply update cache", () => {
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
});
