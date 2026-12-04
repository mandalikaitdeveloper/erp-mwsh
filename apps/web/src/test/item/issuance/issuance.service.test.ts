import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({
    apiFetch: vi.fn(),
    apiFetchBlob: vi.fn(),
}));

import { apiFetch, apiFetchBlob } from "@/lib/api";
import * as issuanceService from "@/features/item/issuance/issuance.service";

const apiFetchMock = vi.mocked(apiFetch);
const apiFetchBlobMock = vi.mocked(apiFetchBlob);

const ITEM_ID = "3f2c9a1e-8b7d-4c6a-9e5f-1a2b3c4d5e6f";

afterEach(() => {
    apiFetchMock.mockReset();
    apiFetchBlobMock.mockReset();
});

describe("issuanceService reads", () => {
    it("GETs the FG list with the query params", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 2, take: 25 });

        await issuanceService.list("fg", { page: 2, take: 25, sortBy: "sku", sortOrder: "asc", search: "GOR", channel_code: "SHP", start_year: 2026, start_month: 4, end_year: 2026, end_month: 10 });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/item/issuance/fg", { searchParams: { page: 2, take: 25, sortBy: "sku", sortOrder: "asc", search: "GOR", channel_code: "SHP", start_year: 2026, start_month: 4, end_year: 2026, end_month: 10 } }],
        ]);
    });

    it("GETs the RM rekap of one month", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, year: 2026, month: 10 });

        await issuanceService.rekap("rm", { year: 2026, month: 10, page: 1, take: 25, sortBy: "total_qty", sortOrder: "desc" });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/item/issuance/rm/rekap", { searchParams: { year: 2026, month: 10, page: 1, take: 25, sortBy: "total_qty", sortOrder: "desc" } }],
        ]);
    });

    it("GETs the entry of one item and period", async () => {
        apiFetchMock.mockResolvedValueOnce({ item_id: ITEM_ID, sku: "GOR-30", name: "Gordon 30", year: 2026, month: 10, channels: [] });

        await issuanceService.entry("fg", { item_id: ITEM_ID, year: 2026, month: 10 });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/item/issuance/fg/entry", { searchParams: { item_id: ITEM_ID, year: 2026, month: 10 } }],
        ]);
    });

    it("GETs the eligible items with search and take", async () => {
        apiFetchMock.mockResolvedValueOnce([]);

        await issuanceService.eligibleItems("rm", { search: "alk", take: 25 });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/item/issuance/rm/items", { searchParams: { search: "alk", take: 25 } }],
        ]);
    });
});

describe("issuanceService writes", () => {
    it("PUTs the save body with an uncertain-outcome guard", async () => {
        apiFetchMock.mockResolvedValueOnce({ updated: 1 });
        const body = { item_id: ITEM_ID, year: 2026, month: 10, channels: [{ channel_code: "SHP", qty: 12 }] };

        await issuanceService.save("fg", body);

        expect(apiFetchMock.mock.calls).toEqual([
            ["/item/issuance/fg", { method: "PUT", json: body, throwOnUnknownOutcome: true }],
        ]);
    });

    it("POSTs the lock body to the RM lock route with an uncertain-outcome guard", async () => {
        apiFetchMock.mockResolvedValueOnce({ affected: 3 });
        const body = { item_id: ITEM_ID, year: 2026, month: 10, action: "lock" as const };

        const result = await issuanceService.lock("rm", body);

        expect(apiFetchMock.mock.calls).toEqual([
            ["/item/issuance/rm/lock", { method: "POST", json: body, throwOnUnknownOutcome: true }],
        ]);
        expect(result).toEqual({ affected: 3 });
    });
});

describe("issuanceService reports", () => {
    const periodBody = { scope: "ALL" as const, query: { start_year: 2026, start_month: 4, end_year: 2026, end_month: 10 } };
    const rekapBody = { scope: "ALL" as const, query: { year: 2026, month: 10 } };

    it("POSTs the period CSV request of the type", async () => {
        apiFetchBlobMock.mockResolvedValueOnce(new Blob(["x"]));

        await issuanceService.reportCsv("fg", periodBody);

        expect(apiFetchBlobMock.mock.calls).toEqual([
            ["/item/issuance/fg/report/csv", { method: "POST", json: periodBody }],
        ]);
    });

    it("POSTs the rekap CSV request to the rekap path", async () => {
        apiFetchBlobMock.mockResolvedValueOnce(new Blob(["x"]));

        await issuanceService.rekapReportCsv("rm", rekapBody);

        expect(apiFetchBlobMock.mock.calls).toEqual([
            ["/item/issuance/rm/rekap/report/csv", { method: "POST", json: rekapBody }],
        ]);
    });

    it("parses the print response of the period report", async () => {
        apiFetchMock.mockResolvedValueOnce({
            title: "Pengeluaran FG",
            columns: [{ key: "sku", label: "SKU" }],
            rows: [{ sku: "GOR-30" }],
            total: 1,
            periods: [],
            channels: [],
        });

        const result = await issuanceService.report("fg", periodBody);

        expect(apiFetchMock.mock.calls).toEqual([
            ["/item/issuance/fg/report/print", { method: "POST", json: periodBody }],
        ]);
        expect(result.total).toBe(1);
    });

    it("rejects a print response with an unknown column key", async () => {
        apiFetchMock.mockResolvedValueOnce({
            title: "x", columns: [{ key: "bogus", label: "Bogus" }], rows: [{ bogus: 1 }], total: 1, periods: [], channels: [],
        });

        await expect(issuanceService.report("rm", periodBody)).rejects.toThrow();
    });

    it("parses the print response of the rekap report", async () => {
        apiFetchMock.mockResolvedValueOnce({
            title: "Rekap RM", columns: [{ key: "sku", label: "SKU" }], rows: [{ sku: "ALK-1" }], total: 1, year: 2026, month: 10, channels: [],
        });

        const result = await issuanceService.rekapReport("rm", rekapBody);

        expect(apiFetchMock.mock.calls).toEqual([
            ["/item/issuance/rm/rekap/report/print", { method: "POST", json: rekapBody }],
        ]);
        expect(result.month).toBe(10);
    });

    it("refuses a request body that breaks the shared schema before any call", async () => {
        const bad = { scope: "ALL" as const, query: { year: 2026, month: 13 } };

        await expect(issuanceService.rekapReportCsv("fg", bad)).rejects.toThrow();
        expect(apiFetchBlobMock.mock.calls).toEqual([]);
    });
});

describe("issuanceService channel lookup", () => {
    it("GETs the channels of the issuance module with the window params", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 2, take: 100 });

        await issuanceService.channels({ is_active: true, page: 2, take: 100 });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/inventory/issuance/channels", { searchParams: { is_active: true, page: 2, take: 100 } }],
        ]);
    });
});
