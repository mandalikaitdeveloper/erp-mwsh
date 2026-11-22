/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";

vi.mock("@/features/purchase/tracking/tracking.service", () => ({
    qcWarehouses: vi.fn(async () => [
        { slug: "wh-qc-b", name: "QC B" },
        { slug: "wh-qc-a", name: "QC A" },
    ]),
}));
vi.mock("@/features/warehouse/warehouse.service", () => ({ list: vi.fn() }));
vi.mock("@/features/qc/incoming/incoming.service", () => ({ list: vi.fn() }));

import * as trackingService from "@/features/purchase/tracking/tracking.service";
import * as warehouseService from "@/features/warehouse/warehouse.service";
import * as incomingService from "@/features/qc/incoming/incoming.service";
import { useQCWarehouseOptions } from "@/features/qc/incoming/use.incoming";
import { setupQueryClient } from "../qc.render";

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("useQCWarehouseOptions", () => {
    it("reads the QC warehouse lookup of Tandai Tiba and never the warehouse master or Incoming list (BR17, AC22)", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => useQCWarehouseOptions({ enabled: true }), { wrapper });

        await waitFor(() => expect(result.current.options).toHaveLength(2));
        expect(vi.mocked(trackingService.qcWarehouses).mock.calls).toEqual([[]]);
        expect(warehouseService.list).not.toHaveBeenCalled();
        expect(incomingService.list).not.toHaveBeenCalled();
        expect(result.current.options).toEqual([
            { value: "wh-qc-b", label: "QC B" },
            { value: "wh-qc-a", label: "QC A" },
        ]);
    });

    it("sends no request while the dialog is closed", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => useQCWarehouseOptions({ enabled: false }), { wrapper });

        await new Promise((resolve) => setTimeout(resolve, 20));
        expect(trackingService.qcWarehouses).not.toHaveBeenCalled();
        expect(result.current.options).toEqual([]);
        expect(result.current.isLoading).toBe(false);
    });

    describe("error state (CF1-F1)", () => {
        it("reports a failed read and retry reads it again", async () => {
            vi.mocked(trackingService.qcWarehouses).mockRejectedValueOnce(new Error("boom"));
            const { wrapper } = setupQueryClient();
            const { result } = renderHook(() => useQCWarehouseOptions({ enabled: true }), { wrapper });

            await waitFor(() => expect(result.current.isError).toBe(true));
            expect(result.current.options).toEqual([]);
            expect(result.current.emptyMessage).toBeNull();
            expect(trackingService.qcWarehouses).toHaveBeenCalledTimes(1);

            act(() => result.current.retry());
            await waitFor(() => expect(result.current.isError).toBe(false));
            expect(trackingService.qcWarehouses).toHaveBeenCalledTimes(2);
            await waitFor(() => expect(result.current.options).toHaveLength(2));
        });

        it("is not an error while the dialog is closed", () => {
            const { wrapper } = setupQueryClient();
            const { result } = renderHook(() => useQCWarehouseOptions({ enabled: false }), { wrapper });

            expect(result.current.isError).toBe(false);
        });
    });

    describe("emptyMessage", () => {
        it("is null while the choices load and when choices exist", async () => {
            const { wrapper } = setupQueryClient();
            const { result } = renderHook(() => useQCWarehouseOptions({ enabled: true }), { wrapper });

            expect(result.current.isLoading).toBe(true);
            expect(result.current.emptyMessage).toBeNull();
            await waitFor(() => expect(result.current.options).toHaveLength(2));
            expect(result.current.emptyMessage).toBeNull();
        });

        it("asks for a QC_INCOMING warehouse when the lookup has none, without naming a Warehouse key", async () => {
            vi.mocked(trackingService.qcWarehouses).mockResolvedValueOnce([]);
            const { wrapper } = setupQueryClient();
            const { result } = renderHook(() => useQCWarehouseOptions({ enabled: true }), { wrapper });

            await waitFor(() => expect(result.current.emptyMessage).not.toBeNull());
            expect(result.current.options).toEqual([]);
            expect(result.current.emptyMessage).toContain("QC Incoming");
            expect(result.current.emptyMessage).not.toContain("warehouse:read");
        });

        it("is null while the dialog is closed", () => {
            const { wrapper } = setupQueryClient();
            const { result } = renderHook(() => useQCWarehouseOptions({ enabled: false }), { wrapper });

            expect(result.current.emptyMessage).toBeNull();
        });
    });
});
