import { describe, test, expect } from "vitest";
import { lineReasonKind } from "@/features/purchase/po/components/form/po-line-reason";

const allocation = (qty: string) => ({ work_order_id: 1, allocated_qty: qty });

describe("lineReasonKind (BR6, AC28)", () => {
    test("a Work Order line needs the WO reason when its quantity differs from the open WO quantity", () => {
        // WO 100, another PO holds 30: the open quantity is 70.
        expect(lineReasonKind({ orderedQty: "80", allocations: [allocation("70")], woOpenQty: 70 })).toBe("wo");
        expect(lineReasonKind({ orderedQty: "70", allocations: [allocation("70")], woOpenQty: 70 })).toBeNull();
    });

    test("a partial take also needs a reason (80 of 100), even with no extra manual quantity", () => {
        expect(lineReasonKind({ orderedQty: "80", allocations: [allocation("80")], woOpenQty: 100 })).toBe("wo");
    });

    test("compares numbers, not text", () => {
        expect(lineReasonKind({ orderedQty: "70.00", allocations: [allocation("70")], woOpenQty: 70 })).toBeNull();
    });

    test("a line with no allocation keeps today's rule: a reason for manual quantity", () => {
        expect(lineReasonKind({ orderedQty: "10", allocations: [], woOpenQty: null })).toBe("manual");
        expect(lineReasonKind({ orderedQty: "10", allocations: [], woOpenQty: 5 })).toBe("manual");
    });

    test("without wo_open_qty (an old response) an allocation line falls back to the manual rule", () => {
        expect(lineReasonKind({ orderedQty: "80", allocations: [allocation("70")], woOpenQty: null })).toBe("manual");
        expect(lineReasonKind({ orderedQty: "70", allocations: [allocation("70")], woOpenQty: null })).toBeNull();
    });

    test("an unfinished quantity needs no reason yet", () => {
        expect(lineReasonKind({ orderedQty: "", allocations: [allocation("70")], woOpenQty: 70 })).toBeNull();
        expect(lineReasonKind({ orderedQty: "abc", allocations: [], woOpenQty: null })).toBeNull();
    });
});
