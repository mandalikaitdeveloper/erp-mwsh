import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import {
    assertUnitPrecision,
    dividedItemRefusal,
    plannedSource,
    type DivideLine,
    type PlannedSegment,
} from "../../../../modules/application/purchase/po/draft-action/draft-action.divide.shared.js";

// draft-move-panel T8 (N2; BR4, BR13): the pure rules that the split and the supplier change share for a divided line.

const D = (value: Prisma.Decimal.Value) => new Prisma.Decimal(value);
const line = (overrides: Partial<DivideLine> = {}): DivideLine => ({
    slug: "botol", item_id: "item-botol", itemName: "Botol", itemType: "RM", itemUnitName: "KG", lineUnitName: "KG", ratio: { n: "1", d: "1" }, ...overrides,
});
const segment = (draft: number, qty: number, pieces: Array<[number, string | null]> = [], of: DivideLine = line()): PlannedSegment => ({
    line: of, draft, qty: D(qty), pieces: pieces.map(([allocated, signOff]) => ({ allocated_qty: D(allocated), recommendation_sign_off_id: signOff })),
});

describe("assertUnitPrecision", () => {
    test("an FG quantity must be whole in the item unit: 400 on its own cell", () => {
        const fg = line({ itemType: "FG", itemUnitName: "PCS", lineUnitName: "BOX", ratio: { n: "3", d: "2" } });
        expect(() => assertUnitPrecision(fg, D(2), ["lines", 0, "quantity"])).not.toThrow();
        try {
            assertUnitPrecision(fg, D(1), ["lines", 0, "quantity"]);
            throw new Error("not refused");
        } catch (error) {
            expect(error).toMatchObject({ statusCode: 400, details: [{ path: ["lines", 0, "quantity"] }] });
        }
    });

    test("a legacy line without an item has no rule", () => {
        expect(() => assertUnitPrecision(line({ itemType: null }), D("0.333"), ["x"])).not.toThrow();
    });
});

describe("dividedItemRefusal (BR13, AC15)", () => {
    test("an item without a Recommendation allocation in two drafts that are not MANUAL is refused by name", () => {
        const refusal = dividedItemRefusal([segment(-1, 10, [[10, null]]), segment(0, 5, [[5, null]])]);
        expect(refusal?.message).toStartWith("Botol tidak bisa dibagi ke beberapa draft");
        expect(refusal?.blocker).toMatchObject({ cause: "ONE_ACTIVE_PO_PER_MONTH", item_slugs: ["botol"] });
    });

    test("two parts of one draft, a MANUAL draft, and a Recommendation allocation are allowed", () => {
        expect(dividedItemRefusal([segment(0, 10, [[10, null]]), segment(0, 5, [[5, null]])])).toBeNull();
        expect(dividedItemRefusal([segment(-1, 10, [[10, null]]), segment(0, 5)])).toBeNull();
        expect(dividedItemRefusal([segment(-1, 10, [[10, "s"]]), segment(0, 5, [[5, "s"]])])).toBeNull();
    });

    test("plannedSource compares the item unit: 2 BOX of 12 with 24 allocated is a Work Order draft", () => {
        const box = line({ ratio: { n: "12", d: "1" } });
        expect(plannedSource([segment(0, 2, [[24, null]], box)])).toBe("FORECAST_WORK_ORDER");
        expect(plannedSource([segment(0, 3, [[24, null]], box)])).toBe("MIXED");
        expect(plannedSource([segment(0, 3, [], box)])).toBe("MANUAL");
    });
});
