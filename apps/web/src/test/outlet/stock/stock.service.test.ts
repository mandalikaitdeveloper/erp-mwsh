import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiClientError } from "@/lib/api";
import * as stockService from "@/features/outlet/stock/stock.service";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => apiFetchMock.mockReset());

describe("outlet stock service", () => {
    it("GETs /outlet/stock with every query field", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 2, take: 25 } as never);
        await stockService.list({ search: "kuta", type: "RETAIL", period_month: "2026-10", page: 2, take: 25, sortBy: "total_qty", sortOrder: "desc" });
        expect(apiFetchMock).toHaveBeenCalledWith("/outlet/stock", {
            searchParams: { search: "kuta", type: "RETAIL", period_month: "2026-10", page: 2, take: 25, sortBy: "total_qty", sortOrder: "desc" },
        });
    });

    it("GETs /outlet/stock/:slug with an encoded slug and include_zero", async () => {
        apiFetchMock.mockResolvedValueOnce({
            outlet: { slug: "toko a", code: "A", name: "A", type: "RETAIL" }, period_month: "2026-10",
            summary: {
                sku_count: 0,
                total_qty: 0,
                good_qty: 0,
                reject_qty: 0,
                physical_qty: 0,
                available_qty: 0,
                last_updated_at: null,
            },
            items: [], total: 0, page: 1, take: 25,
        } as never);
        await stockService.detail("toko a", { include_zero: true, page: 1, take: 25, sortBy: "code", sortOrder: "asc" });
        expect(apiFetchMock).toHaveBeenCalledWith("/outlet/stock/toko%20a", {
            searchParams: { search: undefined, period_month: undefined, include_zero: true, page: 1, take: 25, sortBy: "code", sortOrder: "asc" },
        });
    });

    it("parses dates and rejects an invalid body with 502", async () => {
        apiFetchMock.mockResolvedValueOnce({
            items: [{
                slug: "a",
                code: "A",
                name: "A",
                type: "RETAIL",
                sku_count: 1,
                total_qty: 2,
                good_qty: 2,
                reject_qty: 0,
                physical_qty: 2,
                available_qty: 2,
                last_updated_at: "2026-10-12T03:00:00.000Z",
            }],
            total: 1, page: 1, take: 25,
        } as never);
        const ok = await stockService.list({ page: 1, take: 25, sortBy: "code", sortOrder: "asc" });
        expect(ok.items[0]?.last_updated_at).toBeInstanceOf(Date);
        apiFetchMock.mockResolvedValueOnce({ items: [{ slug: "a" }], total: 1, page: 1, take: 25 } as never);
        await expect(stockService.list({ page: 1, take: 25, sortBy: "code", sortOrder: "asc" })).rejects.toMatchObject({ status: 502 });
        apiFetchMock.mockResolvedValueOnce({ outlet: null } as never);
        await expect(stockService.detail("x", { include_zero: false, page: 1, take: 25, sortBy: "code", sortOrder: "asc" })).rejects.toMatchObject({ status: 502 });
    });

    it("parses aggregate balances above the 1,000,000,000 command cap", async () => {
        const big = { total_qty: 1_200_000_000, good_qty: 1_200_000_000, reject_qty: 0, physical_qty: 1_200_000_000, available_qty: 1_200_000_000 };
        apiFetchMock.mockResolvedValueOnce({
            items: [{ slug: "a", code: "A", name: "A", type: "RETAIL", sku_count: 2, ...big, last_updated_at: null }],
            total: 1, page: 1, take: 25,
        } as never);
        const listed = await stockService.list({ page: 1, take: 25, sortBy: "code", sortOrder: "asc" });
        expect(listed.items[0]?.physical_qty).toBe(1_200_000_000);
        apiFetchMock.mockResolvedValueOnce({
            outlet: { slug: "a", code: "A", name: "A", type: "RETAIL" }, period_month: "2026-10",
            summary: { sku_count: 2, ...big, last_updated_at: null },
            items: [], total: 2, page: 1, take: 25,
        } as never);
        const detailed = await stockService.detail("a", { include_zero: false, page: 1, take: 25, sortBy: "code", sortOrder: "asc" });
        expect(detailed.summary.available_qty).toBe(1_200_000_000);
    });

    it("parses a negative GOOD balance from a stock document instead of answering 502 (BR19)", async () => {
        const negative = { total_qty: -1, good_qty: -1, reject_qty: 0, physical_qty: -1, available_qty: -1 };
        apiFetchMock.mockResolvedValueOnce({
            outlet: { slug: "a", code: "A", name: "A", type: "RETAIL" }, period_month: "2026-11",
            summary: { sku_count: 0, ...negative, last_updated_at: null },
            items: [{ fg_slug: "fg-1", fg_code: "FG-1", fg_name: "FG 1", category_name: null, size: 50, unit_name: "ml", qty: -1, ...negative, updated_at: "2026-11-02T03:00:00.000Z" }],
            total: 1, page: 1, take: 25,
        } as never);

        const detailed = await stockService.detail("a", { include_zero: false, page: 1, take: 25, sortBy: "code", sortOrder: "asc" });

        expect(detailed.items[0]).toMatchObject({ qty: -1, good_qty: -1, available_qty: -1 });
    });

    it("propagates ApiClientError", async () => {
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(404, "Outlet tidak ditemukan"));
        await expect(stockService.detail("x", { include_zero: false, page: 1, take: 25, sortBy: "code", sortOrder: "asc" })).rejects.toBeInstanceOf(ApiClientError);
    });
});
