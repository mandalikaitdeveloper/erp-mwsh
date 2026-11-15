import { beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as receiptService from "@/features/purchase/po/receipt/receipt.service";

const apiFetchMock = vi.mocked(apiFetch);
const KEY = "0b9f6f3e-5a2b-4b44-9d5e-1f6f5a3c7a10";

describe("general receipt service (IM25)", () => {
    beforeEach(() => {
        apiFetchMock.mockReset();
    });

    test("receiveGeneral() POSTs the lines to /purchase/po/:slug/general-receipts", async () => {
        apiFetchMock.mockResolvedValue({ slug: "rcv-1" } as never);
        const body = { idempotency_key: KEY, notes: null, items: [{ po_item_slug: "poi-a", qty: 3 }] };

        await receiptService.receiveGeneral("po-a", body);

        expect(apiFetchMock.mock.calls).toEqual([
            ["/purchase/po/po-a/general-receipts", { method: "POST", json: body }],
        ]);
    });

    test("receiveGeneral() encodes the PO slug", async () => {
        apiFetchMock.mockResolvedValue(null as never);

        await receiptService.receiveGeneral("po a/1", { idempotency_key: KEY, items: [{ po_item_slug: "poi-a", qty: 1 }] });

        expect(apiFetchMock.mock.calls[0]?.[0]).toBe("/purchase/po/po%20a%2F1/general-receipts");
    });

    test("reverseGeneral() POSTs the reason to /purchase/po/:slug/general-receipts/:receipt_slug/reverse", async () => {
        apiFetchMock.mockResolvedValue(null as never);
        const body = { idempotency_key: KEY, reason: "Salah input" };

        await receiptService.reverseGeneral("po-a", "rcv-1", body);

        expect(apiFetchMock.mock.calls).toEqual([
            ["/purchase/po/po-a/general-receipts/rcv-1/reverse", { method: "POST", json: body }],
        ]);
    });

    test("a failed call bubbles the ApiClientError to the hook", async () => {
        apiFetchMock.mockRejectedValue(new Error("boom"));

        await expect(receiptService.reverseGeneral("po-a", "rcv-1", { idempotency_key: KEY, reason: "x" })).rejects.toThrow("boom");
    });
});
