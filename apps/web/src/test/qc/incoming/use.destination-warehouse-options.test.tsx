/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";

vi.mock("@/features/purchase/tracking/tracking.service", () => ({
    destinationWarehouses: vi.fn(async () => [
        { slug: "rm-b", name: "Gudang RM B", kind: "RM" },
        { slug: "fg-a", name: "Gudang FG A", kind: "FG" },
        { slug: "rm-a", name: "Gudang RM A", kind: "RM" },
    ]),
}));
vi.mock("@/features/warehouse/warehouse.service", () => ({ list: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming.service", () => ({ list: vi.fn() }));

import * as trackingService from "@/features/purchase/tracking/tracking.service";
import * as warehouseService from "@/features/warehouse/warehouse.service";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import { useDestinationWarehouseOptions } from "@/features/qc/incoming/use.incoming";
import { setupQueryClient } from "../qc.render";

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("useDestinationWarehouseOptions", () => {
    it("AC29: offers only the RM warehouses as destination options, in the lookup order, and no QC warehouse", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => useDestinationWarehouseOptions({ enabled: true }), { wrapper });

        await waitFor(() => expect(result.current.options).toHaveLength(2));
        expect(result.current.options).toEqual([
            { value: "rm-b", label: "Gudang RM B" },
            { value: "rm-a", label: "Gudang RM A" },
        ]);
    });

    it("AC30: offers the FG warehouses apart, for a Kertas Tester item override (BR13)", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => useDestinationWarehouseOptions({ enabled: true }), { wrapper });

        await waitFor(() => expect(result.current.finishGoodsOptions).toHaveLength(1));
        expect(result.current.finishGoodsOptions).toEqual([{ value: "fg-a", label: "Gudang FG A" }]);
    });

    it("reads the destination lookup and never the warehouse master or Incoming list", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => useDestinationWarehouseOptions({ enabled: true }), { wrapper });

        await waitFor(() => expect(result.current.options).toHaveLength(2));
        expect(vi.mocked(trackingService.destinationWarehouses).mock.calls).toEqual([[]]);
        expect(warehouseService.list).not.toHaveBeenCalled();
        expect(incomingService.list).not.toHaveBeenCalled();
    });

    it("sends no request while the dialog is closed", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => useDestinationWarehouseOptions({ enabled: false }), { wrapper });

        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(trackingService.destinationWarehouses).not.toHaveBeenCalled();
        expect(result.current.options).toEqual([]);
        expect(result.current.isLoading).toBe(false);
    });

    describe("error state (CF1-F1)", () => {
        it("reports a failed read and retry reads it again", async () => {
            vi.mocked(trackingService.destinationWarehouses).mockRejectedValueOnce(new Error("boom"));
            const { wrapper } = setupQueryClient();
            const { result } = renderHook(() => useDestinationWarehouseOptions({ enabled: true }), { wrapper });

            await waitFor(() => expect(result.current.isError).toBe(true));
            expect(result.current.options).toEqual([]);
            expect(result.current.emptyMessage).toBeNull();
            expect(trackingService.destinationWarehouses).toHaveBeenCalledTimes(1);

            act(() => result.current.retry());
            await waitFor(() => expect(result.current.isError).toBe(false));
            expect(trackingService.destinationWarehouses).toHaveBeenCalledTimes(2);
            await waitFor(() => expect(result.current.options).toHaveLength(2));
        });

        it("is not an error while the dialog is closed", () => {
            const { wrapper } = setupQueryClient();
            const { result } = renderHook(() => useDestinationWarehouseOptions({ enabled: false }), { wrapper });

            expect(result.current.isError).toBe(false);
        });
    });

    describe("emptyMessage", () => {
        it("is null while the choices load and when choices exist", async () => {
            const { wrapper } = setupQueryClient();
            const { result } = renderHook(() => useDestinationWarehouseOptions({ enabled: true }), { wrapper });

            expect(result.current.isLoading).toBe(true);
            expect(result.current.emptyMessage).toBeNull();
            await waitFor(() => expect(result.current.options).toHaveLength(2));
            expect(result.current.emptyMessage).toBeNull();
        });

        it("AC29: asks for an active RM warehouse when the lookup has none, even if FG warehouses exist", async () => {
            vi.mocked(trackingService.destinationWarehouses).mockResolvedValueOnce([{ slug: "fg-a", name: "Gudang FG A", kind: "FG" }]);
            const { wrapper } = setupQueryClient();
            const { result } = renderHook(() => useDestinationWarehouseOptions({ enabled: true }), { wrapper });

            await waitFor(() => expect(result.current.emptyMessage).not.toBeNull());
            expect(result.current.options).toEqual([]);
            expect(result.current.emptyMessage).toContain("gudang RM");
            expect(result.current.emptyMessage).not.toContain("QC");
        });

        it("is null while the dialog is closed", () => {
            const { wrapper } = setupQueryClient();
            const { result } = renderHook(() => useDestinationWarehouseOptions({ enabled: false }), { wrapper });

            expect(result.current.emptyMessage).toBeNull();
        });
    });
});
