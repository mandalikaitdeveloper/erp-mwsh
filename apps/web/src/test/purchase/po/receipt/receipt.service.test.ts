import { describe, test, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as receiptService from "@/features/purchase/po/receipt/receipt.service";

const apiFetchMock = vi.mocked(apiFetch);

const receipt = {
    slug: "receipt-1",
    receipt_number: "RCV-202608-0001",
    po_slug: "po-a",
    warehouse: { slug: "wh-a", name: "Warehouse A" },
    type: "RECEIPT",
    receipt_date: "2026-08-11T00:00:00.000Z",
    original_receipt_date: null,
    original_period_month: null,
    notes: null,
    created_by: "a@test.local",
    created_at: "2026-08-11T00:00:00.000Z",
    items: [],
    po_version: 2,
};

describe("purchaseReceiptService", () => {
    beforeEach(() => apiFetchMock.mockReset());

    test("create() POSTs to /purchase/po/:slug/receipts", async () => {
        apiFetchMock.mockResolvedValue(receipt as never);
        await receiptService.create("po-a", {
            expected_version: 1,
            idempotency_key: crypto.randomUUID(),
            warehouse_slug: "wh-a",
            receipt_date: "2026-08-11T00:00:00.000Z",
            items: [{ po_item_slug: "item-1", qty: 5 }],
        });
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/purchase/po/po-a/receipts",
            expect.objectContaining({ method: "POST", json: expect.any(Object) }),
        );
    });

    test("create() parses the shared response schema", async () => {
        apiFetchMock.mockResolvedValue(receipt as never);
        const result = await receiptService.create("po-a", {
            expected_version: 1,
            idempotency_key: crypto.randomUUID(),
            warehouse_slug: "wh-a",
            receipt_date: "2026-08-11T00:00:00.000Z",
            items: [{ po_item_slug: "item-1", qty: 5 }],
        });
        expect(result.receipt_number).toBe("RCV-202608-0001");
    });

    test("create() rejects a malformed success payload", async () => {
        apiFetchMock.mockResolvedValue({ slug: "x" } as never);
        await expect(receiptService.create("po-a", {
            expected_version: 1,
            idempotency_key: crypto.randomUUID(),
            warehouse_slug: "wh-a",
            receipt_date: "2026-08-11T00:00:00.000Z",
            items: [{ po_item_slug: "item-1", qty: 5 }],
        })).rejects.toThrow();
    });

    test("create() never replaces the caller-provided idempotency key", async () => {
        const key = crypto.randomUUID();
        apiFetchMock.mockResolvedValue(receipt as never);
        await receiptService.create("po-a", {
            expected_version: 1,
            idempotency_key: key,
            warehouse_slug: "wh-a",
            receipt_date: "2026-08-11T00:00:00.000Z",
            items: [{ po_item_slug: "item-1", qty: 5 }],
        });
        const call = apiFetchMock.mock.calls[0]![1] as { json: { idempotency_key: string } };
        expect(call.json.idempotency_key).toBe(key);
    });

    test("reverse() POSTs to /purchase/po/receipts/:receipt_slug/reverse", async () => {
        apiFetchMock.mockResolvedValue({ ...receipt, type: "REVERSAL" } as never);
        await receiptService.reverse("receipt-1", {
            expected_version: 2,
            idempotency_key: crypto.randomUUID(),
            receipt_item_slug: "rcv-item-1",
            reason: "Koreksi",
        });
        expect(apiFetchMock).toHaveBeenCalledWith(
            "/purchase/po/receipts/receipt-1/reverse",
            expect.objectContaining({ method: "POST", json: expect.any(Object) }),
        );
    });

    test("reverse() rejects a malformed success payload", async () => {
        apiFetchMock.mockResolvedValue({ foo: "bar" } as never);
        await expect(receiptService.reverse("receipt-1", {
            expected_version: 2,
            idempotency_key: crypto.randomUUID(),
            receipt_item_slug: "rcv-item-1",
            reason: "Koreksi",
        })).rejects.toThrow();
    });
});