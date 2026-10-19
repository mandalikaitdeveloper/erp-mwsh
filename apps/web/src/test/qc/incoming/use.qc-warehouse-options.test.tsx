/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook, waitFor } from "@testing-library/react";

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
});
