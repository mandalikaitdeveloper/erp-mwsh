import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn(), apiFetchBlob: vi.fn() };
});

import { apiFetch, apiFetchBlob } from "@/lib/api";
import * as stockService from "@/features/warehouse/item-stock/stock/stock.service";

const apiFetchMock = vi.mocked(apiFetch);
const apiFetchBlobMock = vi.mocked(apiFetchBlob);
afterEach(() => {
    apiFetchMock.mockReset();
    apiFetchBlobMock.mockReset();
});

const query = { page: 1, take: 25, sortBy: "sku" as const, sortOrder: "asc" as const };
const listBody = { items: [], total: 0, page: 1, take: 25, locations: [], period_month: "2026-11" };
const summaryBody = { items: [], total: 0, page: 1, take: 25, period_month: "2026-11", period_month_to: "2026-12" };
const adjustBody = {
    item_id: "00000000-0000-4000-8000-000000000001",
    location_slug: "gfg-sby",
    period_month: "2026-11",
    mode: "IN" as const,
    qty: 3,
    reason: "Hitung ulang",
    idempotency_key: "11111111-1111-4111-8111-111111111111",
};
const adjustAnswer = {
    movement: {
        id: 7,
        item_id: adjustBody.item_id,
        location_slug: "gfg-sby",
        period_month: "2026-11",
        movement_type: "IN" as const,
        qty: 3,
        qty_before: 10,
        qty_after: 13,
    },
    replayed: false,
};
const tableReport = { title: "Stok FG Item", columns: [{ key: "sku", label: "SKU" }], rows: [], total: 0 };

describe("item stock service: Daftar and Ringkasan reads", () => {
    it("GETs /warehouse/item-stock/fg with the query as search params", async () => {
        apiFetchMock.mockResolvedValueOnce(listBody as never);
        await stockService.list("fg", { ...query, period_month: "2026-11", search: "gor", take: 10 });
        expect(apiFetchMock.mock.calls).toStrictEqual([
            [
                "/warehouse/item-stock/fg",
                { searchParams: { page: 1, take: 10, sortBy: "sku", sortOrder: "asc", period_month: "2026-11", search: "gor" } },
            ],
        ]);
    });

    it("sends location_slug and stock_condition only when they are set", async () => {
        apiFetchMock.mockResolvedValueOnce(listBody as never);
        await stockService.list("rm", query);
        expect(apiFetchMock.mock.calls[0]?.[1]).toStrictEqual({ searchParams: query });

        apiFetchMock.mockResolvedValueOnce(listBody as never);
        await stockService.list("rm", { ...query, location_slug: "gfg-sby", stock_condition: "REJECT" });
        expect(apiFetchMock.mock.calls[1]).toStrictEqual([
            "/warehouse/item-stock/rm",
            { searchParams: { ...query, location_slug: "gfg-sby", stock_condition: "REJECT" } },
        ]);
    });

    it("GETs the Ringkasan path with the month range", async () => {
        apiFetchMock.mockResolvedValueOnce(summaryBody as never);
        await stockService.summary("rm", { ...query, period_month: "2026-11", period_month_to: "2026-12" });
        expect(apiFetchMock.mock.calls).toStrictEqual([
            [
                "/warehouse/item-stock/rm/summary",
                { searchParams: { ...query, period_month: "2026-11", period_month_to: "2026-12" } },
            ],
        ]);
    });

    it("GETs the Warehouse lookup of one type without parameters", async () => {
        apiFetchMock.mockResolvedValueOnce({ locations: [] } as never);
        await stockService.locations("fg");
        expect(apiFetchMock.mock.calls).toStrictEqual([["/warehouse/item-stock/fg/locations"]]);
    });

    it("parses the list response with the shared schema", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...listBody, items: [{ item_id: "i1", sku: "GOR-30", name: "Gor", balances: [], good_qty: 0, hold_qty: 0, reject_qty: 0, total_qty: 0, last_balance: null }] } as never);
        const result = await stockService.list("fg", query);
        expect(result.items[0]?.sku).toBe("GOR-30");
    });
});

describe("item stock service: adjust (write)", () => {
    it("POSTs the FG adjust body once, with the outcome flag", async () => {
        apiFetchMock.mockResolvedValueOnce(adjustAnswer as never);
        await stockService.adjust("fg", adjustBody);
        expect(apiFetchMock.mock.calls).toStrictEqual([
            ["/warehouse/item-stock/fg/adjust", { method: "POST", json: adjustBody, throwOnUnknownOutcome: true }],
        ]);
    });

    it("uses the RM path for the RM type", async () => {
        apiFetchMock.mockResolvedValueOnce(adjustAnswer as never);
        await stockService.adjust("rm", { ...adjustBody, qty: 1.5 });
        expect(apiFetchMock.mock.calls[0]?.[0]).toBe("/warehouse/item-stock/rm/adjust");
    });

    it("returns a replay answer as a success with replayed true", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...adjustAnswer, replayed: true } as never);
        const result = await stockService.adjust("fg", adjustBody);
        expect(result.replayed).toBe(true);
        expect(result.movement.id).toBe(7);
    });
});

describe("item stock service: reports (export-csv, print-report)", () => {
    const reportBody = { query: { period_month: "2026-11", sortBy: "sku" as const, sortOrder: "asc" as const } };
    const csvBlob = new Blob(["SKU\r\n"], { type: "text/csv" });

    it("POSTs the Daftar CSV request and returns the blob", async () => {
        apiFetchBlobMock.mockResolvedValueOnce(csvBlob);
        const blob = await stockService.reportCsv("fg", reportBody);
        expect(apiFetchBlobMock.mock.calls).toStrictEqual([
            ["/warehouse/item-stock/fg/report/csv", { method: "POST", json: reportBody }],
        ]);
        expect(blob).toBe(csvBlob);
    });

    it("POSTs the Daftar print request and parses the table report", async () => {
        apiFetchMock.mockResolvedValueOnce(tableReport as never);
        const result = await stockService.report("rm", reportBody);
        expect(apiFetchMock.mock.calls).toStrictEqual([
            ["/warehouse/item-stock/rm/report/print", { method: "POST", json: reportBody }],
        ]);
        expect(result.title).toBe("Stok FG Item");
    });

    it("POSTs the Ringkasan CSV and print to the summary paths", async () => {
        const summaryBodyReq = { query: { period_month: "2026-11", period_month_to: "2026-12" } };
        apiFetchBlobMock.mockResolvedValueOnce(csvBlob);
        await stockService.summaryReportCsv("fg", summaryBodyReq);
        apiFetchMock.mockResolvedValueOnce(tableReport as never);
        await stockService.summaryReport("fg", summaryBodyReq);
        expect(apiFetchBlobMock.mock.calls[0]).toStrictEqual([
            "/warehouse/item-stock/fg/summary/report/csv",
            { method: "POST", json: summaryBodyReq },
        ]);
        expect(apiFetchMock.mock.calls[0]).toStrictEqual([
            "/warehouse/item-stock/fg/summary/report/print",
            { method: "POST", json: summaryBodyReq },
        ]);
    });
});
