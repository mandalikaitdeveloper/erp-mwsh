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
        expect(myTasksQueries.count().queryKey).toEqual(["warehouse.my-tasks", "count"]);
    });

    it("does not nest under the transfer or opname key roots (N10)", () => {
        const key = myTasksQueries.count().queryKey;
        expect(key[0]).not.toBe("warehouse.transfer");
        expect(key[0]).not.toBe("warehouse.stock-opname");
    });

    it("fetches the count through the service (BR17)", async () => {
        vi.mocked(myTasksService.count).mockResolvedValueOnce({ transfer: 1, opname: 0 });
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

        const data = await client.query(myTasksQueries.count());

        expect(myTasksService.count).toHaveBeenCalledTimes(1);
        expect(data).toEqual({ transfer: 1, opname: 0 });
    });
});
