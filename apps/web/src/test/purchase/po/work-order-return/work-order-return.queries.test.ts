// T61 (BR10, ui.md → Kembalikan WO ke PPIC): the preview keys on its whole input and reads again each time (staleTime 0).
import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RequestPurchaseOrderWorkOrderReturnPreviewDTO } from "@erp/shared/purchase/po/work-order-return/work-order-return.schema";

const previewMock = vi.fn();
vi.mock("@/features/purchase/po/work-order-return/work-order-return.service", () => ({ previewWorkOrderReturn: (...args: unknown[]) => previewMock(...args) }));

import { WORK_ORDER_RETURN_KEY, workOrderReturnQueries } from "@/features/purchase/po/work-order-return/work-order-return.queries";

const BODY: RequestPurchaseOrderWorkOrderReturnPreviewDTO = { expected_version: 3, work_order_ids: [101] };

beforeEach(() => previewMock.mockReset());

describe("work order return query factory", () => {
    it("nests the key under the feature root", () => {
        expect(workOrderReturnQueries.preview("po-a", BODY).queryKey[0]).toBe(WORK_ORDER_RETURN_KEY);
    });

    it("keys the preview on the whole input: the PO, the version, and the WO ids", () => {
        const key = workOrderReturnQueries.preview("po-a", BODY).queryKey;
        expect(workOrderReturnQueries.preview("po-a", { ...BODY }).queryKey).toEqual(key);
        expect(workOrderReturnQueries.preview("po-b", BODY).queryKey).not.toEqual(key);
        expect(workOrderReturnQueries.preview("po-a", { ...BODY, expected_version: 4 }).queryKey).not.toEqual(key);
        expect(workOrderReturnQueries.preview("po-a", { ...BODY, work_order_ids: [101, 102] }).queryKey).not.toEqual(key);
    });

    it("BR10: the preview reads again each time (staleTime 0) and sends the input once per read", async () => {
        previewMock.mockResolvedValue({ work_orders: [], lines: [], draft_deleted: false });
        const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
        const options = workOrderReturnQueries.preview("po-a", BODY);

        expect(options.staleTime).toBe(0);
        await client.query(options);
        await client.query(options);

        expect(previewMock.mock.calls).toEqual([["po-a", BODY], ["po-a", BODY]]);
    });
});
