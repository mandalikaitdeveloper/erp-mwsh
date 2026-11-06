import { describe, test, expect } from "vitest";
import {
    BULK_APPROVE_MAX_ROWS,
    EMPTY_BULK_SELECTION,
    allEligibleSelected,
    bulkRowState,
    bulkSelectionCategory,
    candidateBulkCandidate,
    deselectRows,
    retainFailedRows,
    selectEligibleRows,
    toBulkRequest,
    toggleBulkRow,
    type BulkApproveCandidate,
} from "@/features/purchase/po/candidates/candidates.bulk";

const local = (id: number): BulkApproveCandidate => ({ key: `rm-${id}`, workOrderId: id, version: 1, category: "LOCAL" });
const imported = (id: number): BulkApproveCandidate => ({ key: `rm-${id}`, workOrderId: id, version: 1, category: "IMPORT" });
const many = (count: number, from = 1): BulkApproveCandidate[] => Array.from({ length: count }, (_, index) => local(from + index));

describe("toggleBulkRow", () => {
    test("adds and removes a row", () => {
        const one = toggleBulkRow(EMPTY_BULK_SELECTION, local(1));
        expect([...one.keys()]).toEqual(["rm-1"]);
        expect(toggleBulkRow(one, local(1)).size).toBe(0);
    });

    test("does not mutate the previous selection", () => {
        const one = toggleBulkRow(EMPTY_BULK_SELECTION, local(1));
        toggleBulkRow(one, local(2));
        expect(one.size).toBe(1);
    });
});

describe("one category per selection (AC24)", () => {
    test("rows of another category are disabled while a selection exists", () => {
        const selection = toggleBulkRow(EMPTY_BULK_SELECTION, local(1));
        expect(bulkRowState(selection, local(2))).toBe("selectable");
        expect(bulkRowState(selection, imported(3))).toBe("other-category");
        expect(toggleBulkRow(selection, imported(3))).toBe(selection);
    });

    test("any category is selectable while the selection is empty", () => {
        expect(bulkRowState(EMPTY_BULK_SELECTION, imported(3))).toBe("selectable");
        expect(bulkSelectionCategory(EMPTY_BULK_SELECTION)).toBeNull();
        expect(bulkSelectionCategory(toggleBulkRow(EMPTY_BULK_SELECTION, imported(3)))).toBe("IMPORT");
    });
});

describe("100 row cap (AC24)", () => {
    test("the 101st row is disabled with the limit state; selected rows can still be unchecked", () => {
        const full = selectEligibleRows(EMPTY_BULK_SELECTION, many(150));
        expect(full.size).toBe(BULK_APPROVE_MAX_ROWS);
        expect(bulkRowState(full, local(101))).toBe("limit");
        expect(toggleBulkRow(full, local(101))).toBe(full);
        expect(bulkRowState(full, local(1))).toBe("selected");
        expect(toggleBulkRow(full, local(1)).size).toBe(99);
    });

    test("select all takes the first 100 eligible rows of the view, in view order, with no batch split", () => {
        const selection = selectEligibleRows(EMPTY_BULK_SELECTION, many(120));
        expect([...selection.values()].map((row) => row.workOrderId)).toEqual(many(100).map((row) => row.workOrderId));
        expect(toBulkRequest(selection).rows).toHaveLength(100);
    });

    test("select all keeps the category of the existing selection and skips other categories", () => {
        const start = toggleBulkRow(EMPTY_BULK_SELECTION, imported(9));
        const next = selectEligibleRows(start, [local(1), imported(10), local(2), imported(11)]);
        expect([...next.keys()]).toEqual(["rm-9", "rm-10", "rm-11"]);
    });

    test("select all on an empty selection takes the category of the first eligible row", () => {
        const next = selectEligibleRows(EMPTY_BULK_SELECTION, [imported(10), local(1), imported(11)]);
        expect([...next.keys()]).toEqual(["rm-10", "rm-11"]);
    });
});

describe("select all header state", () => {
    test("allEligibleSelected is true only when every capped eligible row of the view is selected", () => {
        const view = many(3);
        expect(allEligibleSelected(EMPTY_BULK_SELECTION, view)).toBe(false);
        expect(allEligibleSelected(selectEligibleRows(EMPTY_BULK_SELECTION, view), view)).toBe(true);
        expect(allEligibleSelected(EMPTY_BULK_SELECTION, [])).toBe(false);
    });

    test("deselectRows removes only the rows of the view", () => {
        const selection = selectEligibleRows(EMPTY_BULK_SELECTION, many(3));
        expect([...deselectRows(selection, [local(1), local(2)]).keys()]).toEqual(["rm-3"]);
    });
});

describe("toBulkRequest", () => {
    test("sends the work order id and version of each selected row in selection order", () => {
        const selection = toggleBulkRow(toggleBulkRow(EMPTY_BULK_SELECTION, { ...local(5), version: 4 }), local(2));
        expect(toBulkRequest(selection)).toEqual({ rows: [{ work_order_id: 5, expected_version: 4 }, { work_order_id: 2, expected_version: 1 }] });
    });
});

describe("retainFailedRows (AC25)", () => {
    test("approved rows leave the selection; failed rows keep their checkbox", () => {
        const selection = selectEligibleRows(EMPTY_BULK_SELECTION, many(3));
        const next = retainFailedRows(selection, [2]);
        expect([...next.keys()]).toEqual(["rm-2"]);
    });

    test("an all-approved result empties the selection", () => {
        expect(retainFailedRows(selectEligibleRows(EMPTY_BULK_SELECTION, many(2)), []).size).toBe(0);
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

        const picked = selectEligibleRows(EMPTY_BULK_SELECTION, [prodev!]);
        expect([...picked.keys()]).toEqual(["22"]);
        expect(bulkRowState(picked, general!)).toBe("selectable");
    });

    test("an APPROVED Work Order is not eligible", () => {
        expect(candidateBulkCandidate({ ...base, work_order_status: "APPROVED" }, "LOCAL")).toBeNull();
    });

    test("a Work Order with an open correction is not eligible", () => {
        const correction = { quantity: 5, reason: null, version: 1, updated_by: null, updated_at: null };
        expect(candidateBulkCandidate({ ...base, correction }, "LOCAL")).toBeNull();
    });
});
