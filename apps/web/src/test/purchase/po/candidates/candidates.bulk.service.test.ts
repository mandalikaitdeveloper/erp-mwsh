import { describe, test, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/api", () => ({ apiFetch: vi.fn() }));

import { apiFetch } from "@/lib/api";
import * as candidatesService from "@/features/purchase/po/candidates/candidates.service";

const apiFetchMock = vi.mocked(apiFetch);
beforeEach(() => apiFetchMock.mockReset());

const workOrder = { id: 1, version: 2, status: "APPROVED", quantity: 10, approved_by: "a@b.c", approved_at: null };
const response = {
    approved_count: 1,
    failed_count: 1,
    results: [
        { work_order_id: 1, status: "APPROVED", code: null, message: null, work_order: workOrder },
        { work_order_id: 2, status: "FAILED", code: "NOT_DRAFT", message: "Work Order harus DRAFT untuk di-approve", work_order: null },
    ],
};

describe("approveCandidateWorkOrderBulk", () => {
    test.each([
        ["FRAGRANCE", "/purchase/po/candidates/fragrance/work-order/approve-bulk"],
        ["LOCAL", "/purchase/po/candidates/general/local/work-order/approve-bulk"],
        ["IMPORT", "/purchase/po/candidates/general/import/work-order/approve-bulk"],
    ] as const)("%s posts the rows to its own category path", async (scope, path) => {
        apiFetchMock.mockResolvedValueOnce(response);
        const body = { rows: [{ work_order_id: 1, expected_version: 1 }, { work_order_id: 2, expected_version: 3 }] };
        const result = await candidatesService.approveCandidateWorkOrderBulk(scope, body);
        expect(apiFetchMock.mock.calls).toEqual([[path, { method: "POST", json: body }]]);
        expect(result.results.map((row) => row.status)).toEqual(["APPROVED", "FAILED"]);
    });

    // Prodev BR21: the creator of a Prodev Work Order cannot approve it. The row fails; the other rows still pass.
    test("parses a FAILED row with the SELF_APPROVAL code next to an APPROVED row (BR21)", async () => {
        const message = "Pembuat Work Order Prodev tidak boleh meng-approve sendiri";
        apiFetchMock.mockResolvedValueOnce({
            approved_count: 1,
            failed_count: 1,
            results: [
                { work_order_id: 1, status: "APPROVED", code: null, message: null, work_order: workOrder },
                { work_order_id: 2, status: "FAILED", code: "SELF_APPROVAL", message, work_order: null },
            ],
        });
        const result = await candidatesService.approveCandidateWorkOrderBulk("LOCAL", {
            rows: [{ work_order_id: 1, expected_version: 1 }, { work_order_id: 2, expected_version: 1 }],
        });
        expect(result.approved_count).toBe(1);
        expect(result.results.map((row) => [row.work_order_id, row.status, row.code, row.message])).toEqual([
            [1, "APPROVED", null, null],
            [2, "FAILED", "SELF_APPROVAL", message],
        ]);
    });

    test("rejects a request over 100 rows before any call", () => {
        const rows = Array.from({ length: 101 }, (_, index) => ({ work_order_id: index + 1, expected_version: 1 }));
        expect(() => candidatesService.approveCandidateWorkOrderBulk("LOCAL", { rows })).toThrow();
        expect(apiFetchMock.mock.calls).toEqual([]);
    });

    test("rejects a malformed response", async () => {
        apiFetchMock.mockResolvedValueOnce({ approved_count: 1 });
        await expect(candidatesService.approveCandidateWorkOrderBulk("LOCAL", { rows: [{ work_order_id: 1, expected_version: 1 }] })).rejects.toThrow();
    });
});
