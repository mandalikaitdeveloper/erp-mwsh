import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiClientError } from "@/lib/api";
import * as stockService from "@/features/inventory/fg/stock/stock.service";
import type {
    QueryFGStockDTO,
    QueryFGStockSummaryDTO,
    RequestAdjustFGStockDTO,
    ResponseFGStockDTO,
    ResponseFGStockSummaryDTO,
    ResponseFGStockAdjustDTO,
} from "@erp/shared/inventory/fg/stock/stock.schema";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => {
    apiFetchMock.mockReset();
});

const mockFGStockItem: ResponseFGStockDTO = {
    slug: "fg-1",
    sku: "FG001",
    name: "Finished Good A",
    total: 100,
    good_qty: 90,
    hold_qty: 0,
    reject_qty: 10,
    physical_qty: 100,
    available_qty: 90,
    locations: [
        {
            location_code: "WH-FG",
            location_name: "Warehouse FG",
            qty: 100,
            good_qty: 90,
            hold_qty: 0,
            reject_qty: 10,
            physical_qty: 100,
            available_qty: 90,
        },
    ],
    updated_at: new Date("2026-10-26T10:00:00.000Z"),
};

const mockFGStockSummaryItem: ResponseFGStockSummaryDTO = {
    slug: "fg-1",
    sku: "FG001",
    name: "Finished Good A",
    months: [
        {
            period_month: "2026-10",
            total_qty: 100,
            good_qty: 90,
            hold_qty: 0,
            reject_qty: 10,
            physical_qty: 100,
            available_qty: 90,
        },
        {
            period_month: "2026-11",
            total_qty: 120,
            good_qty: 110,
            hold_qty: 0,
            reject_qty: 10,
            physical_qty: 120,
            available_qty: 110,
        },
    ],
};

const mockFGAdjustResult: ResponseFGStockAdjustDTO = {
    fg_sku: "FG001",
    location_code: "WH-FG",
    period_month: "2026-11",
    qty: 10,
    qty_before: 0,
    movement_id: 456,
    replayed: false,
};

describe("FG stockService", () => {
    it("GETs /inventory/fg/stock with searchParams and parses valid response", async () => {
        const query: QueryFGStockDTO = {
            search: "FG001",
            location_slug: "wh-fg",
            period_month: "2026-11",
            stock_condition: "GOOD",
            page: 1,
            take: 25,
            sortBy: "updated_at",
            sortOrder: "desc",
        };
        apiFetchMock.mockResolvedValueOnce({
            items: [mockFGStockItem],
            total: 1,
            page: 1,
            take: 25,
            query: {
                search: "FG001",
                location_slug: "wh-fg",
                period_month: "2026-11",
                stock_condition: "GOOD",
                page: 1,
                take: 25,
                sortBy: "updated_at",
                sortOrder: "desc",
            },
        } as never);

        const res = await stockService.list(query);

        expect(apiFetchMock.mock.calls).toEqual([
            [
                "/inventory/fg/stock",
                {
                    searchParams: {
                        search: "FG001",
                        location_slug: "wh-fg",
                        period_month: "2026-11",
                        stock_condition: "GOOD",
                        page: "1",
                        take: "25",
                        sortBy: "updated_at",
                        sortOrder: "desc",
                    },
                },
            ],
        ]);
        expect(res.items).toHaveLength(1);
        expect(res.items[0]?.slug).toBe("fg-1");
    });

    it("GETs /inventory/fg/stock/summary with period_month and period_month_to forwarded and parses valid response", async () => {
        const query: QueryFGStockSummaryDTO = {
            search: "FG001",
            period_month: "2026-05",
            period_month_to: "2026-11",
            page: 1,
            take: 25,
            sortBy: "sku",
            sortOrder: "asc",
        };
        apiFetchMock.mockResolvedValueOnce({
            items: [mockFGStockSummaryItem],
            total: 1,
            page: 1,
            take: 25,
            query: {
                search: "FG001",
                period_month: "2026-05",
                period_month_to: "2026-11",
                page: 1,
                take: 25,
                sortBy: "sku",
                sortOrder: "asc",
            },
        } as never);

        const res = await stockService.summary(query);

        expect(apiFetchMock.mock.calls).toEqual([
            [
                "/inventory/fg/stock/summary",
                {
                    searchParams: {
                        search: "FG001",
                        period_month: "2026-05",
                        period_month_to: "2026-11",
                        page: "1",
                        take: "25",
                        sortBy: "sku",
                        sortOrder: "asc",
                    },
                },
            ],
        ]);
        expect(res.items).toHaveLength(1);
        expect(res.items[0]?.months).toHaveLength(2);
    });

    it("POSTs /inventory/fg/stock/adjust with JSON body and parses valid response", async () => {
        const body: RequestAdjustFGStockDTO = {
            fg_slug: "fg-1",
            location_slug: "wh-fg",
            period_month: "2026-11",
            mode: "IN",
            qty: 10,
            reason: "Koreksi fisik",
            idempotency_key: "22222222-2222-4222-8222-222222222222",
        };
        apiFetchMock.mockResolvedValueOnce(mockFGAdjustResult as never);

        const res = await stockService.adjust(body);

        expect(apiFetchMock.mock.calls).toEqual([
            [
                "/inventory/fg/stock/adjust",
                {
                    method: "POST",
                    json: body,
                },
            ],
        ]);
        expect(res.fg_sku).toBe("FG001");
        expect(res.movement_id).toBe(456);
    });

    it("throws ApiClientError(502) when list response fails schema validation", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: "x" } as never);

        await expect(
            stockService.list({ page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" }),
        ).rejects.toMatchObject({
            status: 502,
        });
    });

    it("throws ApiClientError(502) when summary response fails schema validation", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: "x" } as never);

        await expect(
            stockService.summary({ page: 1, take: 25, sortBy: "sku", sortOrder: "asc" }),
        ).rejects.toMatchObject({
            status: 502,
        });
    });

    it("throws ApiClientError(502) when adjust response fails schema validation", async () => {
        apiFetchMock.mockResolvedValueOnce({ invalid: true } as never);

        await expect(
            stockService.adjust({
                fg_slug: "fg-1",
                location_slug: "wh-fg",
                mode: "IN",
                qty: 10,
                reason: "Koreksi fisik",
                idempotency_key: "22222222-2222-4222-8222-222222222222",
            }),
        ).rejects.toMatchObject({
            status: 502,
        });
    });

    it("propagates ApiClientError from apiFetch on failure", async () => {
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(403, "Forbidden"));

        await expect(
            stockService.list({ page: 1, take: 25, sortBy: "updated_at", sortOrder: "desc" }),
        ).rejects.toBeInstanceOf(ApiClientError);
    });
});
