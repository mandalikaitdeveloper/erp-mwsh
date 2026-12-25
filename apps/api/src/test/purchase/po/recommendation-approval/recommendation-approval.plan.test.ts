import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import {
    MAX_LINES_PER_DRAFT_PO, countDraftPos, minBuyNotesOf, planDraftPos, type PlanLine,
} from "../../../../modules/application/purchase/po/recommendation-approval/recommendation-approval.plan.shared.js";

// T35: the grouping plan of the approve and its preview (flow.md → Approve algorithm, steps 4 and 5; BR9, BR10, BR11).
// The plan is a pure function of the lines, so these cases need no database. The service tests prove the same counts
// through the preview.
let workOrderCounter = 0;
const line = (item: string, options: Partial<PlanLine> = {}): PlanLine => {
    workOrderCounter += 1;
    return {
        workOrderId: options.workOrderId ?? workOrderCounter,
        itemId: `item-${item}`, sku: `SKU-${item}`, name: `Item ${item}`,
        supplierId: 1, currency: "IDR", priority: "NON_PRIORITY",
        quantity: new Prisma.Decimal(10), minBuy: null, month: 1, year: 2027,
        ...options,
    };
};
const many = (count: number, make: (index: number) => PlanLine): PlanLine[] => Array.from({ length: count }, (_, index) => make(index));

describe("planDraftPos counts (BR9)", () => {
    test("AC10: supplier A has 3 PRIORITY and 5 NON_PRIORITY IDR lines, supplier B has 2 NON_PRIORITY; Merge gives 2 Draft POs, Separate gives 3", () => {
        const lines = [
            ...many(3, (index) => line(`AP${index}`, { supplierId: 1, priority: "PRIORITY" })),
            ...many(5, (index) => line(`AN${index}`, { supplierId: 1 })),
            ...many(2, (index) => line(`BN${index}`, { supplierId: 2 })),
        ];

        expect(countDraftPos(lines)).toEqual({ merge: 2, separate: 3 });
    });

    test("AC10b: supplier A prices item X in IDR and item Y in USD; Merge gives 2 Draft POs of one currency each, Separate also 2", () => {
        const lines = [line("X", { currency: "IDR" }), line("Y", { currency: "USD" })];

        expect(countDraftPos(lines)).toEqual({ merge: 2, separate: 2 });
        const slots = planDraftPos(lines, "MERGE");
        expect(slots.map((slot) => [slot.supplierId, slot.currency, slot.lines.length])).toEqual([[1, "IDR", 1], [1, "USD", 1]]);
    });

    test("AC10c: 130 NON_PRIORITY IDR lines of one supplier give 2 Draft POs of 100 and 30 lines, for Merge and Separate", () => {
        const lines = many(130, (index) => line(`C${String(index).padStart(3, "0")}`));

        expect(MAX_LINES_PER_DRAFT_PO).toBe(100);
        expect(countDraftPos(lines)).toEqual({ merge: 2, separate: 2 });
        expect(planDraftPos(lines, "MERGE").map((slot) => slot.lines.length)).toEqual([100, 30]);
    });

    test("AC11: 3 lines of FP_LOCAL and 2 lines of TESTER for supplier A merge into 1 Draft PO of 5 lines (the plan never reads the group)", () => {
        const lines = [...many(3, (index) => line(`F${index}`)), ...many(2, (index) => line(`T${index}`))];

        const slots = planDraftPos(lines, "MERGE");
        expect(slots).toHaveLength(1);
        expect(slots[0]?.lines).toHaveLength(5);
    });

    test("AC42: lines of January and February 2027 of one supplier and currency merge into one Draft PO that holds both months", () => {
        const lines = [line("M1", { month: 1 }), line("M2", { month: 2 })];

        const slots = planDraftPos(lines, "MERGE");
        expect(slots).toHaveLength(1);
        expect(slots[0]?.lines.map((item) => item.month).sort()).toEqual([1, 2]);
    });
});

describe("planDraftPos slots (BR11, flow.md step 5)", () => {
    test("Given the same item in two WOs, then the lower WO id is in the first Draft PO and the higher in the next one of the same key", () => {
        const lines = [line("S", { workOrderId: 900 }), line("S", { workOrderId: 800 }), line("O", { workOrderId: 850 })];

        const slots = planDraftPos(lines, "MERGE");
        const ids = (index: number) => (slots[index]?.lines.map((item) => item.workOrderId) ?? []).sort((left, right) => left - right);
        expect(slots).toHaveLength(2);
        expect(ids(0)).toEqual([800, 850]);
        expect(ids(1)).toEqual([900]);
    });

    test("Given 150 items and a second WO of the first item, then the second WO takes the next slot that has room and no such item", () => {
        const lines = [...many(150, (index) => line(`D${String(index).padStart(3, "0")}`)), line("D000")];

        const slots = planDraftPos(lines, "MERGE");
        expect(slots.map((slot) => slot.lines.length)).toEqual([100, 51]);
        expect(new Set(slots.flatMap((slot) => slot.lines.map((item) => `${item.itemId}`))).size).toBe(150);
        for (const slot of slots) expect(new Set(slot.lines.map((item) => item.itemId)).size).toBe(slot.lines.length);
    });

    test("Given Separate, then the slot of a PRIORITY line carries PRIORITY and a Merge slot carries no Priority", () => {
        const lines = [line("P", { priority: "PRIORITY" }), line("N")];

        expect(planDraftPos(lines, "SEPARATE").map((slot) => slot.priority).sort()).toEqual(["NON_PRIORITY", "PRIORITY"]);
        expect(planDraftPos(lines, "MERGE").map((slot) => slot.priority)).toEqual([null]);
    });

    test("Given no line, then no Draft PO", () => {
        expect(countDraftPos([])).toEqual({ merge: 0, separate: 0 });
    });
});

describe("minBuyNotesOf (BR10, AC14)", () => {
    test("Given a line of 40 and min_buy 100, then one note with the item, quantity 40, and min_buy 100", () => {
        const notes = minBuyNotesOf([line("N1", { quantity: new Prisma.Decimal(40), minBuy: new Prisma.Decimal(100) })]);

        expect(notes).toEqual([{ item_id: "item-N1", sku: "SKU-N1", name: "Item N1", quantity: 40, min_buy: 100 }]);
    });

    test("Given a line at or above min_buy, or a link without min_buy, then no note", () => {
        const notes = minBuyNotesOf([
            line("N2", { quantity: new Prisma.Decimal(100), minBuy: new Prisma.Decimal(100) }),
            line("N3", { quantity: new Prisma.Decimal(5), minBuy: null }),
        ]);

        expect(notes).toEqual([]);
    });
});
