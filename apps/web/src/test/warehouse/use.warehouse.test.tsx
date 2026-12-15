/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Provider as JotaiProvider } from "jotai";
import { createStore } from "jotai/vanilla";

const warehouseServiceMock = vi.hoisted(() => ({
    create: vi.fn(), update: vi.fn(), softDelete: vi.fn(), restore: vi.fn(), clean: vi.fn(), list: vi.fn(), detail: vi.fn(), setMain: vi.fn(),
}));
vi.mock("@/features/warehouse/warehouse.service", () => warehouseServiceMock);

// The URL search of the list route; each case sets it before it renders the table state.
const routerState = vi.hoisted(() => ({ search: {} as Record<string, unknown> }));
vi.mock("@tanstack/react-router", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@tanstack/react-router")>();
    return {
        ...actual,
        useSearch: () => routerState.search,
        useNavigate: () => vi.fn(),
    };
});

import * as warehouseService from "@/features/warehouse/warehouse.service";
import { parseWarehouseListSearch, useActionSetWarehouseMain, useWarehouseActions, useWarehouseForm, useWarehouseSupplyOptions, useWarehouseTableState } from "@/features/warehouse/use.warehouse";
import { purchaseTrackingKeys } from "@/features/purchase/tracking/tracking.queries";
import { qcIncomingKeys } from "@/features/qc/incoming/incoming.queries";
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

    it("invalidates detail after a 404 and uses the supply success copy", async () => {
        const { queryClient, store, wrapper } = makeWrapper();
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        vi.mocked(warehouseService.update).mockResolvedValue({ slug: "warehouse-a" } as never);
        const { result } = renderHook(() => useWarehouseForm(), { wrapper });
        await act(async () => result.current.update.mutateAsync({
            slug: "warehouse-a",
            body: { supplies_to_warehouse_slugs: ["warehouse-b"] },
            successMessage: "Gudang yang dipasok disimpan.",
        }));
        expect(store.get(notificationAtom).message).toBe("Gudang yang dipasok disimpan.");

        invalidate.mockClear();
        vi.mocked(warehouseService.update).mockRejectedValue(new ApiClientError(404, "Gudang tidak ditemukan", { code: "NOT_FOUND", message: "Gudang tidak ditemukan" }));
        await act(async () => {
            await expect(result.current.update.mutateAsync({ slug: "warehouse-a", body: { supplies_to_warehouse_slugs: [] } })).rejects.toThrow("Gudang tidak ditemukan");
        });
        expect(invalidate).toHaveBeenCalledWith({ queryKey: ["warehouses", "warehouse-a"], type: "all" });
    });
});

describe("useActionSetWarehouseMain (supply BR10, AC16)", () => {
    it("posts the move and invalidates the Warehouse caches and both destination option queries", async () => {
        vi.mocked(warehouseService.setMain).mockResolvedValue({ slug: "gudang-rm", main_kind: "RAW_MATERIAL" } as never);
        const { queryClient, wrapper } = makeWrapper();
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useActionSetWarehouseMain(), { wrapper });

        await act(async () => {
            await result.current.mutateAsync({ slug: "gudang-rm", body: { main_kind: "RAW_MATERIAL" } });
        });

        expect(warehouseService.setMain).toHaveBeenCalledWith("gudang-rm", { main_kind: "RAW_MATERIAL" });
        const keys = invalidate.mock.calls.map(([filters]) => filters?.queryKey);
        // The root key covers the list and every detail, so the old holder refreshes too.
        expect(keys).toContainEqual(["warehouses"]);
        expect(keys).toContainEqual(purchaseTrackingKeys.destinationWarehouses());
        expect(keys).toContainEqual(qcIncomingKeys.destinationWarehouses());
    });

    it("keeps the error for the caller and still refreshes the Warehouse caches on 409 CONFLICT", async () => {
        vi.mocked(warehouseService.setMain).mockRejectedValue(new ApiClientError(409, "Konflik", { code: "CONFLICT", message: "Konflik" }));
        const { queryClient, wrapper } = makeWrapper();
        const invalidate = vi.spyOn(queryClient, "invalidateQueries");
        const { result } = renderHook(() => useActionSetWarehouseMain(), { wrapper });

        await act(async () => {
            await expect(result.current.mutateAsync({ slug: "gudang-rm", body: { main_kind: "RAW_MATERIAL" } })).rejects.toMatchObject({ status: 409 });
        });
        expect(invalidate.mock.calls.map(([filters]) => filters?.queryKey)).toContainEqual(["warehouses"]);
    });
});

describe("warehouse list default sort (AC1, BR1)", () => {
    it("AC1: sorts Daftar Gudang by name A–Z when the URL has no sort", () => {
        routerState.search = {};
        const { result } = renderHook(() => useWarehouseTableState());
        expect(result.current.queryParams).toMatchObject({ sortBy: "name", sortOrder: "asc" });
    });

    it("AC1: keeps a sort that the URL holds", () => {
        routerState.search = { sortBy: "created_at", sortOrder: "desc" };
        const { result } = renderHook(() => useWarehouseTableState());
        expect(result.current.queryParams).toMatchObject({ sortBy: "created_at", sortOrder: "desc" });
    });

    it("AC1: the route search parser fills name A–Z and keeps a sort from the URL", () => {
        expect(parseWarehouseListSearch({})).toMatchObject({ sortBy: "name", sortOrder: "asc" });
        expect(parseWarehouseListSearch({ sortBy: "updated_at", sortOrder: "desc" })).toMatchObject({ sortBy: "updated_at", sortOrder: "desc" });
    });
});

describe("warehouse clean result toast (AC83, BR48)", () => {
    it.each([
        [{ deleted: 1, skipped: 1 }, "1 gudang dihapus permanen. 1 gudang tetap di Sampah karena punya riwayat stok item."],
        [{ deleted: 1, skipped: 0 }, "1 gudang dihapus permanen"],
        [{ deleted: 0, skipped: 2 }, "Tidak ada gudang yang dihapus. 2 gudang tetap di Sampah karena punya riwayat stok item."],
    ])("AC83: the toast of the answer %o reads the kept count", async (answer, message) => {
        vi.mocked(warehouseService.clean).mockResolvedValue(answer);
        const { wrapper, store } = makeWrapper();
        const { result } = renderHook(() => useWarehouseActions(), { wrapper });

        await act(async () => {
            await result.current.clean.mutateAsync();
        });

        expect(warehouseService.clean).toHaveBeenCalledTimes(1);
        expect(store.get(notificationAtom).message).toBe(message);
    });
});
