import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn(), apiFetchBlob: vi.fn() };
});

import { ApiClientError, ApiOutcomeUnknownError, apiFetch, apiFetchBlob } from "@/lib/api";
import * as stockService from "@/features/warehouse/stock/stock/stock.service";

const apiFetchMock = vi.mocked(apiFetch);
const apiFetchBlobMock = vi.mocked(apiFetchBlob);
afterEach(() => {
    apiFetchMock.mockReset();
    apiFetchBlobMock.mockReset();
});

const query = { page: 1, take: 25, sortBy: "sku" as const, sortOrder: "asc" as const };
const listBody = { items: [], total: 0, page: 1, take: 25, locations: [] };
const summaryBody = { items: [], total: 0, page: 1, take: 25, period_month: "2026-11", period_month_to: "2026-12" };
const adjustBody = {
    item_id: "00000000-0000-4000-8000-000000000001",
    location_slug: "gfg-sby",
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
        created_at: "2026-12-01T03:15:00.000Z",
        movement_type: "IN" as const,
        qty: 3,
        qty_before: 10,
        qty_after: 13,
    },
    replayed: false,
};
const tableReport = { title: "Stok FG Item", columns: [{ key: "sku", label: "SKU" }], rows: [], total: 0 };

describe("item stock service: Daftar and Ringkasan reads", () => {
    it("GETs /warehouse/stock/fg with the query as search params", async () => {
        apiFetchMock.mockResolvedValueOnce(listBody as never);
        await stockService.list("fg", { ...query, search: "gor", take: 10 });
        expect(apiFetchMock.mock.calls).toStrictEqual([
            [
                "/warehouse/stock/fg",
                { searchParams: { page: 1, take: 10, sortBy: "sku", sortOrder: "asc", search: "gor" } },
            ],
        ]);
    });

    it("sends location_slug and stock_condition only when they are set", async () => {
        apiFetchMock.mockResolvedValueOnce(listBody as never);
        const first = await stockService.list("rm", query);
        expect(apiFetchMock.mock.calls).toStrictEqual([["/warehouse/stock/rm", { searchParams: query }]]);
        expect(first).toMatchObject({ items: [], total: 0 });

        apiFetchMock.mockResolvedValueOnce(listBody as never);
        await stockService.list("rm", { ...query, location_slug: "gfg-sby", stock_condition: "REJECT" });
        expect(apiFetchMock.mock.calls).toStrictEqual([
            ["/warehouse/stock/rm", { searchParams: query }],
            ["/warehouse/stock/rm", { searchParams: { ...query, location_slug: "gfg-sby", stock_condition: "REJECT" } }],
        ]);
    });

    it("GETs the Ringkasan path with the month range", async () => {
        apiFetchMock.mockResolvedValueOnce(summaryBody as never);
        const result = await stockService.summary("rm", { ...query, period_month: "2026-11", period_month_to: "2026-12" });
        expect(apiFetchMock.mock.calls).toStrictEqual([
            [
                "/warehouse/stock/rm/summary",
                { searchParams: { ...query, period_month: "2026-11", period_month_to: "2026-12" } },
            ],
        ]);
        expect(result).toMatchObject({ period_month: "2026-11", period_month_to: "2026-12" });
    });

    it("parses a Ringkasan row of the movement report (BR7)", async () => {
        const row = { item_id: "i1", sku: "GOR-30", name: "Gor", opening_qty: 10, in_qty: 5, out_qty: 3, closing_qty: 12, available_qty: 9 };
        apiFetchMock.mockResolvedValueOnce({ ...summaryBody, items: [row], total: 1 } as never);
        const result = await stockService.summary("fg", { ...query, period_month: "2026-11", period_month_to: "2026-12" });
        expect(result.items).toStrictEqual([row]);
    });

    it("refuses a Ringkasan row of the old month shape", async () => {
        const oldRow = { item_id: "i1", sku: "GOR-30", name: "Gor", months: [] };
        apiFetchMock.mockResolvedValueOnce({ ...summaryBody, items: [oldRow], total: 1 } as never);
        await expect(stockService.summary("fg", { ...query, period_month: "2026-11", period_month_to: "2026-12" })).rejects.toThrow();
    });

    it("GETs the Warehouse lookup of one type without parameters", async () => {
        apiFetchMock.mockResolvedValueOnce({ locations: [] } as never);
        await stockService.locations("fg");
        expect(apiFetchMock.mock.calls).toStrictEqual([["/warehouse/stock/fg/locations"]]);
    });

    // S4-2c (plan N3): the disposal form adds the QC Warehouse with purpose=disposal; every other caller sends no parameter.
    it("GETs the Warehouse lookup with purpose=disposal for the disposal form", async () => {
        apiFetchMock.mockResolvedValueOnce({ locations: [{ slug: "gudang-qc", name: "Gudang QC" }] } as never);
        const result = await stockService.locations("rm", "disposal");
        expect(apiFetchMock.mock.calls).toStrictEqual([["/warehouse/stock/rm/locations", { searchParams: { purpose: "disposal" } }]]);
        expect(result.locations[0]?.slug).toBe("gudang-qc");
    });

    it("parses the list response with the shared schema", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...listBody, items: [{ item_id: "i1", sku: "GOR-30", name: "Gor", balances: [], good_qty: 0, hold_qty: 0, reject_qty: 0, total_qty: 0 }] } as never);
        const result = await stockService.list("fg", query);
        expect(result.items[0]?.sku).toBe("GOR-30");
        expect(result).not.toHaveProperty("period_month");
        expect(result.items[0]).not.toHaveProperty("last_balance");
    });
});

describe("item stock service: adjust (write)", () => {
    it("POSTs the FG adjust body once, with the outcome flag", async () => {
        apiFetchMock.mockResolvedValueOnce(adjustAnswer as never);
        await stockService.adjust("fg", adjustBody);
        expect(apiFetchMock.mock.calls).toStrictEqual([
            ["/warehouse/stock/fg/adjust", { method: "POST", json: adjustBody, throwOnUnknownOutcome: true }],
        ]);
    });

    it("uses the RM path for the RM type", async () => {
        apiFetchMock.mockResolvedValueOnce(adjustAnswer as never);
        const result = await stockService.adjust("rm", { ...adjustBody, qty: 1.5 });
        expect(apiFetchMock.mock.calls).toStrictEqual([
            ["/warehouse/stock/rm/adjust", { method: "POST", json: { ...adjustBody, qty: 1.5 }, throwOnUnknownOutcome: true }],
        ]);
        expect(result.movement.id).toBe(7);
    });

    it("returns a replay answer as a success with replayed true", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...adjustAnswer, replayed: true } as never);
        const result = await stockService.adjust("fg", adjustBody);
        expect(result.replayed).toBe(true);
        expect(result.movement.id).toBe(7);
    });

    it("passes the identity guard to apiFetch as isCurrent", async () => {
        const guard = () => true;
        apiFetchMock.mockResolvedValueOnce(adjustAnswer as never);
        await stockService.adjust("fg", adjustBody, guard);
        expect(apiFetchMock.mock.calls).toStrictEqual([
            ["/warehouse/stock/fg/adjust", { method: "POST", json: adjustBody, throwOnUnknownOutcome: true, isCurrent: guard }],
        ]);
    });

    it("rethrows an ApiClientError of the adjust call unchanged", async () => {
        const refusal = new ApiClientError(422, "Stok tidak cukup");
        apiFetchMock.mockRejectedValueOnce(refusal);
        await expect(stockService.adjust("fg", adjustBody)).rejects.toBe(refusal);
    });

    it("rethrows an ApiOutcomeUnknownError of the adjust call unchanged", async () => {
        const unknown = new ApiOutcomeUnknownError("network", new Error("lost"));
        apiFetchMock.mockRejectedValueOnce(unknown);
        await expect(stockService.adjust("fg", adjustBody)).rejects.toBe(unknown);
    });
});

describe("item stock service: reports (export-csv, print-report)", () => {
    const reportBody = { query: { sortBy: "sku" as const, sortOrder: "asc" as const } };
    const csvBlob = new Blob(["SKU\r\n"], { type: "text/csv" });

    it("POSTs the Daftar CSV request and returns the blob", async () => {
        apiFetchBlobMock.mockResolvedValueOnce(csvBlob);
        const blob = await stockService.reportCsv("fg", reportBody);
        expect(apiFetchBlobMock.mock.calls).toStrictEqual([
            ["/warehouse/stock/fg/report/csv", { method: "POST", json: reportBody }],
        ]);
        expect(blob).toBe(csvBlob);
    });

    it("POSTs the Daftar print request and parses the table report", async () => {
        apiFetchMock.mockResolvedValueOnce(tableReport as never);
        const result = await stockService.report("rm", reportBody);
        expect(apiFetchMock.mock.calls).toStrictEqual([
            ["/warehouse/stock/rm/report/print", { method: "POST", json: reportBody }],
        ]);
        expect(result.title).toBe("Stok FG Item");
    });

    it("POSTs the Ringkasan CSV and print to the summary paths", async () => {
        const summaryBodyReq = { query: { period_month: "2026-10", period_month_to: "2026-11" } };
        apiFetchBlobMock.mockResolvedValueOnce(csvBlob);
        const csv = await stockService.summaryReportCsv("fg", summaryBodyReq);
        apiFetchMock.mockResolvedValueOnce(tableReport as never);
        const printed = await stockService.summaryReport("fg", summaryBodyReq);
        expect(apiFetchBlobMock.mock.calls).toStrictEqual([
            ["/warehouse/stock/fg/summary/report/csv", { method: "POST", json: summaryBodyReq }],
        ]);
        expect(apiFetchMock.mock.calls).toStrictEqual([
            ["/warehouse/stock/fg/summary/report/print", { method: "POST", json: summaryBodyReq }],
        ]);
        expect(csv).toBe(csvBlob);
        expect(printed.title).toBe("Stok FG Item");
    });

    it("rejects a Daftar report body with a period_month: the Daftar has no month (BR5)", async () => {
        const withMonth = { query: { period_month: "2026-11" } };
        await expect(stockService.reportCsv("fg", withMonth as never)).rejects.toThrow();
        await expect(stockService.report("fg", withMonth as never)).rejects.toThrow();
        expect(apiFetchBlobMock.mock.calls).toStrictEqual([]);
        expect(apiFetchMock.mock.calls).toStrictEqual([]);
    });

    it("rejects an invalid report body with no request sent", async () => {
        await expect(stockService.reportCsv("fg", { bogus: 1 } as never)).rejects.toThrow();
        await expect(stockService.summaryReportCsv("fg", { bogus: 1 } as never)).rejects.toThrow();
        await expect(stockService.summaryReport("fg", { bogus: 1 } as never)).rejects.toThrow();
        await expect(stockService.report("fg", { bogus: 1 } as never)).rejects.toThrow();
        expect(apiFetchBlobMock.mock.calls).toStrictEqual([]);
        expect(apiFetchMock.mock.calls).toStrictEqual([]);
    });
});
