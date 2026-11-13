import { describe, test, expect } from "vitest";
import {
    candidateBulkCandidate,
    toBulkRequest,
    type BulkApproveCandidate,
    type BulkSelection,
} from "@/features/purchase/po/candidates/candidates.bulk";

const local = (id: number): BulkApproveCandidate => ({ key: `rm-${id}`, workOrderId: id, version: 1, category: "LOCAL" });

describe("toBulkRequest", () => {
    test("sends the work order id and version of each selected row in selection order", () => {
        const selection: BulkSelection = new Map([["rm-5", { ...local(5), version: 4 }], ["rm-2", local(2)]]);
        expect(toBulkRequest(selection)).toEqual({ rows: [{ work_order_id: 5, expected_version: 4 }, { work_order_id: 2, expected_version: 1 }] });
    });
});

describe("candidateBulkCandidate", () => {
    const base = {
        rm_slug: "rm-a", work_order_id: 7, work_order_version: 3, work_order_status: "DRAFT" as const, correction: null,
    };

    test("a DRAFT Work Order without a correction is eligible in the screen's category", () => {
        expect(candidateBulkCandidate(base, "FRAGRANCE")).toEqual({ key: "7", workOrderId: 7, version: 3, category: "FRAGRANCE" });
    });

    test("keys the row by Work Order, so a General and a Prodev Work Order of one RM stay two rows", () => {
        const general = candidateBulkCandidate({ ...base, work_order_id: 11 }, "LOCAL");
        const prodev = candidateBulkCandidate({ ...base, work_order_id: 22 }, "LOCAL");
        expect(general?.key).not.toBe(prodev?.key);
    });

    test("an APPROVED Work Order is not eligible", () => {
        expect(candidateBulkCandidate({ ...base, work_order_status: "APPROVED" }, "LOCAL")).toBeNull();
    });

    test("a Work Order with an open correction is not eligible", () => {
        const correction = { quantity: 5, reason: null, version: 1, updated_by: null, updated_at: null };
        expect(candidateBulkCandidate({ ...base, correction }, "LOCAL")).toBeNull();
    });
});
