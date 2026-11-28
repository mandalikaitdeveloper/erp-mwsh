import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/warehouse/my-tasks/my-tasks.service", () => ({
    count: vi.fn(),
}));

import * as myTasksService from "@/features/warehouse/my-tasks/my-tasks.service";
import { myTasksQueries, warehouseMyTasksKeys } from "@/features/warehouse/my-tasks/my-tasks.queries";

afterEach(() => {
    vi.clearAllMocks();
});

describe("warehouse my-tasks query factory (N10)", () => {
    it("keeps the count under its own root key warehouse.my-tasks", () => {
        expect(warehouseMyTasksKeys.all).toEqual(["warehouse.my-tasks"]);
        expect(myTasksQueries.count("/warehouse").queryKey).toEqual(["warehouse.my-tasks", "count", "/warehouse"]);
    });

    it("puts the route pathname into the key, so each page has its own count entry (A3)", () => {
        expect(myTasksQueries.count("/warehouse/stock-opname").queryKey).toEqual([
            "warehouse.my-tasks",
            "count",
            "/warehouse/stock-opname",
        ]);
        expect(myTasksQueries.count("/warehouse").queryKey).not.toEqual(
            myTasksQueries.count("/warehouse/stock-opname").queryKey,
        );
    });

    it("does not nest under the transfer or opname key roots (N10)", () => {
        const key = myTasksQueries.count("/warehouse").queryKey;
        expect(key[0]).not.toBe("warehouse.transfer");
        expect(key[0]).not.toBe("warehouse.stock-opname");
    });

    it("fetches the count through the service with no parameter (BR17)", async () => {
        vi.mocked(myTasksService.count).mockResolvedValueOnce({ transfer: 1, opname: 0 });
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

        const data = await client.query(myTasksQueries.count("/warehouse"));

        expect(myTasksService.count).toHaveBeenCalledTimes(1);
        expect(myTasksService.count).toHaveBeenCalledWith();
        expect(data).toEqual({ transfer: 1, opname: 0 });
    });
});
