import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiClientError } from "@/lib/api";
import * as stockService from "@/features/inventory/rm/stock/stock.service";
import type {
    QueryRMStockDTO,
    QueryRMStockSummaryDTO,
    RequestAdjustRMStockDTO,
    ResponseRMStockDTO,
    ResponseRMStockSummaryDTO,
    ResponseRMStockAdjustDTO,
} from "@erp/shared/inventory/rm/stock/stock.schema";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => {
    apiFetchMock.mockReset();
});

const mockRMStockItem: ResponseRMStockDTO = {
    slug: "rm-1",
    barcode: "RM001",
    name: "Raw Material A",
    total: 100,
    good_qty: 80,
    hold_qty: 10,
    reject_qty: 10,
    physical_qty: 100,
    available_qty: 80,
    locations: [
        {
            location_code: "WH-RM",
            location_name: "Warehouse RM",
            qty: 100,
            good_qty: 80,
            hold_qty: 10,
            reject_qty: 10,
            physical_qty: 100,
            available_qty: 80,
        },
    ],
    updated_at: new Date("2026-10-26T10:00:00.000Z"),
};

const mockRMStockSummaryItem: ResponseRMStockSummaryDTO = {
    slug: "rm-1",
    barcode: "RM001",
    name: "Raw Material A",
    months: [
        {
            period_month: "2026-10",
            total_qty: 100,
            good_qty: 80,
            hold_qty: 10,
            reject_qty: 10,
            physical_qty: 100,
            available_qty: 80,
        },
        {
            period_month: "2026-11",
            total_qty: 120,
            good_qty: 100,
            hold_qty: 10,
            reject_qty: 10,
            physical_qty: 120,
            available_qty: 100,
        },
    ],
};

const mockRMAdjustResult: ResponseRMStockAdjustDTO = {
    rm_name: "Raw Material A",
    location_code: "WH-RM",
    period_month: "2026-11",
    qty: 10,
    qty_before: 0,
    movement_id: 123,
    replayed: false,
};

describe("RM stockService", () => {
    it("GETs /inventory/rm/stock with searchParams and parses valid response", async () => {
        const query: QueryRMStockDTO = {
            search: "RM001",
            location_slug: "wh-rm",
            period_month: "2026-11",
            stock_condition: "GOOD",
            page: 1,
            take: 25,
            sortBy: "updated_at",
            sortOrder: "desc",
        };
        apiFetchMock.mockResolvedValueOnce({
            items: [mockRMStockItem],
            total: 1,
            page: 1,
            take: 25,
            query: {
                search: "RM001",
                location_slug: "wh-rm",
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
                "/inventory/rm/stock",
                {
                    searchParams: {
                        search: "RM001",
                        location_slug: "wh-rm",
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
        expect(res.items[0]?.slug).toBe("rm-1");
    });

    it("GETs /inventory/rm/stock/summary with period_month and period_month_to forwarded and parses valid response", async () => {
        const query: QueryRMStockSummaryDTO = {
            search: "RM001",
            period_month: "2026-05",
            period_month_to: "2026-11",
            page: 1,
            take: 25,
            sortBy: "barcode",
            sortOrder: "asc",
        };
        apiFetchMock.mockResolvedValueOnce({
            items: [mockRMStockSummaryItem],
            total: 1,
            page: 1,
            take: 25,
            query: {
                search: "RM001",
                period_month: "2026-05",
                period_month_to: "2026-11",
                page: 1,
                take: 25,
                sortBy: "barcode",
                sortOrder: "asc",
            },
        } as never);

        const res = await stockService.summary(query);

        expect(apiFetchMock.mock.calls).toEqual([
            [
                "/inventory/rm/stock/summary",
                {
                    searchParams: {
                        search: "RM001",
                        period_month: "2026-05",
                        period_month_to: "2026-11",
                        page: "1",
                        take: "25",
                        sortBy: "barcode",
                        sortOrder: "asc",
                    },
                },
            ],
        ]);
        expect(res.items).toHaveLength(1);
        expect(res.items[0]?.months).toHaveLength(2);
    });

    it("POSTs /inventory/rm/stock/adjust with JSON body and parses valid response", async () => {
        const body: RequestAdjustRMStockDTO = {
            rm_slug: "rm-1",
            location_slug: "wh-rm",
            period_month: "2026-11",
            mode: "IN",
            qty: 10,
            reason: "Koreksi fisik",
            idempotency_key: "11111111-1111-4111-8111-111111111111",
        };
        apiFetchMock.mockResolvedValueOnce(mockRMAdjustResult as never);

        const res = await stockService.adjust(body);

        expect(apiFetchMock.mock.calls).toEqual([
            [
                "/inventory/rm/stock/adjust",
                {
                    method: "POST",
                    json: body,
                },
            ],
        ]);
        expect(res.rm_name).toBe("Raw Material A");
        expect(res.movement_id).toBe(123);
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
            stockService.summary({ page: 1, take: 25, sortBy: "barcode", sortOrder: "asc" }),
        ).rejects.toMatchObject({
            status: 502,
        });
    });

    it("throws ApiClientError(502) when adjust response fails schema validation", async () => {
        apiFetchMock.mockResolvedValueOnce({ invalid: true } as never);

        await expect(
            stockService.adjust({
                rm_slug: "rm-1",
                location_slug: "wh-rm",
                mode: "IN",
                qty: 10,
                reason: "Koreksi fisik",
                idempotency_key: "11111111-1111-4111-8111-111111111111",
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
