import { afterEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "@/lib/api";
import * as service from "@/features/purchase/general-item/general-item.service";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

const apiFetchMock = vi.mocked(apiFetch);
const BASE = "/purchase/general-items";

afterEach(() => vi.clearAllMocks());

describe("general item service (IM24, api.md)", () => {
    it("lists with the query as search params and drops trash=false", async () => {
        apiFetchMock.mockResolvedValue({ items: [], total: 0 });
        await service.list({ page: 2, take: 25, trash: false, sortBy: "sku", sortOrder: "asc", search: "kertas" });
        await service.list({ page: 1, take: 25, trash: true, sortBy: "updated_at", sortOrder: "desc" });
        expect(apiFetchMock.mock.calls).toEqual([
            [BASE, { searchParams: { page: 2, take: 25, trash: undefined, sortBy: "sku", sortOrder: "asc", search: "kertas" } }],
            [BASE, { searchParams: { page: 1, take: 25, trash: true, sortBy: "updated_at", sortOrder: "desc" } }],
        ]);
    });

    it("reads one item by slug", async () => {
        apiFetchMock.mockResolvedValue({});
        await service.detail("kertas-a4");
        expect(apiFetchMock.mock.calls).toEqual([[`${BASE}/kertas-a4`]]);
    });

    it("creates with POST and edits with PATCH", async () => {
        apiFetchMock.mockResolvedValue({});
        const body = { sku: "GEN-1", name: "Kertas A4", unit: "RIM", category: null, status: "ACTIVE" as const };
        await service.create(body);
        await service.update("kertas-a4", { name: "Kertas A3" });
        expect(apiFetchMock.mock.calls).toEqual([
            [BASE, { method: "POST", json: body }],
            [`${BASE}/kertas-a4`, { method: "PATCH", json: { name: "Kertas A3" } }],
        ]);
    });

    it("changes status through PATCH /status/:slug", async () => {
        apiFetchMock.mockResolvedValue({});
        await service.updateStatus("kertas-a4", { status: "DISCONTINUE" });
        expect(apiFetchMock.mock.calls).toEqual([[`${BASE}/status/kertas-a4`, { method: "PATCH", json: { status: "DISCONTINUE" } }]]);
    });

    it("moves to Trash, restores, and cleans Trash", async () => {
        apiFetchMock.mockResolvedValue({});
        await service.remove("kertas-a4");
        await service.restore("kertas-a4");
        await service.clean();
        expect(apiFetchMock.mock.calls).toEqual([
            [`${BASE}/kertas-a4`, { method: "DELETE" }],
            [`${BASE}/restore/kertas-a4`, { method: "PATCH" }],
            [`${BASE}/clean`, { method: "DELETE" }],
        ]);
    });

    it("reads and replaces the supplier rows (IM26)", async () => {
        apiFetchMock.mockResolvedValue({});
        const body = { suppliers: [{ supplier_slug: "sup-a", unit_price: 1000, currency: "IDR" as const, is_preferred: true }] };
        await service.suppliers("kertas-a4");
        await service.updateSuppliers("kertas-a4", body);
        expect(apiFetchMock.mock.calls).toEqual([
            [`${BASE}/kertas-a4/suppliers`],
            [`${BASE}/kertas-a4/suppliers`, { method: "PUT", json: body }],
        ]);
    });
});
