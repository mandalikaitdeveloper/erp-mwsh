/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";

const warehouse = (slug: string, name: string) => ({ slug, name });

vi.mock("@/features/warehouse/warehouse.service", () => ({
    list: vi.fn(async () => ({ items: [{ ...warehouse("wh-qc-b", "QC B") }, { ...warehouse("wh-qc-a", "QC A") }], total: 2, page: 1, take: 100 })),
}));
vi.mock("@/features/qc/incoming/incoming.service", () => ({
    list: vi.fn(async () => ({
        items: [
            { qc_warehouse: warehouse("wh-qc-a", "QC A") },
            { qc_warehouse: warehouse("wh-qc-c", "QC C") },
            { qc_warehouse: warehouse("wh-qc-a", "QC A") },
        ],
        total: 3,
        page: 1,
        take: 100,
        query: {},
    })),
}));

import * as warehouseService from "@/features/warehouse/warehouse.service";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import { useQCWarehouseOptions } from "@/features/qc/incoming/use.incoming";
import { setupQueryClient } from "../qc.render";

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("useQCWarehouseOptions", () => {
    it("reads QC_INCOMING warehouses from the warehouse master when the user can read it", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => useQCWarehouseOptions({ enabled: true, canReadWarehouse: true }), { wrapper });

        await waitFor(() => expect(result.current.options).toHaveLength(2));
        expect(warehouseService.list).toHaveBeenCalledWith({ stock_role: "QC_INCOMING", take: 100, sortBy: "name", sortOrder: "asc" });
        expect(incomingService.list).not.toHaveBeenCalled();
        expect(result.current.options).toEqual([
            { value: "wh-qc-b", label: "QC B" },
            { value: "wh-qc-a", label: "QC A" },
        ]);
    });

    it("falls back to the distinct QC warehouses of recent Incoming documents without warehouse:read", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => useQCWarehouseOptions({ enabled: true, canReadWarehouse: false }), { wrapper });

        await waitFor(() => expect(result.current.options).toHaveLength(2));
        expect(incomingService.list).toHaveBeenCalledWith({ take: 100 });
        expect(warehouseService.list).not.toHaveBeenCalled();
        expect(result.current.options).toEqual([
            { value: "wh-qc-a", label: "QC A" },
            { value: "wh-qc-c", label: "QC C" },
        ]);
    });

    it("sends no request while the dialog is closed", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => useQCWarehouseOptions({ enabled: false, canReadWarehouse: true }), { wrapper });

        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(warehouseService.list).not.toHaveBeenCalled();
        expect(incomingService.list).not.toHaveBeenCalled();
        expect(result.current.options).toEqual([]);
        expect(result.current.isLoading).toBe(false);
    });

    describe("error state (CF1-F1)", () => {
        it.each([
            ["the warehouse master", true],
            ["the recent Incoming documents", false],
        ])("reports a failed read of %s and retry reads it again", async (_name, canReadWarehouse) => {
            const failing = canReadWarehouse ? warehouseService.list : incomingService.list;
            vi.mocked(failing).mockRejectedValueOnce(new Error("boom"));
            const { wrapper } = setupQueryClient();
            const { result } = renderHook(() => useQCWarehouseOptions({ enabled: true, canReadWarehouse }), { wrapper });

            await waitFor(() => expect(result.current.isError).toBe(true));
            expect(result.current.options).toEqual([]);
            expect(result.current.emptyMessage).toBeNull();
            expect(failing).toHaveBeenCalledTimes(1);

            act(() => result.current.retry());
            await waitFor(() => expect(result.current.isError).toBe(false));
            expect(failing).toHaveBeenCalledTimes(2);
            await waitFor(() => expect(result.current.options).toHaveLength(2));
        });

        it("is not an error while the dialog is closed", () => {
            const { wrapper } = setupQueryClient();
            const { result } = renderHook(() => useQCWarehouseOptions({ enabled: false, canReadWarehouse: true }), { wrapper });

            expect(result.current.isError).toBe(false);
        });
    });

    describe("emptyMessage", () => {
        const noItems = { items: [], total: 0, page: 1, take: 100 };

        it("is null while the choices load and when choices exist", async () => {
            const { wrapper } = setupQueryClient();
            const { result } = renderHook(() => useQCWarehouseOptions({ enabled: true, canReadWarehouse: true }), { wrapper });

            expect(result.current.isLoading).toBe(true);
            expect(result.current.emptyMessage).toBeNull();
            await waitFor(() => expect(result.current.options).toHaveLength(2));
            expect(result.current.emptyMessage).toBeNull();
        });

        it("asks for a QC_INCOMING warehouse when the master has none", async () => {
            vi.mocked(warehouseService.list).mockResolvedValueOnce(noItems);
            const { wrapper } = setupQueryClient();
            const { result } = renderHook(() => useQCWarehouseOptions({ enabled: true, canReadWarehouse: true }), { wrapper });

            await waitFor(() => expect(result.current.emptyMessage).not.toBeNull());
            expect(result.current.options).toEqual([]);
            expect(result.current.emptyMessage).toContain("QC Incoming");
            expect(result.current.emptyMessage).not.toContain("warehouse:read");
        });

        it("names the missing warehouse:read access when the fallback has no warehouse", async () => {
            vi.mocked(incomingService.list).mockResolvedValueOnce({ ...noItems, query: { page: 1, take: 100, sortBy: "created_at", sortOrder: "desc" } });
            const { wrapper } = setupQueryClient();
            const { result } = renderHook(() => useQCWarehouseOptions({ enabled: true, canReadWarehouse: false }), { wrapper });

            await waitFor(() => expect(result.current.emptyMessage).not.toBeNull());
            expect(result.current.emptyMessage).toContain("warehouse:read");
        });

        it("is null while the dialog is closed", () => {
            const { wrapper } = setupQueryClient();
            const { result } = renderHook(() => useQCWarehouseOptions({ enabled: false, canReadWarehouse: false }), { wrapper });

            expect(result.current.emptyMessage).toBeNull();
        });
    });
});
