import { describe, expect, test } from "vitest";
import {
    BULK_APPROVE_MAX_ROWS,
    bulkApproveActionLabel,
    bulkApproveCategories,
    confirmBulkApprove,
    isBulkReviewCurrent,
    toBulkRequest,
    type BulkApproveReviewRow,
} from "@/features/purchase/po/candidates/candidates.bulk";

// wo-single-approval AC24, AC25, AB8: one review rule for Recommendation and Purchase Draft.
const row = (id: number, category: BulkApproveReviewRow["category"] = "LOCAL", version = 1): BulkApproveReviewRow => ({
    key: `rm-${id}`, workOrderId: id, version, category, name: `RM ${id}`, code: `C-${id}`, quantity: id * 10,
});
const rows = (count: number, category: BulkApproveReviewRow["category"] = "LOCAL", start = 1) =>
    Array.from({ length: count }, (_, i) => row(start + i, category));

describe("bulkApproveActionLabel", () => {
    test("says Setujui n WO for 1 to 100 eligible WO of one category", () => {
        expect(bulkApproveActionLabel(rows(1))).toBe("Setujui 1 WO");
        expect(bulkApproveActionLabel(rows(BULK_APPROVE_MAX_ROWS))).toBe("Setujui 100 WO");
    });

    test("says Tinjau persetujuan WO above 100 or with several categories", () => {
        expect(bulkApproveActionLabel(rows(101))).toBe("Tinjau persetujuan WO");
        expect(bulkApproveActionLabel([...rows(2), ...rows(1, "IMPORT", 50)])).toBe("Tinjau persetujuan WO");
    });

    test("returns null when nothing is eligible", () => {
        expect(bulkApproveActionLabel([])).toBeNull();
    });
});

describe("bulkApproveCategories", () => {
    test("lists each category once, in first-seen order", () => {
        expect(bulkApproveCategories([row(1, "IMPORT"), row(2, "LOCAL"), row(3, "IMPORT")])).toEqual(["IMPORT", "LOCAL"]);
    });
});

describe("confirmBulkApprove", () => {
    test("takes the first 100 WO of the chosen category and counts the rest", () => {
        const eligible = [...rows(101), ...rows(3, "IMPORT", 500)];
        const result = confirmBulkApprove(eligible, "LOCAL");
        expect(result.confirmed).toHaveLength(100);
        expect(result.confirmed[0]?.workOrderId).toBe(1);
        expect(result.confirmed[99]?.workOrderId).toBe(100);
        expect(result.overLimitCount).toBe(1);
        expect(result.otherCategoryCount).toBe(3);
        expect(toBulkRequest(new Map(result.confirmed.map((r) => [r.key, r]))).rows).toHaveLength(100);
    });

    test("with no category chosen, confirms nothing", () => {
        expect(confirmBulkApprove(rows(2), null)).toEqual({ confirmed: [], overLimitCount: 0, otherCategoryCount: 2 });
    });
});

describe("isBulkReviewCurrent (AB8)", () => {
    test("is true while every confirmed WO keeps its id, version, and category", () => {
        expect(isBulkReviewCurrent(rows(2), rows(3))).toBe(true);
    });

    test("is false when a confirmed WO has a new version or left the eligible rows", () => {
        expect(isBulkReviewCurrent([row(1), row(2)], [row(1), row(2, "LOCAL", 2)])).toBe(false);
        expect(isBulkReviewCurrent([row(1), row(2)], [row(1)])).toBe(false);
    });
});
