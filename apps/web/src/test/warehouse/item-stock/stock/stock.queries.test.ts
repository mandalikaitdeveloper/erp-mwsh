import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";

vi.mock("@/features/warehouse/item-stock/stock/stock.service", () => ({
    list: vi.fn(),
    summary: vi.fn(),
    locations: vi.fn(),
}));

import * as stockService from "@/features/warehouse/item-stock/stock/stock.service";
import { itemStockQueries, ITEM_STOCK_QUERY_ROOT } from "@/features/warehouse/item-stock/stock/stock.queries";

const query = { page: 1, take: 25, sortBy: "sku" as const, sortOrder: "asc" as const };

beforeEach(() => {
    vi.mocked(stockService.list).mockReset();
});

describe("item stock query keys", () => {
    it("nests every list key under the one root", () => {
        const key = itemStockQueries.list("acc-a", "fg", query).queryKey;
        expect(key[0]).toBe(ITEM_STOCK_QUERY_ROOT);
    });

    it("isolates the account, the type, and every filter", () => {
        const base = itemStockQueries.list("acc-a", "fg", query).queryKey;
        expect(itemStockQueries.list("acc-b", "fg", query).queryKey).not.toEqual(base);
        expect(itemStockQueries.list("acc-a", "rm", query).queryKey).not.toEqual(base);
        expect(itemStockQueries.list("acc-a", "fg", { ...query, page: 2 }).queryKey).not.toEqual(base);
        expect(itemStockQueries.list("acc-a", "fg", { ...query, location_slug: "gfg-sby" }).queryKey).not.toEqual(base);
        expect(itemStockQueries.list("acc-a", "fg", { ...query, stock_condition: "REJECT" }).queryKey).not.toEqual(base);
        expect(itemStockQueries.list("acc-a", "fg", { ...query, period_month: "2026-10" }).queryKey).not.toEqual(base);
    });

    it("keeps the Ringkasan and the Warehouse lookup apart from Daftar", () => {
        const daftar = itemStockQueries.list("acc-a", "fg", query).queryKey;
        const summary = itemStockQueries.summary("acc-a", "fg", query).queryKey;
        const locations = itemStockQueries.locations("acc-a", "fg").queryKey;
        expect(summary).not.toEqual(daftar);
        expect(locations).not.toEqual(daftar);
        expect(locations).not.toEqual(summary);
    });

    it("runs the list through the service with the type and the query", async () => {
        vi.mocked(stockService.list).mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, locations: [], period_month: "2026-11" });
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await client.fetchQuery(itemStockQueries.list("acc-a", "rm", { ...query, location_slug: "gfg-sby" }));
        expect(stockService.list).toHaveBeenCalledWith("rm", { ...query, location_slug: "gfg-sby" });
    });
});
