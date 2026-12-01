import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiClientError } from "@/lib/api";
import * as tabService from "@/features/warehouse/item-stock/tab/tab.service";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => apiFetchMock.mockReset());

const query = { include_zero: false, page: 1, take: 25, sortBy: "sku" as const, sortOrder: "asc" as const };
const body = {
    warehouse: { slug: "pusat-sby", name: "Pusat SBY" },
    totals: { total_good: 10, total_hold: 0, total_reject: 0 },
    items: [
        {
            item_id: "00000000-0000-4000-8000-000000000001",
            sku: "GOR-30",
            name: "Gor 30",
            item_type: "FG",
            good_qty: 10,
            hold_qty: 0,
            reject_qty: 0,
            total_qty: 10,
            updated_at: "2026-11-20T03:00:00.000Z",
        },
    ],
    total: 1,
    page: 1,
    take: 25,
};

describe("item stock tab service", () => {
    it("GETs /warehouse/:slug/item-stock with the exact query fields and no month (BR5)", async () => {
        apiFetchMock.mockResolvedValueOnce(body as never);
        await tabService.list("pusat-sby", { ...query, item_type: "RM", search: "fo", include_zero: true });
        expect(apiFetchMock.mock.calls).toStrictEqual([
            [
                "/warehouse/pusat-sby/item-stock",
                {
                    searchParams: {
                        item_type: "RM",
                        search: "fo",
                        include_zero: true,
                        page: 1,
                        take: 25,
                        sortBy: "sku",
                        sortOrder: "asc",
                    },
                },
            ],
        ]);
    });

    it("omits item_type when both types show", async () => {
        apiFetchMock.mockResolvedValueOnce(body as never);
        await tabService.list("pusat-sby", query);
        expect(apiFetchMock.mock.calls[0]).toStrictEqual(["/warehouse/pusat-sby/item-stock", { searchParams: query }]);
    });

    it("encodes the slug", async () => {
        apiFetchMock.mockResolvedValueOnce(body as never);
        await tabService.list("a b/c", query);
        expect(apiFetchMock.mock.calls[0]?.[0]).toBe("/warehouse/a%20b%2Fc/item-stock");
    });

    it("parses the response and turns updated_at into a Date", async () => {
        apiFetchMock.mockResolvedValueOnce(body as never);
        const result = await tabService.list("pusat-sby", query);
        expect(result.items[0]?.updated_at).toBeInstanceOf(Date);
        expect(result.totals.total_good).toBe(10);
    });

    it("keeps the item id of each row for the Kartu Stok link and answers without a month", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...body, period_month: "2026-11" } as never);
        const result = await tabService.list("pusat-sby", query);
        expect(result.items[0]?.item_id).toBe("00000000-0000-4000-8000-000000000001");
        expect(result).not.toHaveProperty("period_month");
    });

    it("lets an API error bubble with its status", async () => {
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(404, "Gudang tidak ditemukan"));
        await expect(tabService.list("pusat-sby", query)).rejects.toMatchObject({ status: 404 });
    });
});
