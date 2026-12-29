// T61 (api.md → Work order return): each service function calls its path with the contract body, and nothing else.
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
    RequestPurchaseOrderWorkOrderReturnDTO,
    RequestPurchaseOrderWorkOrderReturnPreviewDTO,
    ResponsePurchaseOrderWorkOrderReturnDTO,
    ResponsePurchaseOrderWorkOrderReturnPreviewDTO,
} from "@erp/shared/purchase/po/work-order-return/work-order-return.schema";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as returnService from "@/features/purchase/po/work-order-return/work-order-return.service";

const apiFetchMock = vi.mocked(apiFetch);
afterEach(() => vi.resetAllMocks());

const KEY = "0b0f1a52-5d0e-4a39-9d3f-0e8f3a9a7c11";
const PREVIEW: RequestPurchaseOrderWorkOrderReturnPreviewDTO = { expected_version: 3, work_order_ids: [101] };
const WRITE: RequestPurchaseOrderWorkOrderReturnDTO = { ...PREVIEW, reason: "Qty berubah", idempotency_key: KEY };
const PREVIEW_RESPONSE: ResponsePurchaseOrderWorkOrderReturnPreviewDTO = {
    work_orders: [{ work_order_id: 101, item_name: "Botol 30 ml", unit: "pcs", allocated_qty: "100", outcome: "RETURNED" }],
    lines: [{ line_slug: "line-a", item_name: "Botol 30 ml", ordered_qty_before: "100", ordered_qty_after: "0", removed: true }],
    draft_deleted: false,
};
const WRITE_RESPONSE: ResponsePurchaseOrderWorkOrderReturnDTO = { po: { slug: "po-a", version: 4, deleted: false }, returned_work_order_ids: [101], replayed: false };

describe("work order return service transport (api.md → Work order return)", () => {
    it("BR10: the preview is a POST with the version and the WO ids, without reason and key", async () => {
        apiFetchMock.mockResolvedValueOnce(PREVIEW_RESPONSE);

        const response = await returnService.previewWorkOrderReturn("po-a", PREVIEW);

        expect(response).toEqual(PREVIEW_RESPONSE);
        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/po-a/work-order-returns/preview", { method: "POST", json: PREVIEW }]]);
    });

    it("FS: the slug is one encoded path segment in both calls", async () => {
        apiFetchMock.mockResolvedValueOnce(PREVIEW_RESPONSE).mockResolvedValueOnce(WRITE_RESPONSE);

        await returnService.previewWorkOrderReturn("a/../b?c", PREVIEW);
        await returnService.returnWorkOrders("a/../b?c", WRITE);

        expect(apiFetchMock.mock.calls.map((call) => call[0])).toEqual([
            "/purchase/po/a%2F..%2Fb%3Fc/work-order-returns/preview",
            "/purchase/po/a%2F..%2Fb%3Fc/work-order-returns",
        ]);
    });

    it("BR9: the write is a POST with the reason and the key, the identity guard, and the lost-answer error (FS12)", async () => {
        apiFetchMock.mockResolvedValueOnce(WRITE_RESPONSE);
        const isCurrent = vi.fn(() => true);

        const response = await returnService.returnWorkOrders("po-a", WRITE, isCurrent);

        expect(response).toEqual(WRITE_RESPONSE);
        expect(apiFetchMock.mock.calls).toEqual([["/purchase/po/po-a/work-order-returns", { method: "POST", json: WRITE, isCurrent, throwOnUnknownOutcome: true }]]);
    });

    it("a deleted draft answers with version null and is a valid answer", async () => {
        const deleted: ResponsePurchaseOrderWorkOrderReturnDTO = { po: { slug: "po-a", version: null, deleted: true }, returned_work_order_ids: [101], replayed: true };
        apiFetchMock.mockResolvedValueOnce(deleted);

        await expect(returnService.returnWorkOrders("po-a", WRITE)).resolves.toEqual(deleted);
    });

    it("an answer that does not match the contract throws: the outcome stays uncertain, never a false success", async () => {
        apiFetchMock.mockResolvedValueOnce({ po: { slug: "po-a" }, returned_work_order_ids: [] });

        await expect(returnService.returnWorkOrders("po-a", WRITE)).rejects.toThrow();
    });
});
