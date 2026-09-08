import { describe, test, expect, vi, beforeEach, type Mock } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as poService from "@/features/purchase/po/po.service";

const apiFetchMock = apiFetch as Mock<typeof apiFetch>;

const listRow = {
    slug: "po-a",
    po_number: null,
    supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
    category: "LOCAL",
    source: "MANUAL",
    status: "DRAFT",
    currency: "IDR",
    exchange_rate: 1,
    exchange_rate_date: null,
    version: 1,
    po_date: "2026-08-11T00:00:00.000Z",
    expected_delivery_date: null,
    notes: null,
    total_amount: 1000,
    total_amount_idr: 1000,
    subtotal_amount: 1000,
    subtotal_amount_idr: 1000,
    payment_status: "UNPAID",
    ordered_by: null,
    ordered_at: null,
    cancelled_by: null,
    cancelled_at: null,
    created_by: "buyer@test.local",
    updated_by: "buyer@test.local",
    created_at: "2026-08-11T00:00:00.000Z",
    updated_at: "2026-08-11T00:00:00.000Z",
    item_count: 1,
    ordered_qty: 10,
    net_received_qty: 0,
    missing_qty: 0,
    cancelled_qty: 0,
    open_qty: 10,
};

const po = (overrides: Partial<typeof listRow> = {}) => ({
    slug: "po-a",
    po_number: "PO-202608-0001",
    supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
    category: "LOCAL",
    source: "MANUAL",
    status: "ORDERED",
    currency: "IDR",
    exchange_rate: 1,
    exchange_rate_date: null,
    version: 2,
    po_date: "2026-08-11T00:00:00.000Z",
    expected_delivery_date: null,
    notes: null,
    total_amount: 1000,
    total_amount_idr: 1000,
    subtotal_amount: 1000,
    subtotal_amount_idr: 1000,
    payment_status: "UNPAID",
    ordered_by: "a@test.local",
    ordered_at: "2026-08-11T00:00:00.000Z",
    cancelled_by: null,
    cancelled_at: null,
    created_by: "a@test.local",
    updated_by: "a@test.local",
    created_at: "2026-08-11T00:00:00.000Z",
    updated_at: "2026-08-11T00:00:00.000Z",
    item_count: 0,
    ordered_qty: 0,
    net_received_qty: 0,
    missing_qty: 0,
    cancelled_qty: 0,
    open_qty: 0,
    items: [],
    receipts: [],
    timeline: [],
    ...overrides,
});

describe("purchasePoService", () => {
    beforeEach(() => apiFetchMock.mockReset());

    test("list() calls GET /purchase/po with serialized query", async () => {
        apiFetchMock.mockResolvedValue({
            items: [listRow], total: 1, page: 1, take: 25,
            query: { page: 1, take: 25 },
        } as never);
        await poService.list({ page: 1, take: 25, status: "RECEIVED" });
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/purchase/po",
            expect.objectContaining({ searchParams: expect.objectContaining({ status: "RECEIVED" }) }),
        );
    });

    test("list() forwards payment status", async () => {
        apiFetchMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} } as never);
        await poService.list({ page: 1, take: 25, payment_status: "UNPAID" });
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po", expect.objectContaining({
            searchParams: expect.objectContaining({ payment_status: "UNPAID" }),
        }));
    });

    test("pay term PATCHes an encoded endpoint", async () => {
        apiFetchMock.mockResolvedValue(po({ payment_status: "PAID" }) as never);
        await poService.payPurchaseOrderPaymentTerm("po-1", "term 1", { expected_version: 2 });
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/purchase/po/po-1/payment-terms/term%201/pay",
            { method: "PATCH", json: { expected_version: 2 } },
        );
    });

    test("list() sends the exact category Draft scope", async () => {
        apiFetchMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} } as never);
        await poService.list({ page: 1, take: 25, status: "DRAFT", category: "IMPORT" });
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/purchase/po",
            expect.objectContaining({
                searchParams: expect.objectContaining({ status: "DRAFT", category: "IMPORT" }),
            }),
        );
    });

    test("listSupplierOptions() uses the Purchase-owned exact category endpoint", async () => {
        apiFetchMock.mockResolvedValue([{
            slug: "sup-local", code: "SUP-L", name: "Supplier Local",
            source: "LOCAL", currency: "IDR", is_fragrance: false,
        }] as never);
        const result = await poService.listSupplierOptions({ category: "LOCAL", search: "Supplier" });
        expect(result[0]?.slug).toBe("sup-local");
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/purchase/po/supplier-options",
            { searchParams: { category: "LOCAL", search: "Supplier" } },
        );
    });

    test("list() rejects rows that violate the shared list schema", async () => {
        apiFetchMock.mockResolvedValue({
            items: [{ slug: "broken" }], total: 1, page: 1, take: 25, query: {},
        } as never);
        await expect(poService.list({ page: 1, take: 25 })).rejects.toThrow();
    });

    test("detail() calls GET /purchase/po/:slug and parses response", async () => {
        apiFetchMock.mockResolvedValue({
            slug: "po-a", po_number: null,
            supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
            category: "LOCAL",
            source: "MANUAL", status: "DRAFT", currency: "IDR", exchange_rate: 1,
            exchange_rate_date: null, version: 1, po_date: "2026-08-11T00:00:00.000Z",
            expected_delivery_date: null, notes: null, total_amount: 1000,
            total_amount_idr: 1000, ordered_by: null, ordered_at: null,
            cancelled_by: null, cancelled_at: null, created_by: "a@test.local",
            updated_by: "a@test.local", created_at: "2026-08-11T00:00:00.000Z",
            updated_at: "2026-08-11T00:00:00.000Z",
             item_count: 0, ordered_qty: 0, net_received_qty: 0, missing_qty: 0,
             cancelled_qty: 0, open_qty: 0, subtotal_amount: 1000,
             subtotal_amount_idr: 1000, payment_status: "UNPAID",
             items: [], receipts: [], timeline: [],
        } as never);
        const result = await poService.detail("po-a");
        expect(result.slug).toBe("po-a");
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/po-a");
    });

    test("detail() rejects a malformed success payload", async () => {
        apiFetchMock.mockResolvedValue({ slug: "x" } as never);
        await expect(poService.detail("po-a")).rejects.toThrow();
    });

    test("openByRm() calls GET /purchase/po/open/by-rm/:rm_slug and parses aggregate", async () => {
        apiFetchMock.mockResolvedValue({
            rm: { slug: "rm-a", code: "RM-A", name: "RM A", uom: "L" },
            ordered_qty: 175, net_received_qty: 50, cancelled_qty: 10, open_qty: 115,
            lines: [],
        } as never);
        const result = await poService.openByRm("rm-a");
        expect(result.open_qty).toBe(115);
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/open/by-rm/rm-a");
    });

    test("openByRm() rejects a malformed aggregate", async () => {
        apiFetchMock.mockResolvedValue({ rm: {}, lines: [] } as never);
        await expect(poService.openByRm("rm-a")).rejects.toThrow();
    });

    test("listOpenLines() calls the category-scoped endpoint and parses rows", async () => {
        apiFetchMock.mockResolvedValue({
            items: [{
                po_slug: "po-a", po_number: "PO-A", po_date: "2026-08-11T00:00:00.000Z",
                estimated_arrival_date: "2026-08-25T00:00:00.000Z",
                status: "ORDERED", supplier: { slug: "sup-a", name: "Supplier A" },
                rm: { slug: "rm-a", code: "RM-A", name: "RM A" }, uom: "KG",
                ordered_qty: 120, net_received_qty: 40, open_qty: 80,
            }],
            total: 1, page: 1, take: 25, query: { category: "LOCAL", page: 1, take: 25 },
        } as never);
        const result = await poService.listOpenLines({ category: "LOCAL", page: 1, take: 25 });
        expect(result.items[0]?.po_date).toBeInstanceOf(Date);
        expect(result.items[0]?.estimated_arrival_date).toBeInstanceOf(Date);
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/open-lines", {
            searchParams: expect.objectContaining({ category: "LOCAL", page: 1, take: 25 }),
        });
    });

    test("createDraft() POSTs to /purchase/po", async () => {
        apiFetchMock.mockResolvedValue(po({ status: "DRAFT" }) as never);
        await poService.createDraft({
            supplier_slug: "sup-a",
            po_date: "2026-08-11T00:00:00.000Z",
            items: [{ rm_slug: "rm-a", ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] }],
        });
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/purchase/po",
            expect.objectContaining({ method: "POST", json: expect.any(Object) }),
        );
    });

    test("replaceDraft() PUTs to /purchase/po/:slug", async () => {
        apiFetchMock.mockResolvedValue(po({ status: "DRAFT" }) as never);
        await poService.replaceDraft("po-a", {
            supplier_slug: "sup-a",
            po_date: "2026-08-11T00:00:00.000Z",
            expected_version: 1,
            items: [{ item_slug: "item-1", rm_slug: "rm-a", ordered_qty: 12, manual_qty: 12, unit_price: 1000, allocations: [] }],
        });
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/purchase/po/po-a",
            expect.objectContaining({ method: "PUT", json: expect.any(Object) }),
        );
    });

    test("deleteDraft() DELETEs /purchase/po/:slug with expected_version", async () => {
        apiFetchMock.mockResolvedValue({ deleted_slug: "po-a", matched_version: 1 } as never);
        const result = await poService.deleteDraft("po-a", { expected_version: 1 });
        expect(result.matched_version).toBe(1);
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/purchase/po/po-a",
            expect.objectContaining({ method: "DELETE", json: expect.any(Object) }),
        );
    });

    test("orderPurchaseOrder() PATCHes /purchase/po/:slug/order", async () => {
        apiFetchMock.mockResolvedValue(po() as never);
        await poService.orderPurchaseOrder("po-a", { expected_version: 1 });
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/purchase/po/po-a/order",
            expect.objectContaining({ method: "PATCH", json: expect.any(Object) }),
        );
    });

    test("amendPurchaseOrder() PATCHes /purchase/po/:slug/amend", async () => {
        apiFetchMock.mockResolvedValue(po() as never);
        await poService.amendPurchaseOrder("po-a", {
            expected_version: 2,
            reason: "Tambah",
        });
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/purchase/po/po-a/amend",
            expect.objectContaining({ method: "PATCH", json: expect.any(Object) }),
        );
    });

    test("amendPurchaseOrder() encodes the slug and preserves the narrow lifecycle body", async () => {
        apiFetchMock.mockResolvedValue(po() as never);
        await poService.amendPurchaseOrder("po/a", {
            expected_version: 2,
            reason: "Tambah",
            expected_delivery_date: null,
            payment_terms: [],
        });
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/purchase/po/po%2Fa/amend",
            expect.objectContaining({ json: expect.objectContaining({ expected_version: 2, reason: "Tambah" }) }),
        );
    });

    test("cancelPurchaseOrder() PATCHes /purchase/po/:slug/cancel", async () => {
        apiFetchMock.mockResolvedValue(po({ status: "PARTIALLY_RECEIVED" }) as never);
        await poService.cancelPurchaseOrder("po-a", {
            expected_version: 3,
            reason: "Batal",
            cancellations: [{ item_slug: "item-1", cancel_qty: 5, allocation_cancellations: [], manual_cancel_qty: 5 }],
        });
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/purchase/po/po-a/cancel",
            expect.objectContaining({ method: "PATCH", json: expect.any(Object) }),
        );
    });
});
