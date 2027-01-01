import { describe, test, expect, vi, beforeEach, type Mock } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));

import { ApiClientError, apiFetch } from "@/lib/api";
import * as poService from "@/features/purchase/po/po.service";
import type { RequestPurchaseOrderAmendDTO } from "@erp/shared/purchase/po/amend/amend.schema";
import { WO_SINGLE_APPROVAL_FIELDS } from "./fixtures";

// T18: submit and approve require a decision key (BR13); this suite is not about the key itself.
const KEY = "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f";

const apiFetchMock = apiFetch as Mock<typeof apiFetch>;
const ITEM_ID = "3f2b8a10-6c1d-4e55-9a7b-0d4c2e1f8a90";

describe("item options and the item filter (S4-1, BR18)", () => {
    const option = {
        item_id: ITEM_ID, sku: "SKU-A", name: "Item A", item_type: "RM", unit: { id: 4, name: "PCS" },
        units: [{ unit_id: 4, name: "PCS", ratio: { n: "1", d: "1" } }, { unit_id: 5, name: "ROLL", ratio: { n: "500", d: "1" } }],
        master_price: 120, master_currency: "IDR",
    };

    beforeEach(() => apiFetchMock.mockReset());

    test("itemOptions() GETs /purchase/po/item-options with supplier_slug, search and take", async () => {
        apiFetchMock.mockResolvedValue({ items: [option] } as never);
        const result = await poService.itemOptions({ supplier_slug: "sup-a", search: "SKU", take: 20 });
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/item-options", {
            searchParams: { supplier_slug: "sup-a", search: "SKU", take: 20 },
        });
        expect(result.items[0]!.units[1]!.ratio).toEqual({ n: "500", d: "1" });
    });

    test("itemOptions() sends the default take and no search key when the search is empty", async () => {
        apiFetchMock.mockResolvedValue({ items: [] } as never);
        await poService.itemOptions({ supplier_slug: "sup-a" });
        const [path, options] = apiFetchMock.mock.lastCall!;
        expect(path).toBe("/purchase/po/item-options");
        expect(options?.searchParams).toEqual({ supplier_slug: "sup-a", take: 50 });
        expect(options?.searchParams).not.toHaveProperty("search");
    });

    test("itemOptions() rejects a malformed option", async () => {
        apiFetchMock.mockResolvedValue({ items: [{ item_id: "x" }] } as never);
        await expect(poService.itemOptions({ supplier_slug: "sup-a" })).rejects.toThrow();
    });

    test("list() sends item_id and never rm_slug", async () => {
        apiFetchMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} } as never);
        await poService.list({ item_id: ITEM_ID, scope: "open", page: 1, take: 25 });
        const [, options] = apiFetchMock.mock.lastCall!;
        expect(options?.searchParams).toMatchObject({ item_id: ITEM_ID });
        expect(options?.searchParams).not.toHaveProperty("rm_slug");
    });
});

const listRow = {
    ...WO_SINGLE_APPROVAL_FIELDS,
    slug: "po-a",
    po_number: null,
    supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
    category: "LOCAL",
    source: "MANUAL",
    status: "DRAFT",
    currency: "IDR",
    exchange_rate: 1,
    exchange_rate_date: null,
    exchange_rate_history_id: null,
    rate_locked: false,
    version: 1,
    po_date: "2026-08-11T00:00:00.000Z",
    expected_delivery_date: null,
    notes: null,
    total_amount: 1000,
    total_amount_idr: 1000, supplier_payable_amount: 1000, supplier_payable_amount_idr: 1000,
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
    ...WO_SINGLE_APPROVAL_FIELDS,
    slug: "po-a",
    po_number: "PO-202608-0001",
    supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
    category: "LOCAL",
    source: "MANUAL",
    status: "ORDERED",
    currency: "IDR",
    exchange_rate: 1,
    exchange_rate_date: null,
    exchange_rate_history_id: null,
    rate_locked: false,
    version: 2,
    po_date: "2026-08-11T00:00:00.000Z",
    expected_delivery_date: null,
    notes: null,
    total_amount: 1000,
    total_amount_idr: 1000, supplier_payable_amount: 1000, supplier_payable_amount_idr: 1000,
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

    test("list() forwards canonical lifecycle scope and sort parameters", async () => {
        apiFetchMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} } as never);
        await poService.list({
            category: "FRAGRANCE",
            status: "ORDERED",
            page: 1,
            take: 25,
            sort_by: "po_date",
            sort_order: "desc",
        });
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po", {
            searchParams: expect.objectContaining({
                category: "FRAGRANCE",
                status: "ORDERED",
                sort_by: "po_date",
                sort_order: "desc",
            }),
        });
    });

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

    test("recordPurchaseOrderPayment POSTs the body to the encoded payments endpoint with the outcome flag", async () => {
        const expected = po({ payment_status: "PARTIALLY_PAID" });
        apiFetchMock.mockResolvedValue(expected as never);
        const isCurrent = () => true;
        const body = { amount: "2000.00", paid_on: "2027-03-05", note: "Transfer BCA", expected_version: 2, idempotency_key: KEY, term_slug: "pot-1" };

        const result = await poService.recordPurchaseOrderPayment("po/1", body, isCurrent);

        expect(apiFetchMock.mock.calls).toEqual([
            ["/purchase/po/po%2F1/payments", { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true }],
        ]);
        expect(result).toMatchObject({ slug: "po-a", payment_status: "PARTIALLY_PAID" });
    });

    test("recordPurchaseOrderPayment propagates a server rejection", async () => {
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(422, "Nominal melebihi sisa pembayaran PO (3.000,00)"));
        await expect(poService.recordPurchaseOrderPayment("po-a", { amount: "3000.01", paid_on: "2027-03-05", expected_version: 2, idempotency_key: KEY, term_slug: "pot-1" }))
            .rejects.toMatchObject({ status: 422 });
    });

    test("cancelPurchaseOrderPayment POSTs the note and key to the encoded cancel endpoint with the outcome flag", async () => {
        const expected = po({ payment_status: "UNPAID" });
        apiFetchMock.mockResolvedValue(expected as never);

        const isCurrent = () => true;
        const body = { note: "Salah rekening", expected_version: 3, idempotency_key: KEY };

        const result = await poService.cancelPurchaseOrderPayment("po/1", "pay 1", body, isCurrent);

        expect(apiFetchMock.mock.calls).toEqual([
            ["/purchase/po/po%2F1/payments/pay%201/cancel", { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true }],
        ]);
        expect(result).toMatchObject({ slug: "po-a", payment_status: "UNPAID" });
    });

    test("cancelPurchaseOrderPayment propagates transport errors", async () => {
        apiFetchMock.mockRejectedValueOnce(new Error("Versi PO sudah berubah"));
        await expect(poService.cancelPurchaseOrderPayment("po-a", "pay-a", { note: "Salah", expected_version: 2, idempotency_key: KEY })).rejects.toThrow("Versi PO sudah berubah");
    });

    test("the pay and unpay term services no longer exist", () => {
        expect("payPurchaseOrderPaymentTerm" in poService).toBe(false);
        expect("unpayPurchaseOrderPaymentTerm" in poService).toBe(false);
    });

    test("list() sends the canonical Draft scope without an exact status", async () => {
        apiFetchMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} } as never);
        await poService.list({ page: 1, take: 25, scope: "draft", category: "IMPORT" });
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/purchase/po",
            expect.objectContaining({
                searchParams: expect.objectContaining({ scope: "draft", category: "IMPORT" }),
            }),
        );
        expect(apiFetchMock.mock.calls[0]?.[1]?.searchParams).not.toHaveProperty("status");
    });

    test("list() rejects rows that violate the shared list schema", async () => {
        apiFetchMock.mockResolvedValue({
            items: [{ slug: "broken" }], total: 1, page: 1, take: 25, query: {},
        } as never);
        await expect(poService.list({ page: 1, take: 25 })).rejects.toThrow();
    });

    test("detail() calls GET /purchase/po/:slug and parses response", async () => {
        apiFetchMock.mockResolvedValue({
            ...WO_SINGLE_APPROVAL_FIELDS,
            slug: "po-a", po_number: null,
            supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
            category: "LOCAL",
            source: "MANUAL", status: "DRAFT", currency: "IDR", exchange_rate: 1,
            exchange_rate_date: null, exchange_rate_history_id: null, rate_locked: false, version: 1, po_date: "2026-08-11T00:00:00.000Z",
            expected_delivery_date: null, notes: null, total_amount: 1000,
            total_amount_idr: 1000, supplier_payable_amount: 1000, supplier_payable_amount_idr: 1000, ordered_by: null, ordered_at: null,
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

    test("detail() encodes a raw slug containing a slash", async () => {
        apiFetchMock.mockResolvedValue(po() as never);
        await poService.detail("po/a");
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/po%2Fa");
    });

    test("detail() rejects a malformed success payload", async () => {
        apiFetchMock.mockResolvedValue({ slug: "x" } as never);
        await expect(poService.detail("po-a")).rejects.toThrow();
    });

    test("createDraft() POSTs to /purchase/po", async () => {
        apiFetchMock.mockResolvedValue(po({ status: "DRAFT" }) as never);
        await poService.createDraft({
            // T41 removed the transitional `RequestPurchaseOrderDTO` member of the argument: the key is now part of the type.
            idempotency_key: "7b6f8f6e-0c27-4a43-9f0e-6d8f1b2c3a4d",
            supplier_slug: "sup-a",
            po_date: "2026-08-11T00:00:00.000Z",
            items: [{ item_id: ITEM_ID, unit_id: 5, ordered_qty: 10, manual_qty: 10, unit_price: 1000, allocations: [] }],
        });
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/purchase/po",
            expect.objectContaining({ method: "POST", json: expect.any(Object) }),
        );
        const [, options] = apiFetchMock.mock.lastCall!;
        const line = (options as { json: { items: Record<string, unknown>[] } }).json.items[0]!;
        expect(line).toMatchObject({ item_id: ITEM_ID, unit_id: 5 });
        expect(line).not.toHaveProperty("rm_slug");
    });

    test("replaceDraft() PUTs to /purchase/po/:slug", async () => {
        apiFetchMock.mockResolvedValue(po({ status: "DRAFT" }) as never);
        await poService.replaceDraft("po-a", {
            supplier_slug: "sup-a",
            po_date: "2026-08-11T00:00:00.000Z",
            expected_version: 1,
            items: [{ item_slug: "item-1", item_id: ITEM_ID, unit_id: 5, ordered_qty: 12, manual_qty: 12, unit_price: 1000, allocations: [] }],
        });
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/purchase/po/po-a",
            expect.objectContaining({ method: "PUT", json: expect.any(Object) }),
        );
        const [, options] = apiFetchMock.mock.lastCall!;
        expect((options as { json: { items: unknown[] } }).json.items[0]).toMatchObject({ item_id: ITEM_ID, unit_id: 5 });
    });

    test("updateDraftFinancials() PATCHes the charges, terms, and both flags to the encoded financials endpoint and opts into lost-answer handling (BR4, BR8)", async () => {
        apiFetchMock.mockResolvedValue(po({ status: "DRAFT" }) as never);
        const body = { expected_version: 3, charges: [], payment_terms: [], no_additional_charges: true, vat_exempt: true };
        await poService.updateDraftFinancials("po a", body);
        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/po%20a/financials", { method: "PATCH", json: body, throwOnUnknownOutcome: true }]]);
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

    // T63 (BR17, AC24 screen part): the delete carries the reason with the version and opts into lost-answer handling.
    test("deleteDraft() sends reason with expected_version to the encoded slug and opts into lost-answer handling (BR17, AC24)", async () => {
        apiFetchMock.mockResolvedValue({ deleted_slug: "po a", matched_version: 4 } as never);
        await poService.deleteDraft("po a", { expected_version: 4, reason: "Salah supplier" });
        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/po%20a", { method: "DELETE", json: { expected_version: 4, reason: "Salah supplier" }, throwOnUnknownOutcome: true }]]);
    });

    test("deleteDraft() without a reason sends the version alone", async () => {
        apiFetchMock.mockResolvedValue({ deleted_slug: "po-a", matched_version: 1 } as never);
        await poService.deleteDraft("po-a", { expected_version: 1 });
        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/po-a", { method: "DELETE", json: { expected_version: 1 }, throwOnUnknownOutcome: true }]]);
    });

    test("submitPurchaseOrder() POSTs /purchase/po/:slug/submit", async () => {
        apiFetchMock.mockResolvedValue(po() as never);
        await poService.submitPurchaseOrder("po-a", { expected_version: 1, idempotency_key: KEY });
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/purchase/po/po-a/submit",
            expect.objectContaining({ method: "POST", json: expect.any(Object) }),
        );
    });

    test("amend, approve and submit opt into lost-answer handling with the identity guard", async () => {
        apiFetchMock.mockResolvedValue(po() as never);
        const guard = () => true;
        const amendBody = { expected_version: 1, reason: "Update", po_date: "2026-12-01", idempotency_key: KEY };
        const decisionBody = { expected_version: 1, idempotency_key: KEY };
        await poService.amendPurchaseOrder("po/a", amendBody, guard);
        await poService.approvePurchaseOrder("po/a", { ...decisionBody, document: new File(["x"], "a.pdf", { type: "application/pdf" }) }, guard);
        await poService.submitPurchaseOrder("po/a", decisionBody, guard);
        expect(apiFetchMock.mock.calls).toEqual([
            ["/purchase/po/po%2Fa/amend", { method: "PATCH", json: amendBody, isCurrent: guard, throwOnUnknownOutcome: true }],
            ["/purchase/po/po%2Fa/approve", { method: "POST", formData: expect.any(FormData), isCurrent: guard, throwOnUnknownOutcome: true }],
            ["/purchase/po/po%2Fa/submit", { method: "POST", json: decisionBody, isCurrent: guard, throwOnUnknownOutcome: true }],
        ]);
    });

    test("requestPurchaseOrderCorrection() POSTs the body with idempotency_key to /purchase/po/:slug/request-correction", async () => {
        apiFetchMock.mockResolvedValue(po() as never);
        await poService.requestPurchaseOrderCorrection("po-a", { expected_version: 2, reason: "Cek harga", idempotency_key: KEY });
        expect(apiFetchMock.mock.calls).toEqual([
            ["/purchase/po/po-a/request-correction", { method: "POST", json: { expected_version: 2, reason: "Cek harga", idempotency_key: KEY } }],
        ]);
    });

    test("amendPurchaseOrder() PATCHes /purchase/po/:slug/amend", async () => {
        apiFetchMock.mockResolvedValue(po() as never);
        await poService.amendPurchaseOrder("po-a", {
            expected_version: 2,
            reason: "Tambah",
            idempotency_key: KEY,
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
            idempotency_key: KEY,
            expected_delivery_date: null,
            payment_terms: [],
        });
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/purchase/po/po%2Fa/amend",
            expect.objectContaining({ json: expect.objectContaining({ expected_version: 2, reason: "Tambah" }) }),
        );
    });

    test("amendPurchaseOrder() sends the nominal amend contract (price + terms)", async () => {
        apiFetchMock.mockResolvedValue(po() as never);
        const body: RequestPurchaseOrderAmendDTO = {
            expected_version: 4,
            reason: "Harga baru",
            idempotency_key: KEY,
            items: [{ item_slug: "poi-1", unit_price: 1200 }],
            payment_terms: [{ slug: "pot-1", amount: 24200, due_date: "2026-12-01" }],
        };
        await poService.amendPurchaseOrder("po-a", body);
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/po-a/amend", { method: "PATCH", json: body, isCurrent: undefined, throwOnUnknownOutcome: true });
    });

    test("cancelPurchaseOrder() PATCHes /purchase/po/:slug/cancel with the outcome flag (T17, DS-M07, DD7)", async () => {
        apiFetchMock.mockResolvedValue(po({ status: "PARTIALLY_RECEIVED" }) as never);
        const body = {
            expected_version: 3,
            reason: "Batal",
            idempotency_key: KEY,
            cancellations: [{ item_slug: "item-1", cancel_qty: 5, allocation_cancellations: [], manual_cancel_qty: 5, cancel_unit: "LINE" as const }],
        };
        const isCurrent = () => true;
        await poService.cancelPurchaseOrder("po a", body, isCurrent);
        expect(apiFetchMock.mock.calls).toEqual([
            ["/purchase/po/po%20a/cancel", { method: "PATCH", json: body, isCurrent, throwOnUnknownOutcome: true }],
        ]);
    });
});

describe("approval preview", () => {
    test("GETs the approval preview and parses dates", async () => {
        apiFetchMock.mockResolvedValue({
            version: 2, currency: "USD", exchange_rate: 16000, exchange_rate_history_id: "s1", fetched_at: "2026-10-12T00:00:00.000Z", stale: false,
            subtotal_amount: 1, subtotal_amount_idr: 16000, total_amount: 1, total_amount_idr: 16000, supplier_payable_amount: 1, supplier_payable_amount_idr: 16000, draft_total_amount_idr: 15000, third_party_amount: 0, third_party_amount_idr: 0,
        } as never);
        const result = await poService.getPurchaseOrderApprovalPreview("po 1");
        expect(String(apiFetchMock.mock.lastCall?.[0])).toContain("/po%201/approval-preview");
        expect(apiFetchMock.mock.lastCall?.[1]).toMatchObject({ method: "GET" });
        expect(result.exchange_rate_history_id).toBe("s1");
        expect(result.fetched_at).toBeInstanceOf(Date);
    });

    const lineRow = {
        po: {
            slug: "po-a", po_number: "PO-202609-0001", category: "LOCAL", status: "ORDERED", currency: "IDR",
            po_date: "2026-09-10T00:00:00.000Z", supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
        },
        line: {
            slug: "poi-a", item: { id: ITEM_ID, sku: "SKU-A", name: "Item A", type: "RM" },
            unit: { id: 5, name: "ROLL" }, item_unit: { id: 4, name: "PCS" }, item_unit_ratio: { n: "500", d: "1" }, item_unit_qty: 50000,
            ordered_qty: 100, net_received_qty: 40, missing_qty: 10, cancelled_qty: 0, open_qty: 50,
            unit_price: 1000, unit_price_idr: 1000, line_total: 100000, line_total_idr: 100000,
            expected_delivery_date: null, estimated_arrival_date: null, notes: null,
        },
        continues_from_previous: false,
        continues_on_next: false,
    };

    test("listLines() calls GET /purchase/po/lines with the strict line query", async () => {
        apiFetchMock.mockResolvedValue({ items: [lineRow], total: 1, page: 1, take: 25, query: {} } as never);

        const result = await poService.listLines({ status: "ORDERED", category: "LOCAL", item_id: ITEM_ID, page: 1, take: 25, sort_by: "po_date", sort_order: "desc" });

        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/lines", {
            searchParams: expect.objectContaining({ status: "ORDERED", category: "LOCAL", item_id: ITEM_ID, sort_by: "po_date", sort_order: "desc" }),
        });
        const [, options] = apiFetchMock.mock.lastCall!;
        expect(options?.searchParams).not.toHaveProperty("scope");
        expect(options?.searchParams).not.toHaveProperty("rm_slug");
        expect(result.items[0]!.line.item?.sku).toBe("SKU-A");
        expect(result.items[0]!.po.po_date).toBeInstanceOf(Date);
    });

    test("listLines() rejects rows that violate the shared line schema", async () => {
        apiFetchMock.mockResolvedValue({ items: [{ ...lineRow, continues_on_next: "yes" }], total: 1, page: 1, take: 25, query: {} } as never);
        await expect(poService.listLines({ status: "ORDERED", page: 1, take: 25 })).rejects.toThrow();
    });
});

describe("term document service", () => {
    const doc = { slug: "potd-1", term_slug: "pot-1", document_type: "SUPPLIER_INVOICE", title: "INV", original_name: "inv.pdf", mime_type: "application/pdf", size_bytes: 10, uploaded_by: "u", created_at: "2026-10-14T03:00:00.000Z" };

    test("uploadTermDocument posts multipart with file, type and title", async () => {
        apiFetchMock.mockResolvedValue(doc as never);
        const file = new File(["%PDF-"], "inv.pdf", { type: "application/pdf" });
        await poService.uploadTermDocument("po/a", "pot-1", { file, document_type: "SUPPLIER_INVOICE", title: "INV", idempotency_key: crypto.randomUUID() });
        // The shared mock is not reset between tests; inspect this test's own (latest) call.
        const [url, options] = apiFetchMock.mock.calls.at(-1)!;
        expect(url).toBe("/purchase/po/po%2Fa/payment-terms/pot-1/documents");
        expect(options).toMatchObject({ method: "POST" });
        const body = (options as { formData: FormData }).formData;
        expect(body.get("file")).toBe(file);
        expect(body.get("document_type")).toBe("SUPPLIER_INVOICE");
        expect(body.get("title")).toBe("INV");
    });

    test("uploadTermDocument sends the idempotency_key in the multipart body", async () => {
        apiFetchMock.mockResolvedValue(doc as never);
        const key = crypto.randomUUID();
        const file = new File(["%PDF-"], "bukti.pdf", { type: "application/pdf" });
        await poService.uploadTermDocument("po-a", "pot-1", { file, document_type: "PAYMENT_PROOF", title: "Bukti", idempotency_key: key });
        const body = (apiFetchMock.mock.calls.at(-1)![1] as { formData: FormData }).formData;
        expect(body.get("idempotency_key")).toBe(key);
        expect(body.has("invoice_number")).toBe(false);
        expect(body.has("invoice_date")).toBe(false);
    });

    test("uploadTermDocument sends invoice_number and invoice_date for SUPPLIER_INVOICE", async () => {
        apiFetchMock.mockResolvedValue(doc as never);
        const file = new File(["%PDF-"], "inv.pdf", { type: "application/pdf" });
        await poService.uploadTermDocument("po-a", "pot-1", {
            file, document_type: "SUPPLIER_INVOICE", title: "INV", idempotency_key: crypto.randomUUID(), invoice_number: "INV-001", invoice_date: "2026-12-20",
        });
        const body = (apiFetchMock.mock.calls.at(-1)![1] as { formData: FormData }).formData;
        expect(body.get("invoice_number")).toBe("INV-001");
        expect(body.get("invoice_date")).toBe("2026-12-20");
    });

    test.each(["PAYMENT_PROOF", "OTHER"] as const)("uploadTermDocument drops the invoice fields for %s", async (documentType) => {
        apiFetchMock.mockResolvedValue(doc as never);
        const file = new File(["%PDF-"], "x.pdf", { type: "application/pdf" });
        await poService.uploadTermDocument("po-a", "pot-1", {
            file, document_type: documentType, title: "x", idempotency_key: crypto.randomUUID(), invoice_number: "INV-001", invoice_date: "2026-12-20",
        });
        const body = (apiFetchMock.mock.calls.at(-1)![1] as { formData: FormData }).formData;
        expect(body.has("invoice_number")).toBe(false);
        expect(body.has("invoice_date")).toBe(false);
    });

    test("uploadTermDocument turns a 413 from the proxy into a readable size message", async () => {
        apiFetchMock.mockRejectedValue(new ApiClientError(413, "Request gagal (413)"));
        const file = new File(["%PDF-"], "inv.pdf", { type: "application/pdf" });
        await expect(poService.uploadTermDocument("po/a", "pot-1", { file, document_type: "OTHER", title: "x", idempotency_key: crypto.randomUUID() })).rejects.toMatchObject({
            status: 413,
            message: "File terlalu besar untuk diunggah ke server. Coba file yang lebih kecil.",
        });
    });

    test("deleteTermDocument sends the reason as JSON", async () => {
        apiFetchMock.mockResolvedValue(doc as never);
        await poService.deleteTermDocument("po-a", "pot-1", "potd-1", { reason: "Salah" });
        expect(apiFetchMock).toHaveBeenCalledWith("/purchase/po/po-a/payment-terms/pot-1/documents/potd-1", { method: "DELETE", json: { reason: "Salah" } });
    });

    test("getTermDocumentDownload parses url and expiry", async () => {
        apiFetchMock.mockResolvedValue({ url: "https://s3.test/x", expires_at: "2026-10-14T04:00:00.000Z" } as never);
        const result = await poService.getTermDocumentDownload("po-a", "pot-1", "potd-1");
        expect(result.expires_at).toBeInstanceOf(Date);
    });
});

describe("draft PO core (draft-po-management BR2, BR12, BR13)", () => {
    beforeEach(() => apiFetchMock.mockReset());

    test("list() sends the tab and drops a scope that arrives with it (BR2)", async () => {
        apiFetchMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} } as never);
        await poService.list({ tab: "ordered", scope: "open", status: "RECEIVED", page: 1, take: 25 });
        const [, options] = apiFetchMock.mock.lastCall!;
        expect(options?.searchParams).toMatchObject({ tab: "ordered", status: "RECEIVED", page: 1, take: 25 });
        expect(options?.searchParams).not.toHaveProperty("scope");
    });

    test("list() without a tab keeps the scope and sends no tab key", async () => {
        apiFetchMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} } as never);
        await poService.list({ scope: "open", page: 1, take: 25 });
        const [, options] = apiFetchMock.mock.lastCall!;
        expect(options?.searchParams).toMatchObject({ scope: "open" });
        expect(options?.searchParams).not.toHaveProperty("tab");
    });

    test("replaceDraft() sends change_reason and expected_version in the PUT body (BR13)", async () => {
        apiFetchMock.mockResolvedValue(po({ status: "DRAFT" }) as never);
        const body = { supplier_slug: "sup-a", expected_version: 2, change_reason: "Harga baru", items: [] };
        await poService.replaceDraft("po a", body);
        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/po%20a", { method: "PUT", json: body }]]);
    });

    test("createDraft() sends a line without quantity and price, and the idempotency key (BR8)", async () => {
        apiFetchMock.mockResolvedValue(po({ status: "DRAFT" }) as never);
        const body = {
            supplier_slug: "sup-a", idempotency_key: KEY,
            items: [{ item_id: ITEM_ID, unit_id: 5, ordered_qty: null, unit_price: null, priority: "PRIORITY" as const }],
        };
        await poService.createDraft(body);
        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po", { method: "POST", json: body }]]);
    });

    test("history() GETs the encoded history path with the page window and parses the rows (BR13)", async () => {
        apiFetchMock.mockResolvedValue({
            items: [{
                id: "h1", type: "DRAFT_UPDATED", actor: "a@example.com", actor_name: "Ani", created_at: "2026-12-28T01:00:00.000Z",
                reason: null, changes: [{ field: "notes", line_slug: null, before: "a", after: "b" }],
            }],
            total: 1, page: 1, take: 20,
        } as never);
        const result = await poService.history("po a", { page: 1, take: 20 });
        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/po%20a/history", { searchParams: { page: 1, take: 20 } }]]);
        expect(result.items[0]?.created_at).toBeInstanceOf(Date);
        expect(result.items[0]?.changes).toHaveLength(1);
    });

    test("history() rejects a row with an unknown change type", async () => {
        apiFetchMock.mockResolvedValue({ items: [{ id: "h1", type: "NOPE" }], total: 1, page: 1, take: 20 } as never);
        await expect(poService.history("po-a", { page: 1, take: 20 })).rejects.toThrow();
    });

    test("bulkSubmit() POSTs the drafts with the key, the identity guard, and lost-answer handling (BR12)", async () => {
        const answer = {
            results: [{ slug: "po-a", po_number: null, outcome: "SUBMITTED", status: "PENDING_APPROVAL", code: null, missing: [], message: null }],
            submitted_count: 1, published_count: 0, failed_count: 0, replayed: false,
        };
        apiFetchMock.mockResolvedValue(answer as never);
        const isCurrent = () => true;
        const body = { items: [{ slug: "po-a", expected_version: 3 }], expected_policy_revision: "persisted:4", idempotency_key: KEY };
        const result = await poService.bulkSubmit(body, isCurrent);
        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/bulk-submit", { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true }]]);
        expect(result).toEqual(answer);
    });

    test("bulkSubmit() rejects an answer with an unknown outcome", async () => {
        apiFetchMock.mockResolvedValue({ results: [{ slug: "po-a", outcome: "MAYBE" }], submitted_count: 0, published_count: 0, failed_count: 0, replayed: false } as never);
        await expect(poService.bulkSubmit({ items: [{ slug: "po-a", expected_version: 1 }], expected_policy_revision: "persisted:1", idempotency_key: KEY })).rejects.toThrow();
    });
});

// PU3 T19 (BR2, BR6, BR23; FQ07): the signed document goes as multipart, the progress and the inbox kind are new reads,
// and the cancel carries the key of one attempt.
describe("transaction control service calls (PU3 T19)", () => {
    const file = () => new File(["%PDF-1.4"], "po-ttd.pdf", { type: "application/pdf" });
    const sentForm = (index = 0): FormData => apiFetchMock.mock.calls[index]![1]!.formData as FormData;

    beforeEach(() => apiFetchMock.mockReset());

    test("approvePurchaseOrder() sends FormData with document, expected_version and idempotency_key and no JSON body", async () => {
        apiFetchMock.mockResolvedValue(po() as never);
        const guard = () => true;
        const document = file();
        await poService.approvePurchaseOrder("po/a", { expected_version: 4, idempotency_key: KEY, document }, guard);
        expect(apiFetchMock.mock.calls).toEqual([
            ["/purchase/po/po%2Fa/approve", { method: "POST", formData: expect.any(FormData), isCurrent: guard, throwOnUnknownOutcome: true }],
        ]);
        expect(apiFetchMock.mock.calls[0]![1]).not.toHaveProperty("json");
        expect([...sentForm().keys()].sort()).toEqual(["document", "expected_version", "idempotency_key"]);
        expect(sentForm().get("document")).toBe(document);
        expect(sentForm().get("expected_version")).toBe("4");
        expect(sentForm().get("idempotency_key")).toBe(KEY);
    });

    test("submitPurchaseOrder() sends JSON when no file is set", async () => {
        apiFetchMock.mockResolvedValue(po() as never);
        const guard = () => true;
        await poService.submitPurchaseOrder("po-a", { expected_version: 2, idempotency_key: KEY, expected_policy_revision: "persisted:3" }, guard);
        expect(apiFetchMock.mock.calls).toEqual([
            ["/purchase/po/po-a/submit", { method: "POST", json: { expected_version: 2, idempotency_key: KEY, expected_policy_revision: "persisted:3" }, isCurrent: guard, throwOnUnknownOutcome: true }],
        ]);
    });

    test("submitPurchaseOrder() sends FormData with the file and the text parts when a file is set", async () => {
        apiFetchMock.mockResolvedValue(po() as never);
        const document = file();
        await poService.submitPurchaseOrder("po-a", { expected_version: 2, idempotency_key: KEY, expected_policy_revision: "persisted:3", document });
        expect(apiFetchMock.mock.calls).toEqual([
            ["/purchase/po/po-a/submit", { method: "POST", formData: expect.any(FormData), throwOnUnknownOutcome: true }],
        ]);
        expect(apiFetchMock.mock.calls[0]![1]).not.toHaveProperty("json");
        expect([...sentForm().keys()].sort()).toEqual(["document", "expected_policy_revision", "expected_version", "idempotency_key"]);
        expect(sentForm().get("document")).toBe(document);
        expect(sentForm().get("expected_version")).toBe("2");
        expect(sentForm().get("expected_policy_revision")).toBe("persisted:3");
        expect(sentForm().get("idempotency_key")).toBe(KEY);
    });

    test("submitPurchaseOrder() with a file and no policy revision sends no empty text part", async () => {
        apiFetchMock.mockResolvedValue(po() as never);
        const document = file();
        await poService.submitPurchaseOrder("po-a", { expected_version: 2, idempotency_key: KEY, document });
        expect(apiFetchMock.mock.calls).toEqual([
            ["/purchase/po/po-a/submit", { method: "POST", formData: expect.any(FormData), throwOnUnknownOutcome: true }],
        ]);
        expect([...sentForm().keys()].sort()).toEqual(["document", "expected_version", "idempotency_key"]);
        expect(sentForm().get("document")).toBe(document);
        expect(sentForm().get("expected_version")).toBe("2");
        expect(sentForm().get("idempotency_key")).toBe(KEY);
    });

    const TOO_LARGE = "File terlalu besar untuk diunggah ke server. Coba file yang lebih kecil.";
    test("a 413 of the approve and the submit says the file is too large", async () => {
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(413, "Request Entity Too Large")).mockRejectedValueOnce(new ApiClientError(413, "Request Entity Too Large"));
        const approved = await poService.approvePurchaseOrder("po-a", { expected_version: 1, idempotency_key: KEY, document: file() }).catch((error: unknown) => error);
        const submitted = await poService.submitPurchaseOrder("po-a", { expected_version: 1, idempotency_key: KEY, document: file() }).catch((error: unknown) => error);
        for (const error of [approved, submitted]) {
            expect(error).toBeInstanceOf(ApiClientError);
            expect(error).toMatchObject({ status: 413, message: TOO_LARGE });
        }
    });

    test("getApprovalProgress() GETs /approval-progress and parses the steps", async () => {
        const steps = [{ key: "SUBMIT", group: null, label: "Submit", status: "DONE", actor_name: "Ani", at: "2026-12-29T01:00:00.000Z", detail: null }];
        apiFetchMock.mockResolvedValue({ steps } as never);
        const result = await poService.getApprovalProgress("po/a");
        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/po%2Fa/approval-progress", { method: "GET" }]]);
        expect(result.steps[0]).toMatchObject({ key: "SUBMIT", status: "DONE" });
    });

    test("getApprovalProgress() rejects an unknown step key", async () => {
        apiFetchMock.mockResolvedValue({ steps: [{ key: "OTHER", group: null, label: "x", status: "DONE", actor_name: null, at: null, detail: null }] } as never);
        await expect(poService.getApprovalProgress("po-a")).rejects.toThrow();
    });

    test("listApprovals() sends the kind and leaves it out when absent", async () => {
        apiFetchMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: {} } as never);
        await poService.listApprovals({ page: 1, take: 25, kind: "SPLIT" });
        expect(apiFetchMock.mock.lastCall![1]?.searchParams).toMatchObject({ kind: "SPLIT" });
        await poService.listApprovals({ page: 1, take: 25 });
        expect(apiFetchMock.mock.lastCall![1]?.searchParams).not.toHaveProperty("kind", expect.anything());
    });

    test("cancelPurchaseOrder() sends the idempotency key and returns the revision outcome", async () => {
        const outcome = { revision_slug: "rev-1", type: "CANCEL_REMAINDER", status: "PENDING", revision_no: null };
        apiFetchMock.mockResolvedValue({ ...po(), revision_outcome: outcome } as never);
        const body = {
            expected_version: 3, reason: "Batal", idempotency_key: KEY,
            cancellations: [{ item_slug: "item-1", cancel_qty: 5, allocation_cancellations: [], manual_cancel_qty: 5, cancel_unit: "LINE" as const }],
        };
        const isCurrent = () => true;
        const result = await poService.cancelPurchaseOrder("po a", body, isCurrent);
        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/po%20a/cancel", { method: "PATCH", json: body, isCurrent, throwOnUnknownOutcome: true }]]);
        expect(result.revision_outcome).toEqual(outcome);
    });

    test("amendPurchaseOrder() returns the revision outcome, and null when the response has none", async () => {
        const outcome = { revision_slug: "rev-2", type: "AMEND", status: "APPLIED", revision_no: 2 };
        apiFetchMock.mockResolvedValueOnce({ ...po(), revision_outcome: outcome } as never);
        const body = { expected_version: 1, reason: "Update", po_date: "2026-12-01", idempotency_key: KEY };
        expect((await poService.amendPurchaseOrder("po-a", body)).revision_outcome).toEqual(outcome);
        apiFetchMock.mockResolvedValueOnce(po() as never);
        expect((await poService.amendPurchaseOrder("po-a", body)).revision_outcome).toBeNull();
    });

    test("a malformed revision outcome is rejected", async () => {
        apiFetchMock.mockResolvedValue({ ...po(), revision_outcome: { revision_slug: "r", type: "AMEND", status: "APPLIED", revision_no: null } } as never);
        await expect(poService.amendPurchaseOrder("po-a", { expected_version: 1, reason: "Update", po_date: "2026-12-01", idempotency_key: KEY })).rejects.toThrow();
    });
});
