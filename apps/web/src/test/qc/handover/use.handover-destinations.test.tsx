/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook, waitFor } from "@testing-library/react";

vi.mock("@/features/warehouse/warehouse.service", () => ({
    list: vi.fn(async (params: { type?: string }) => ({
        items: params.type === "FINISH_GOODS" ? [{ slug: "wh-fg", name: "Gudang FG" }] : [{ slug: "wh-rm", name: "Gudang RM" }],
        total: 1, page: 1, take: 100, query: params,
    })),
}));

import * as warehouseService from "@/features/warehouse/warehouse.service";
import { useHandoverDestinationOptions } from "@/features/qc/handover/use.handover";
import { setupQueryClient } from "../qc.render";

afterEach(() => {
    cleanup();
    vi.clearAllMocks();
});

describe("useHandoverDestinationOptions", () => {
    it("asks only for STANDARD RM warehouses when a lot is not a paired tester (AC13)", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => useHandoverDestinationOptions({ enabled: true, canReadWarehouse: true, allowFg: false, carried: null }), { wrapper });
        await waitFor(() => expect(result.current.options.map((option) => option.value)).toEqual(["wh-rm"]));
        expect(vi.mocked(warehouseService.list).mock.calls).toEqual([[{ type: "RAW_MATERIAL", stock_role: "STANDARD", take: 100, sortBy: "name", sortOrder: "asc" }]]);
    });

    it("adds the FG warehouses when every lot is a paired tester (AC13)", async () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(() => useHandoverDestinationOptions({ enabled: true, canReadWarehouse: true, allowFg: true, carried: null }), { wrapper });
        await waitFor(() => expect(result.current.options.map((option) => option.value)).toEqual(["wh-rm", "wh-fg"]));
        expect(vi.mocked(warehouseService.list).mock.calls.map(([params]) => params?.type).sort()).toEqual(["FINISH_GOODS", "RAW_MATERIAL"]);
    });

    it("sends no request without the warehouse read key or while disabled, and keeps the carried destination", () => {
        const { wrapper } = setupQueryClient();
        const { result } = renderHook(
            () => useHandoverDestinationOptions({ enabled: true, canReadWarehouse: false, allowFg: false, carried: { slug: "wh-old", name: "Gudang Lama" } }),
            { wrapper },
        );
        expect(result.current.options.map((option) => option.value)).toEqual(["wh-old"]);
        expect(warehouseService.list).not.toHaveBeenCalled();
    });
});
