import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({
    apiFetch: vi.fn(),
    apiFetchBlob: vi.fn(),
}));

import { apiFetch, apiFetchBlob } from "@/lib/api";
import * as rmService from "@/features/item/rm/rm.service";
import type { RequestCreateRmItemDTO, RequestUpdateRmItemDTO } from "@erp/shared/item/item.schema";

const apiFetchMock = vi.mocked(apiFetch);
const apiFetchBlobMock = vi.mocked(apiFetchBlob);

const ITEM_ID = "3f2c9a1e-8b7d-4c6a-9e5f-1a2b3c4d5e6f";

afterEach(() => {
    apiFetchMock.mockReset();
    apiFetchBlobMock.mockReset();
});

describe("rmService.list", () => {
    it("GETs /item/rm once with the list params (page, take, view)", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: {} });

        await rmService.list({ view: "main", page: 1, take: 25 });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/item/rm", { searchParams: { view: "main", page: 1, take: 25 } }],
        ]);
    });
});

describe("rmService.detail", () => {
    it("GETs /item/rm/:id for one RM item", async () => {
        apiFetchMock.mockResolvedValueOnce({ id: ITEM_ID, type: "RM" });

        await rmService.detail(ITEM_ID);

        expect(apiFetchMock.mock.calls).toEqual([[`/item/rm/${ITEM_ID}`]]);
    });
});

describe("rmService.create", () => {
    it("POSTs the RM body with min_stock and is_others on /item/rm", async () => {
        const body: RequestCreateRmItemDTO = { sku: "FO-NEW", name: "Fixative", category: "Bahan", unit: "Gram", status: "ACTIVE", min_stock: 5, is_others: false };
        apiFetchMock.mockResolvedValueOnce({ id: ITEM_ID, type: "RM" });

        await rmService.create(body);

        expect(apiFetchMock.mock.calls).toEqual([["/item/rm", { method: "POST", json: body, throwOnUnknownOutcome: true }]]);
    });
});

describe("rmService.update", () => {
    it("PUTs the body with the expected version on /item/rm/:id", async () => {
        const body: RequestUpdateRmItemDTO = { name: "Fixative B", category: "Bahan", unit: "Gram", status: "ACTIVE", min_stock: null, is_others: true, version: 2 };
        apiFetchMock.mockResolvedValueOnce({ id: ITEM_ID, version: 3 });

        await rmService.update(ITEM_ID, body);

        expect(apiFetchMock.mock.calls).toEqual([[`/item/rm/${ITEM_ID}`, { method: "PUT", json: body, throwOnUnknownOutcome: true }]]);
    });
});

describe("rmService Trash lifecycle and bulk status", () => {
    it("DELETEs /item/rm/:id, PATCHes /item/rm/:id/restore, DELETEs /item/rm/trash", async () => {
        apiFetchMock.mockResolvedValue(null);

        await rmService.trash(ITEM_ID);
        await rmService.restore(ITEM_ID);
        await rmService.cleanTrash();

        expect(apiFetchMock.mock.calls).toEqual([
            [`/item/rm/${ITEM_ID}`, { method: "DELETE" }],
            [`/item/rm/${ITEM_ID}/restore`, { method: "PATCH" }],
            ["/item/rm/trash", { method: "DELETE" }],
        ]);
    });

    it("PATCHes /item/rm/status once with the ids and the status", async () => {
        apiFetchMock.mockResolvedValueOnce(null);

        await rmService.bulkStatus({ ids: [ITEM_ID], status: "ACTIVE" });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/item/rm/status", { method: "PATCH", json: { ids: [ITEM_ID], status: "ACTIVE" } }],
        ]);
    });
});

describe("rmService permanent delete and Others (BR22, BR26)", () => {
    it("DELETEs /item/rm/:id/permanent for one item in Trash and returns the count", async () => {
        apiFetchMock.mockResolvedValueOnce({ count: 1 });

        const result = await rmService.permanentDelete(ITEM_ID);

        expect(apiFetchMock.mock.calls).toEqual([[`/item/rm/${ITEM_ID}/permanent`, { method: "DELETE" }]]);
        expect(result).toEqual({ count: 1 });
    });

    it("PATCHes /item/rm/others once with the ids and the Others flag off", async () => {
        apiFetchMock.mockResolvedValueOnce({ count: 1 });

        const result = await rmService.bulkOthers({ ids: [ITEM_ID], is_others: false });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/item/rm/others", { method: "PATCH", json: { ids: [ITEM_ID], is_others: false } }],
        ]);
        expect(result).toEqual({ count: 1 });
    });
});

describe("rmService report", () => {
    it("POSTs an ALL report to /item/rm/report/csv and returns the blob", async () => {
        const body = { scope: "ALL" as const, query: { view: "main" as const, sortBy: "sku" as const, sortOrder: "asc" as const } };
        const blob = new Blob(["SKU\r\n"], { type: "text/csv" });
        apiFetchBlobMock.mockResolvedValueOnce(blob);

        const result = await rmService.reportCsv(body);

        expect(apiFetchBlobMock.mock.calls).toEqual([["/item/rm/report/csv", { method: "POST", json: body }]]);
        expect(result).toBe(blob);
    });

    it("POSTs to /item/rm/report/print and parses the table report", async () => {
        const body = { scope: "ALL" as const };
        const table = { title: "Daftar Item RM", columns: [{ key: "sku", label: "SKU" }], rows: [], total: 0 };
        apiFetchMock.mockResolvedValueOnce(table);

        const result = await rmService.report(body);

        expect(apiFetchMock.mock.calls).toEqual([["/item/rm/report/print", { method: "POST", json: body }]]);
        expect(result).toEqual(table);
    });
});
