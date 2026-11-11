import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn(), apiFetchBlob: vi.fn() }));

import { apiFetch, apiFetchBlob } from "@/lib/api";
import * as discontinueService from "@/features/forecast/discontinue/discontinue.service";

const apiFetchMock = vi.mocked(apiFetch);
const apiFetchBlobMock = vi.mocked(apiFetchBlob);

const IDEMPOTENCY_KEY = "6f1c2f6e-3f1b-4c58-9a6e-0f6b2d6a7c11";

afterEach(() => vi.resetAllMocks());

describe("forecast discontinue service transport", () => {
    it("lists the FG with the period, paging, search, and sort as query params", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 2, take: 20, query: {} });

        await discontinueService.listFg({ month: 11, year: 2026, page: 2, take: 20, search: "aurora", sortBy: "name", order: "desc" });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/forecast/discontinue/fg", { searchParams: { month: 11, year: 2026, page: 2, take: 20, search: "aurora", sortBy: "name", order: "desc" } }],
        ]);
    });

    it("reads the loss check of one FG for the period", async () => {
        apiFetchMock.mockResolvedValueOnce({ rows: [], remaining_value: 0, purchase_value: 0, missing_prices: 0, anchor_valid: true });

        await discontinueService.loss("fg-aurora", { month: 11, year: 2026 });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/forecast/discontinue/fg/fg-aurora/loss", { searchParams: { month: 11, year: 2026 } }],
        ]);
    });

    it("encodes a reserved character of the FG slug in the loss path", async () => {
        apiFetchMock.mockResolvedValueOnce({ rows: [], remaining_value: 0, purchase_value: 0, missing_prices: 0, anchor_valid: true });

        await discontinueService.loss("fg/a?b#c", { month: 11, year: 2026 });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/forecast/discontinue/fg/fg%2Fa%3Fb%23c/loss", { searchParams: { month: 11, year: 2026 } }],
        ]);
    });

    it("encodes a reserved character of the FG slug in the anchor reset path", async () => {
        apiFetchMock.mockResolvedValueOnce({ reset: true });

        await discontinueService.resetAnchor("fg/a?b#c", { month: 11, year: 2026 });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/forecast/discontinue/anchors/fg%2Fa%3Fb%23c", { method: "DELETE", searchParams: { month: 11, year: 2026 } }],
        ]);
    });

    it("saves an anchor with PUT and the request body", async () => {
        apiFetchMock.mockResolvedValueOnce({ fg_slug: "fg-aurora" });
        const body = { fg_slug: "fg-aurora", month: 11, year: 2026, anchor_rm_slug: "rm-alkohol", quantity: 12.5 };

        await discontinueService.saveAnchor(body);

        expect(apiFetchMock.mock.calls).toEqual([
            ["/forecast/discontinue/anchors", { method: "PUT", json: body }],
        ]);
    });

    it("resets an anchor with DELETE and the period as query params", async () => {
        apiFetchMock.mockResolvedValueOnce({ reset: true });

        await discontinueService.resetAnchor("fg-aurora", { month: 11, year: 2026 });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/forecast/discontinue/anchors/fg-aurora", { method: "DELETE", searchParams: { month: 11, year: 2026 } }],
        ]);
    });

    it("lists the materials with the period, paging, search, and sort as query params", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 20, query: {} });

        await discontinueService.listMaterials({ month: 11, year: 2026, page: 1, take: 20, sortBy: "recommendation", order: "desc" });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/forecast/discontinue/materials", { searchParams: { month: 11, year: 2026, page: 1, take: 20, sortBy: "recommendation", order: "desc" } }],
        ]);
    });

    it("saves the Work Orders with POST, the period, and the idempotency key", async () => {
        apiFetchMock.mockResolvedValueOnce({ created: 1, updated: 0, deleted: 0, skipped: [], replayed: false });
        const body = { month: 11, year: 2026, idempotency_key: IDEMPOTENCY_KEY };

        await discontinueService.saveWorkOrders(body);

        expect(apiFetchMock.mock.calls).toEqual([
            ["/forecast/discontinue/materials/work-orders", { method: "POST", json: body }],
        ]);
    });

    it("exports the material CSV with POST and a parsed report body", async () => {
        const blob = new Blob(["a"], { type: "text/csv" });
        apiFetchBlobMock.mockResolvedValueOnce(blob);
        const body = {
            scope: "SELECTED" as const,
            query: { month: 11, year: 2026, search: "alkohol", sortBy: "total_need" as const, order: "desc" as const },
            columns: ["rm_code" as const, "recommendation" as const],
            selected_ids: ["rm-alkohol"],
        };

        const result = await discontinueService.exportMaterialReportCsv(body);

        expect(result).toBe(blob);
        expect(apiFetchBlobMock.mock.calls).toEqual([
            ["/forecast/discontinue/materials/report/csv", { method: "POST", json: body }],
        ]);
        expect(apiFetchMock).not.toHaveBeenCalled();
    });

    it("refuses a CSV report body that carries paging fields before any call", async () => {
        const body = { scope: "ALL" as const, query: { month: 11, year: 2026, page: 2 }, columns: ["rm_code" as const] };

        // reason: the strict report schema rejects `page`; the cast only builds the invalid input.
        await expect(discontinueService.exportMaterialReportCsv(body as unknown as Parameters<typeof discontinueService.exportMaterialReportCsv>[0])).rejects.toThrow();

        expect(apiFetchBlobMock).not.toHaveBeenCalled();
    });
});
