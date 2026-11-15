import { afterEach, describe, expect, it, vi } from "vitest";
import { apiFetch } from "@/lib/api";
import * as service from "@/features/inventory/fg/supplier/supplier.service";
import { FG_SUPPLIER_KEY, fgSupplierQueries } from "@/features/inventory/fg/supplier/supplier.queries";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

const apiFetchMock = vi.mocked(apiFetch);

afterEach(() => vi.clearAllMocks());

describe("FG-only supplier service (IM26, api.md)", () => {
    it("reads GET /inventory/fg/:slug/suppliers", async () => {
        apiFetchMock.mockResolvedValue({ slug: "fg-a", suppliers: [] });
        await service.suppliers("fg-a");
        expect(apiFetchMock.mock.calls).toEqual([["/inventory/fg/fg-a/suppliers"]]);
    });

    it("replaces the rows with PUT and sends the body unchanged", async () => {
        apiFetchMock.mockResolvedValue({ slug: "fg-a", suppliers: [] });
        const body = { suppliers: [{ supplier_slug: "sup-a", unit_price: 2500.5, currency: "USD" as const, min_buy: 10, lead_time: 14, is_preferred: true }] };
        await service.updateSuppliers("fg-a", body);
        expect(apiFetchMock.mock.calls).toEqual([["/inventory/fg/fg-a/suppliers", { method: "PUT", json: body }]]);
    });
});

describe("FG-only supplier query factory", () => {
    it("keys the rows by slug under its own root", () => {
        expect(FG_SUPPLIER_KEY).toBe("inventory.fg.supplier");
        expect(fgSupplierQueries.suppliers("fg-a").queryKey).toEqual([FG_SUPPLIER_KEY, "fg-a"]);
        expect("retry" in fgSupplierQueries.suppliers("fg-a")).toBe(false);
    });
});
