import { describe, test, expect } from "vitest";
import {
    BULK_APPROVE_MAX_ROWS,
    summarizeBulkApprove,
    bulkApproveToast,
} from "@/features/purchase/po/candidates/candidates.bulk";

const response = {
    approved_count: 1,
    failed_count: 2,
    results: [
        { work_order_id: 1, status: "APPROVED" as const, code: null, message: null, work_order: { id: 1, version: 2, status: "APPROVED" as const, quantity: 10, approved_by: "a@b.c", approved_at: null } },
        { work_order_id: 2, status: "FAILED" as const, code: "NOT_DRAFT" as const, message: "Work Order harus DRAFT untuk di-approve", work_order: null },
        { work_order_id: 3, status: "FAILED" as const, code: "STALE_RM_WORK_ORDER" as const, message: "Work Order berubah. Muat ulang sebelum approve", work_order: null },
    ],
};

describe("bulk approve summary (AC25)", () => {
    test("caps a selection at 100 rows", () => {
        expect(BULK_APPROVE_MAX_ROWS).toBe(100);
    });

    test("lists approved ids and maps each failed row to its message", () => {
        const summary = summarizeBulkApprove(response);
        expect(summary.approvedIds).toEqual([1]);
        expect(summary.failedIds).toEqual([2, 3]);
        expect(summary.failureById.get(2)).toBe("Work Order harus DRAFT untuk di-approve");
        expect(summary.failureById.get(3)).toBe("Work Order berubah. Muat ulang sebelum approve");
        expect(summary.failureById.has(1)).toBe(false);
    });

    test("toast reads 'n disetujui, m gagal'", () => {
        expect(bulkApproveToast(response)).toBe("1 disetujui, 2 gagal");
    });

    test("an all-approved result has no failures", () => {
        const summary = summarizeBulkApprove({ approved_count: 1, failed_count: 0, results: [response.results[0]!] });
        expect(summary.failedIds).toEqual([]);
        expect(summary.failureById.size).toBe(0);
    });
});
