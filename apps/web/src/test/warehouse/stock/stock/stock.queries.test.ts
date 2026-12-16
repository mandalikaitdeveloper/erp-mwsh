import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";

vi.mock("@/features/warehouse/stock/stock/stock.service", () => ({
    list: vi.fn(),
    summary: vi.fn(),
    locations: vi.fn(),
}));

import * as stockService from "@/features/warehouse/stock/stock/stock.service";
import { itemStockQueries, ITEM_STOCK_QUERY_ROOT } from "@/features/warehouse/stock/stock/stock.queries";

const query = { page: 1, take: 25, sortBy: "sku" as const, sortOrder: "asc" as const };
const summaryQuery = { page: 1, take: 25, sortBy: "sku" as const, sortOrder: "asc" as const, period_month: "2026-11", period_month_to: "2026-12" };
const listAnswer = { items: [], total: 0, page: 1, take: 25, locations: [] };
const summaryAnswer = { items: [], total: 0, page: 1, take: 25, period_month: "2026-11", period_month_to: "2026-12" };

beforeEach(() => {
    vi.mocked(stockService.list).mockReset();
    vi.mocked(stockService.summary).mockReset();
    vi.mocked(stockService.locations).mockReset();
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
    });

    it("has no month in the Daftar key: the Daftar reads the live balance (BR5)", () => {
        expect(JSON.stringify(itemStockQueries.list("acc-a", "fg", query).queryKey)).not.toContain("period_month");
    });

    it("keeps the Ringkasan and the Warehouse lookup apart from Daftar", () => {
        const daftar = itemStockQueries.list("acc-a", "fg", query).queryKey;
        const summary = itemStockQueries.summary("acc-a", "fg", summaryQuery).queryKey;
        const locations = itemStockQueries.locations("acc-a", "fg").queryKey;
        expect(summary).not.toEqual(daftar);
        expect(locations).not.toEqual(daftar);
        expect(locations).not.toEqual(summary);
    });

    it("nests the Ringkasan and the Warehouse lookup under the one root", () => {
        expect(itemStockQueries.summary("acc-a", "fg", summaryQuery).queryKey[0]).toBe(ITEM_STOCK_QUERY_ROOT);
        expect(itemStockQueries.locations("acc-a", "fg").queryKey[0]).toBe(ITEM_STOCK_QUERY_ROOT);
    });

    it("isolates the account, the type, and every month of the Ringkasan key", () => {
        const base = itemStockQueries.summary("acc-a", "fg", summaryQuery).queryKey;
        expect(itemStockQueries.summary("acc-b", "fg", summaryQuery).queryKey).not.toEqual(base);
        expect(itemStockQueries.summary("acc-a", "rm", summaryQuery).queryKey).not.toEqual(base);
        expect(itemStockQueries.summary("acc-a", "fg", { ...summaryQuery, period_month_to: "2027-01" }).queryKey).not.toEqual(base);
    });

    it("isolates the account and the type of the Warehouse lookup key", () => {
        const base = itemStockQueries.locations("acc-a", "fg").queryKey;
        expect(itemStockQueries.locations("acc-b", "fg").queryKey).not.toEqual(base);
        expect(itemStockQueries.locations("acc-a", "rm").queryKey).not.toEqual(base);
    });
});

describe("item stock query functions", () => {
    it("runs the list through the service with the type and the query", async () => {
        vi.mocked(stockService.list).mockResolvedValueOnce(listAnswer);
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await client.query(itemStockQueries.list("acc-a", "rm", { ...query, location_slug: "gfg-sby" }));
        expect(vi.mocked(stockService.list).mock.calls).toEqual([["rm", { ...query, location_slug: "gfg-sby" }]]);
    });

    it("runs the Ringkasan through the service with the type and the query", async () => {
        vi.mocked(stockService.summary).mockResolvedValueOnce(summaryAnswer);
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await client.query(itemStockQueries.summary("acc-a", "rm", summaryQuery));
        expect(vi.mocked(stockService.summary).mock.calls).toEqual([["rm", summaryQuery]]);
        expect(vi.mocked(stockService.list).mock.calls).toEqual([]);
    });

    it("keeps the disposal Warehouse lookup apart from the default lookup and sends the purpose", async () => {
        const plain = itemStockQueries.locations("acc-a", "fg").queryKey;
        const disposal = itemStockQueries.locations("acc-a", "fg", "disposal").queryKey;
        expect(disposal).not.toEqual(plain);
        // The reader of the stock keys skips key[3] "locations"; the purpose key keeps that position.
        expect(disposal.slice(0, 4)).toEqual(plain);
        vi.mocked(stockService.locations).mockResolvedValueOnce({ locations: [] });
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await client.query(itemStockQueries.locations("acc-a", "rm", "disposal"));
        expect(vi.mocked(stockService.locations).mock.calls).toEqual([["rm", "disposal"]]);
    });

    it("runs the Warehouse lookup through the service with the type only", async () => {
        vi.mocked(stockService.locations).mockResolvedValueOnce({ locations: [] });
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await client.query(itemStockQueries.locations("acc-a", "fg"));
        expect(vi.mocked(stockService.locations).mock.calls).toEqual([["fg"]]);
    });
});
