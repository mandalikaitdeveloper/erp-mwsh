import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", () => ({
    apiFetch: vi.fn(),
    apiFetchBlob: vi.fn(),
}));

import { apiFetch, apiFetchBlob } from "@/lib/api";
import * as fgService from "@/features/item/fg/fg.service";
import type { RequestCreateFgItemDTO, RequestReportFgItemDTO, RequestUpdateFgItemDTO } from "@erp/shared/item/item.schema";

const apiFetchMock = vi.mocked(apiFetch);
const apiFetchBlobMock = vi.mocked(apiFetchBlob);

const ITEM_ID = "3f2c9a1e-8b7d-4c6a-9e5f-1a2b3c4d5e6f";

const fgItem = {
    id: ITEM_ID,
    sku: "GOR-30",
    type: "FG",
    name: "Gordon 30",
    category: { id: 1, slug: "parfum", name: "Parfum" },
    unit: "Botol",
    status: "ACTIVE",
    description: null,
    size: 30,
    gender: "UNISEX",
    min_stock: null,
    is_others: null,
    version: 3,
    updated_by: null,
    created_at: "2026-11-01T00:00:00.000Z",
    updated_at: "2026-11-02T00:00:00.000Z",
    deleted_at: null,
};

afterEach(() => {
    apiFetchMock.mockReset();
    apiFetchBlobMock.mockReset();
});

describe("fgService.list", () => {
    it("GETs /item/fg once with the query params as search params", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [fgItem], total: 30, page: 2, take: 25, query: {} });

        const result = await fgService.list({ view: "main", page: 2, take: 25, sortBy: "sku", sortOrder: "asc" });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/item/fg", { searchParams: { view: "main", page: 2, take: 25, sortBy: "sku", sortOrder: "asc" } }],
        ]);
        expect(result.items).toEqual([fgItem]);
        expect(result.total).toBe(30);
    });

    it("sends the Trash view and the search filter", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: {} });

        await fgService.list({ view: "trash", search: "GOR" });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/item/fg", { searchParams: { view: "trash", search: "GOR" } }],
        ]);
    });
});

describe("fgService.detail", () => {
    it("GETs /item/fg/:id for one FG item", async () => {
        apiFetchMock.mockResolvedValueOnce(fgItem);

        const result = await fgService.detail(ITEM_ID);

        expect(apiFetchMock.mock.calls).toEqual([[`/item/fg/${ITEM_ID}`]]);
        expect(result).toEqual(fgItem);
    });
});

describe("fgService.create", () => {
    it("POSTs the FG body once and returns the created item", async () => {
        const body: RequestCreateFgItemDTO = { sku: "GOR-30", name: "Gordon 30", category: "Parfum", unit: "Botol", status: "ACTIVE", size: 30, gender: "UNISEX" };
        apiFetchMock.mockResolvedValueOnce(fgItem);

        const result = await fgService.create(body);

        expect(apiFetchMock.mock.calls).toEqual([["/item/fg", { method: "POST", json: body, throwOnUnknownOutcome: true }]]);
        expect(result).toEqual(fgItem);
    });
});

describe("fgService.update", () => {
    it("PUTs the body with the expected version on /item/fg/:id", async () => {
        const body: RequestUpdateFgItemDTO = { name: "Gordon 30 B", category: "Parfum", unit: "Botol", status: "ACTIVE", size: 30, gender: "UNISEX", version: 3 };
        apiFetchMock.mockResolvedValueOnce({ ...fgItem, version: 4 });

        const result = await fgService.update(ITEM_ID, body);

        expect(apiFetchMock.mock.calls).toEqual([[`/item/fg/${ITEM_ID}`, { method: "PUT", json: body, throwOnUnknownOutcome: true }]]);
        expect(result.version).toBe(4);
    });
});

describe("fgService Trash lifecycle", () => {
    it("DELETEs /item/fg/:id to move one item to Trash", async () => {
        apiFetchMock.mockResolvedValueOnce(null);

        await fgService.trash(ITEM_ID);

        expect(apiFetchMock.mock.calls).toEqual([[`/item/fg/${ITEM_ID}`, { method: "DELETE" }]]);
    });

    it("DELETEs with delete_recipe and the version the screen saw when the recipe goes too (BR36, AC84)", async () => {
        apiFetchMock.mockResolvedValueOnce(null);

        await fgService.trash(ITEM_ID, { version: 3 });

        expect(apiFetchMock.mock.calls).toEqual([
            [`/item/fg/${ITEM_ID}`, { method: "DELETE", searchParams: { delete_recipe: true, version: 3 }, throwOnUnknownOutcome: true }],
        ]);
    });

    it("PATCHes /item/fg/:id/restore to bring one item back", async () => {
        apiFetchMock.mockResolvedValueOnce(null);

        await fgService.restore(ITEM_ID);

        expect(apiFetchMock.mock.calls).toEqual([[`/item/fg/${ITEM_ID}/restore`, { method: "PATCH" }]]);
    });

    it("DELETEs /item/fg/trash once to clean the whole Trash of the type", async () => {
        apiFetchMock.mockResolvedValueOnce(null);

        await fgService.cleanTrash();

        expect(apiFetchMock.mock.calls).toEqual([["/item/fg/trash", { method: "DELETE" }]]);
    });
});

describe("fgService.bulkStatus", () => {
    it("PATCHes /item/fg/status once with every selected id in one body", async () => {
        const ids = [ITEM_ID, "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d"];
        apiFetchMock.mockResolvedValueOnce(null);

        await fgService.bulkStatus({ ids, status: "DISCONTINUE" });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/item/fg/status", { method: "PATCH", json: { ids, status: "DISCONTINUE" } }],
        ]);
    });
});

describe("fgService permanent delete and Others (BR22, BR26)", () => {
    it("DELETEs /item/fg/:id/permanent for one item in Trash and returns the count", async () => {
        apiFetchMock.mockResolvedValueOnce({ count: 1 });

        const result = await fgService.permanentDelete(ITEM_ID);

        expect(apiFetchMock.mock.calls).toEqual([[`/item/fg/${ITEM_ID}/permanent`, { method: "DELETE" }]]);
        expect(result).toEqual({ count: 1 });
    });

    it("PATCHes /item/fg/others once with every selected id and the Others flag", async () => {
        const ids = [ITEM_ID, "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d"];
        apiFetchMock.mockResolvedValueOnce({ count: 2 });

        const result = await fgService.bulkOthers({ ids, is_others: true });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/item/fg/others", { method: "PATCH", json: { ids, is_others: true } }],
        ]);
        expect(result).toEqual({ count: 2 });
    });
});

describe("fgService bulk Rencanakan Pembelian (BR10)", () => {
    it("PATCHes /item/fg/plan-purchase once with every selected id and the setting on", async () => {
        const ids = [ITEM_ID, "7a8b9c0d-1e2f-4a3b-8c4d-5e6f7a8b9c0d"];
        apiFetchMock.mockResolvedValueOnce({ count: 2 });

        const result = await fgService.bulkPlanPurchase({ ids, plan_purchase: true });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/item/fg/plan-purchase", { method: "PATCH", json: { ids, plan_purchase: true } }],
        ]);
        expect(result).toEqual({ count: 2 });
    });

    it("PATCHes the same path with the setting off for the selected ids", async () => {
        const ids = [ITEM_ID];
        apiFetchMock.mockResolvedValueOnce({ count: 1 });

        await fgService.bulkPlanPurchase({ ids, plan_purchase: false });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/item/fg/plan-purchase", { method: "PATCH", json: { ids, plan_purchase: false } }],
        ]);
    });
});

describe("fgService list supplier and plan purchase params (BR11, BR12)", () => {
    it("sends supplier_slug and plan_purchase as search params", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: {} });

        await fgService.list({ view: "main", supplier_slug: "kaca-jaya", plan_purchase: true });

        expect(apiFetchMock.mock.calls).toEqual([
            ["/item/fg", { searchParams: { view: "main", supplier_slug: "kaca-jaya", plan_purchase: true } }],
        ]);
    });

    it("drops a plan_purchase value that is not a boolean", async () => {
        apiFetchMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: {} });

        await fgService.list({ view: "main", plan_purchase: "abc" });

        expect(apiFetchMock.mock.calls).toEqual([["/item/fg", { searchParams: { view: "main" } }]]);
    });
});

describe("fgService report", () => {
    const body: RequestReportFgItemDTO = { scope: "SELECTED", selected_ids: [ITEM_ID], columns: ["sku", "name"] };

    it("POSTs a valid report request to /item/fg/report/csv and returns the blob", async () => {
        const blob = new Blob(["SKU\r\nGOR-30\r\n"], { type: "text/csv" });
        apiFetchBlobMock.mockResolvedValueOnce(blob);

        const result = await fgService.reportCsv(body);

        expect(apiFetchBlobMock.mock.calls).toEqual([
            ["/item/fg/report/csv", { method: "POST", json: body }],
        ]);
        expect(result).toBe(blob);
    });

    it("POSTs to /item/fg/report/print and parses the table report", async () => {
        const table = {
            title: "Daftar Item FG",
            columns: [{ key: "sku", label: "SKU" }, { key: "name", label: "Nama" }],
            rows: [{ sku: "GOR-30", name: "Gordon 30" }],
            total: 1,
        };
        apiFetchMock.mockResolvedValueOnce(table);

        const result = await fgService.report(body);

        expect(apiFetchMock.mock.calls).toEqual([
            ["/item/fg/report/print", { method: "POST", json: body }],
        ]);
        expect(result).toEqual(table);
    });

    it("rejects a report request with paging fields before any call (strict query)", async () => {
        const invalid = { scope: "ALL" as const, query: { page: 2 } };

        await expect(fgService.reportCsv(invalid as never)).rejects.toThrow();

        expect(apiFetchBlobMock).not.toHaveBeenCalled();
    });

    it("rejects a print response that does not match the table report shape", async () => {
        apiFetchMock.mockResolvedValueOnce({ title: "", columns: [], rows: [], total: 0 });

        await expect(fgService.report(body)).rejects.toThrow();
    });
});
