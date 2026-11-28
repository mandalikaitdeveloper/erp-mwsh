import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({
    apiFetch: vi.fn(),
}));

import { apiFetch } from "@/lib/api";
import * as outletSupplyService from "@/features/warehouse/outlet-supply/outlet-supply.service";

const apiFetchMock = vi.mocked(apiFetch);

afterEach(() => {
    apiFetchMock.mockReset();
});

describe("outletSupplyService.listOutletOptions", () => {
    it("reads the Outlet options through the Outlet list with take 500 and no other call", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 500 } as never);

        await outletSupplyService.listOutletOptions();

        expect(apiFetchMock.mock.calls).toEqual([["/outlet", { searchParams: { take: 500 } }]]);
    });
});

describe("outletSupplyService.saveOutletSupplies", () => {
    it("PUTs the full next Outlet set to the Warehouse outlet-supplies route, one call", async () => {
        apiFetchMock.mockResolvedValueOnce({ slug: "gfg-sby" } as never);

        await outletSupplyService.saveOutletSupplies("gfg-sby", { outlet_slugs: ["outlet-1", "outlet-2"] });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/warehouse/gfg-sby/outlet-supplies", { method: "PUT", json: { outlet_slugs: ["outlet-1", "outlet-2"] } }],
        ]);
    });
});
