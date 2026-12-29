import { beforeEach, describe, expect, test, vi, type Mock } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/api")>()), apiFetch: vi.fn() }));

import { ApiClientError, apiFetch } from "@/lib/api";
import * as revisionService from "@/features/purchase/po/revision/revision.service";
import { WO_SINGLE_APPROVAL_FIELDS } from "../fixtures";

// PU3 T54 (BR21, BR29, FQ07): exact calls of the revision reads, the approve with files, the return, and the withdraw.
const KEY = "7b0c3f5e-2a1d-4c8b-9e6f-1a2b3c4d5e6f";
const apiFetchMock = apiFetch as Mock<typeof apiFetch>;
const pdf = (name: string): File => new File(["%PDF-1.4"], name, { type: "application/pdf" });
const sentForm = (): FormData => (apiFetchMock.mock.calls[0]![1] as { formData: FormData }).formData;

const row = {
    slug: "rev-1", type: "AMEND", status: "PENDING", revision_no: null, reason: "Harga naik",
    requested_by: "acc-1", requested_by_name: "Ani", requested_at: "2026-12-29T01:00:00.000Z",
    decided_by: null, decided_by_name: null, decided_at: null, close_reason: null, child_po: null,
};
const po = {
    ...WO_SINGLE_APPROVAL_FIELDS,
    slug: "po-a", po_number: "PO-202612-0001", supplier: { slug: "sup-a", code: "SUP-A", name: "Supplier A" },
    category: "LOCAL", source: "MANUAL", status: "ORDERED", currency: "IDR", exchange_rate: 1, exchange_rate_date: null,
    exchange_rate_history_id: null, rate_locked: false, version: 3, po_date: "2026-12-01T00:00:00.000Z",
    expected_delivery_date: null, notes: null, total_amount: 1000, total_amount_idr: 1000, supplier_payable_amount: 1000,
    supplier_payable_amount_idr: 1000, subtotal_amount: 1000, subtotal_amount_idr: 1000, payment_status: "UNPAID",
    ordered_by: "a@test.local", ordered_at: "2026-12-01T00:00:00.000Z", cancelled_by: null, cancelled_at: null,
    created_by: "a@test.local", updated_by: "a@test.local", created_at: "2026-12-01T00:00:00.000Z",
    updated_at: "2026-12-01T00:00:00.000Z", item_count: 0, ordered_qty: 0, net_received_qty: 0, missing_qty: 0,
    cancelled_qty: 0, open_qty: 0, items: [], receipts: [], timeline: [],
};

beforeEach(() => apiFetchMock.mockReset());

describe("revision reads", () => {
    test("listRevisions() GETs /:slug/revisions and parses the rows", async () => {
        apiFetchMock.mockResolvedValue({ items: [row] } as never);
        const result = await revisionService.listRevisions("po/a");
        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/po%2Fa/revisions", { method: "GET" }]]);
        expect(result.items[0]).toMatchObject({ slug: "rev-1", status: "PENDING" });
    });

    test("listRevisions() rejects a malformed row", async () => {
        apiFetchMock.mockResolvedValue({ items: [{ slug: "x" }] } as never);
        await expect(revisionService.listRevisions("po-a")).rejects.toThrow();
    });

    test("getRevision() GETs /:slug/revisions/:revision_slug and parses the detail", async () => {
        const detail = { ...row, changes: [{ group: "LINE", key: "unit_price", label: "Harga", line_slug: "poi-a", before: 10000, after: 9500 }], proposed: null, split: null, viewer_can_decide: true, viewer_can_withdraw: false };
        apiFetchMock.mockResolvedValue(detail as never);
        const result = await revisionService.getRevision("po/a", "rev/1");
        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/po%2Fa/revisions/rev%2F1", { method: "GET" }]]);
        expect(result.changes[0]).toMatchObject({ key: "unit_price", before: 10000, after: 9500 });
        expect(result.viewer_can_decide).toBe(true);
    });
});

describe("approveRevision()", () => {
    const guard = () => true;

    test("sends FormData with document and the key, no document_b, no JSON body", async () => {
        apiFetchMock.mockResolvedValue(po as never);
        const document = pdf("ttd.pdf");
        await revisionService.approveRevision("po/a", "rev/1", { idempotency_key: KEY, document }, guard);
        expect(apiFetchMock.mock.calls).toHaveLength(1);
        const [path, options] = apiFetchMock.mock.calls[0]!;
        expect(path).toBe("/purchase/po/po%2Fa/revisions/rev%2F1/approve");
        expect(options).toEqual({ method: "POST", formData: expect.any(FormData), isCurrent: guard, throwOnUnknownOutcome: true });
        expect(options).not.toHaveProperty("json");
        expect([...sentForm().keys()].sort()).toEqual(["document", "idempotency_key"]);
        expect(sentForm().get("document")).toBe(document);
        expect(sentForm().get("idempotency_key")).toBe(KEY);
    });

    test("a split sends document and document_b", async () => {
        apiFetchMock.mockResolvedValue(po as never);
        const document = pdf("a.pdf");
        const document_b = pdf("b.pdf");
        await revisionService.approveRevision("po-a", "rev-1", { idempotency_key: KEY, document, document_b });
        expect([...sentForm().keys()].sort()).toEqual(["document", "document_b", "idempotency_key"]);
        expect(sentForm().get("document")).toBe(document);
        expect(sentForm().get("document_b")).toBe(document_b);
    });

    test("a cancel of the open quantity sends only the key as multipart", async () => {
        apiFetchMock.mockResolvedValue(po as never);
        await revisionService.approveRevision("po-a", "rev-1", { idempotency_key: KEY });
        expect([...sentForm().keys()]).toEqual(["idempotency_key"]);
    });

    test("parses the PO detail of the answer", async () => {
        apiFetchMock.mockResolvedValue(po as never);
        const result = await revisionService.approveRevision("po-a", "rev-1", { idempotency_key: KEY, document: pdf("a.pdf") });
        expect(result).toMatchObject({ slug: "po-a", version: 3 });
    });

    test("a 413 says the file is too large", async () => {
        apiFetchMock.mockRejectedValueOnce(new ApiClientError(413, "Request Entity Too Large"));
        const error = await revisionService.approveRevision("po-a", "rev-1", { idempotency_key: KEY, document: pdf("a.pdf") }).catch((caught: unknown) => caught);
        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 413, message: "File terlalu besar untuk diunggah ke server. Coba file yang lebih kecil." });
    });
});

describe("returnRevision() and withdrawRevision()", () => {
    const guard = () => true;

    test("the return sends JSON with the reason and the key", async () => {
        apiFetchMock.mockResolvedValue(po as never);
        await revisionService.returnRevision("po/a", "rev/1", { reason: "Harga salah", idempotency_key: KEY }, guard);
        expect(apiFetchMock.mock.calls).toEqual([
            ["/purchase/po/po%2Fa/revisions/rev%2F1/return", { method: "POST", json: { reason: "Harga salah", idempotency_key: KEY }, isCurrent: guard, throwOnUnknownOutcome: true }],
        ]);
    });

    test("the withdraw sends JSON with the reason and the key", async () => {
        apiFetchMock.mockResolvedValue(po as never);
        await revisionService.withdrawRevision("po/a", "rev/1", { reason: "Salah input", idempotency_key: KEY }, guard);
        expect(apiFetchMock.mock.calls).toEqual([
            ["/purchase/po/po%2Fa/revisions/rev%2F1/withdraw", { method: "POST", json: { reason: "Salah input", idempotency_key: KEY }, isCurrent: guard, throwOnUnknownOutcome: true }],
        ]);
    });
});
