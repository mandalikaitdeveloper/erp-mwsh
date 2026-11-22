import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiClientError } from "@/lib/api";
import * as stockService from "@/features/warehouse/stock/stock.service";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => apiFetchMock.mockReset());

const query = { include_zero: false, page: 1, take: 25, sortBy: "code" as const, sortOrder: "asc" as const };

const body = {
    warehouse: { slug: "pusat-sby", name: "Pusat SBY", type: ["FINISH_GOODS"] },
    item_type: "FG",
    period_month: "2026-11",
    totals: { total_good: 10, total_hold: null, total_reject: 1 },
    items: [{ code: "FG-1", name: "Parfum", good_qty: 10, hold_qty: null, reject_qty: 1, total_qty: 11, updated_at: "2026-11-20T03:00:00.000Z" }],
    total: 1,
    page: 1,
    take: 25,
};

describe("warehouse stock service", () => {
    it("GETs /warehouse/:slug/stock with the exact query fields", async () => {
        apiFetchMock.mockResolvedValueOnce(body as never);
        await stockService.list("pusat-sby", { ...query, item_type: "FG", period_month: "2026-11", search: "parfum", include_zero: true });
        expect(apiFetchMock.mock.calls).toEqual([
            [
                "/warehouse/pusat-sby/stock",
                {
                    searchParams: {
                        item_type: "FG",
                        period_month: "2026-11",
                        search: "parfum",
                        include_zero: true,
                        page: 1,
                        take: 25,
                        sortBy: "code",
                        sortOrder: "asc",
                    },
                },
            ],
        ]);
    });

    it("encodes the slug", async () => {
        apiFetchMock.mockResolvedValueOnce(body as never);
        await stockService.list("a b/c", query);
        expect(apiFetchMock.mock.calls[0]?.[0]).toBe("/warehouse/a%20b%2Fc/stock");
    });

    it("parses the response and turns updated_at into a Date", async () => {
        apiFetchMock.mockResolvedValueOnce(body as never);
        const result = await stockService.list("pusat-sby", query);
        expect(result.items[0]?.updated_at).toBeInstanceOf(Date);
        expect(result.totals.total_hold).toBeNull();
    });

    it("rejects an invalid body with 502", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [{ code: "x" }] } as never);
        const error = await stockService.list("pusat-sby", query).catch((e: unknown) => e);
        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 502 });
    });

    it("lets an API error bubble", async () => {
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(429, "Terlalu banyak permintaan"));
        await expect(stockService.list("pusat-sby", query)).rejects.toMatchObject({ status: 429 });
    });
});
