import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});

import { ApiClientError, apiFetch } from "@/lib/api";
import * as cardService from "@/features/warehouse/item-stock/card/card.service";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => {
    apiFetchMock.mockReset();
});

const ITEM_ID = "00000000-0000-4000-8000-000000000001";
const query = { stock_condition: "GOOD" as const, period_month: "2026-12", period_month_to: "2026-12", page: 1, take: 25 };
const warehouse = { slug: "gfg-sby", name: "Gudang FG Surabaya" };
const movement = {
    id: 7,
    created_at: "2026-12-01T03:15:00.000Z",
    movement_type: "IN",
    reason: "Hitung ulang",
    actor: "gudang@test.local",
    in_qty: 5,
    out_qty: 0,
    balance_qty: 15,
};
const cardBody = {
    item: { id: ITEM_ID, sku: "GOR-30", name: "Gor" },
    locations: [warehouse],
    location: warehouse,
    stock_condition: "GOOD",
    period_month: "2026-12",
    period_month_to: "2026-12",
    summary: { opening_qty: 10, in_qty: 5, out_qty: 0, closing_qty: 15 },
    items: [movement],
    total: 1,
    page: 1,
    take: 25,
};

describe("item stock card service: Kartu Stok read (BR16, BR17)", () => {
    it("GETs the FG card path of the item with the query as search params, one call", async () => {
        apiFetchMock.mockResolvedValueOnce(cardBody as never);
        await cardService.card("fg", ITEM_ID, query);
        expect(apiFetchMock.mock.calls).toStrictEqual([
            [`/warehouse/item-stock/fg/${ITEM_ID}/card`, { searchParams: query }],
        ]);
    });

    it("uses the RM path for the RM type and sends the Warehouse when it is set", async () => {
        apiFetchMock.mockResolvedValueOnce(cardBody as never);
        await cardService.card("rm", ITEM_ID, { ...query, location_slug: "gfg-sby", stock_condition: "HOLD", page: 3, take: 10 });
        expect(apiFetchMock.mock.calls).toStrictEqual([
            [
                `/warehouse/item-stock/rm/${ITEM_ID}/card`,
                { searchParams: { ...query, location_slug: "gfg-sby", stock_condition: "HOLD", page: 3, take: 10 } },
            ],
        ]);
    });

    it("encodes the item id as one path segment", async () => {
        apiFetchMock.mockResolvedValueOnce(cardBody as never);
        await cardService.card("fg", "a/b", query);
        expect(apiFetchMock.mock.calls[0]?.[0]).toBe("/warehouse/item-stock/fg/a%2Fb/card");
    });

    it("parses the answer with the shared schema: the posting time becomes a Date and Saldo awal is kept", async () => {
        apiFetchMock.mockResolvedValueOnce(cardBody as never);
        const result = await cardService.card("fg", ITEM_ID, query);
        expect(result.summary).toStrictEqual({ opening_qty: 10, in_qty: 5, out_qty: 0, closing_qty: 15 });
        expect(result.items[0]?.created_at).toBeInstanceOf(Date);
        expect(result.items[0]?.created_at.toISOString()).toBe("2026-12-01T03:15:00.000Z");
        expect(result.items[0]).toMatchObject({ movement_type: "IN", balance_qty: 15, actor: "gudang@test.local" });
        expect(result.location).toStrictEqual(warehouse);
    });

    it("parses an item with no balance row at any Warehouse: no location, no rows", async () => {
        apiFetchMock.mockResolvedValueOnce({
            ...cardBody,
            locations: [],
            location: null,
            summary: { opening_qty: 0, in_qty: 0, out_qty: 0, closing_qty: 0 },
            items: [],
            total: 0,
        } as never);
        const result = await cardService.card("fg", ITEM_ID, query);
        expect(result.location).toBeNull();
        expect(result.items).toStrictEqual([]);
    });

    it("rejects an answer without the summary", async () => {
        const { summary: _summary, ...withoutSummary } = cardBody;
        apiFetchMock.mockResolvedValueOnce(withoutSummary as never);
        await expect(cardService.card("fg", ITEM_ID, query)).rejects.toThrow();
    });

    it("rethrows an ApiClientError 404 unchanged", async () => {
        const missing = new ApiClientError(404, "Item tidak ditemukan", { code: "STOCK_ITEM_NOT_FOUND" });
        apiFetchMock.mockRejectedValueOnce(missing);
        await expect(cardService.card("fg", ITEM_ID, query)).rejects.toBe(missing);
    });
});
