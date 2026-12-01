import { beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import { ResponseItemStockCardSchema } from "@erp/shared/warehouse/item-stock/stock/stock.schema";

vi.mock("@/features/warehouse/item-stock/card/card.service", () => ({
    card: vi.fn(),
}));

import * as cardService from "@/features/warehouse/item-stock/card/card.service";
import { itemStockCardQueries } from "@/features/warehouse/item-stock/card/card.queries";
import { ITEM_STOCK_QUERY_ROOT, itemStockQueries } from "@/features/warehouse/item-stock/stock/stock.queries";

const ITEM_ID = "00000000-0000-4000-8000-000000000001";
const OTHER_ITEM_ID = "00000000-0000-4000-8000-000000000002";
const query = { stock_condition: "GOOD" as const, period_month: "2026-12", period_month_to: "2026-12", page: 1, take: 25 };
const answer = ResponseItemStockCardSchema.parse({
    item: { id: ITEM_ID, sku: "GOR-30", name: "Gor" },
    locations: [],
    location: null,
    stock_condition: "GOOD",
    period_month: "2026-12",
    period_month_to: "2026-12",
    summary: { opening_qty: 0, in_qty: 0, out_qty: 0, closing_qty: 0 },
    items: [],
    total: 0,
    page: 1,
    take: 25,
});

beforeEach(() => {
    vi.mocked(cardService.card).mockReset();
});

describe("item stock card query key", () => {
    it("nests under the item stock root, so an adjust refreshes it with the other reads of the type (FD05)", () => {
        const key = itemStockCardQueries.card("acc-a", "fg", ITEM_ID, query).queryKey;
        expect(key[0]).toBe(ITEM_STOCK_QUERY_ROOT);
        expect(key[2]).toBe("fg");
        expect(key[3]).toBe("card");
    });

    it("isolates the account, the type, the item, and every query field", () => {
        const base = itemStockCardQueries.card("acc-a", "fg", ITEM_ID, query).queryKey;
        const other = (queryKey: readonly unknown[]) => expect(queryKey).not.toEqual(base);
        other(itemStockCardQueries.card("acc-b", "fg", ITEM_ID, query).queryKey);
        other(itemStockCardQueries.card("acc-a", "rm", ITEM_ID, query).queryKey);
        other(itemStockCardQueries.card("acc-a", "fg", OTHER_ITEM_ID, query).queryKey);
        other(itemStockCardQueries.card("acc-a", "fg", ITEM_ID, { ...query, location_slug: "gfg-sby" }).queryKey);
        other(itemStockCardQueries.card("acc-a", "fg", ITEM_ID, { ...query, stock_condition: "HOLD" }).queryKey);
        other(itemStockCardQueries.card("acc-a", "fg", ITEM_ID, { ...query, period_month: "2026-11" }).queryKey);
        other(itemStockCardQueries.card("acc-a", "fg", ITEM_ID, { ...query, period_month_to: "2027-01" }).queryKey);
        other(itemStockCardQueries.card("acc-a", "fg", ITEM_ID, { ...query, page: 2 }).queryKey);
        other(itemStockCardQueries.card("acc-a", "fg", ITEM_ID, { ...query, take: 50 }).queryKey);
    });

    it("keeps the card key apart from the Daftar key", () => {
        const daftar = itemStockQueries.list("acc-a", "fg", { page: 1, take: 25, sortBy: "sku", sortOrder: "asc" }).queryKey;
        expect(itemStockCardQueries.card("acc-a", "fg", ITEM_ID, query).queryKey).not.toEqual(daftar);
    });
});

describe("item stock card query function", () => {
    it("runs the card through the service with the type, the item id, and the query", async () => {
        vi.mocked(cardService.card).mockResolvedValueOnce(answer);
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        await client.query(itemStockCardQueries.card("acc-a", "rm", ITEM_ID, { ...query, location_slug: "gfg-sby" }));
        expect(vi.mocked(cardService.card).mock.calls).toEqual([["rm", ITEM_ID, { ...query, location_slug: "gfg-sby" }]]);
    });
});
