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
