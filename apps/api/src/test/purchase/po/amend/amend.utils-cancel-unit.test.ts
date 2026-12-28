import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { allocationCutCapacity, planAmendLineQuantity } from "../../../../modules/application/purchase/po/amend/amend.utils.js";

// D9 T11 (BR10, BR14, RB2): the amend cut keeps each allocation at or above its exact cancel. Pure helper tests: the cut
// capacity of one allocation and the plan of a cut. The capacity is `max(0, allocated − max(cancelled, ceil_p(exact)))`,
// 0 for a closed allocation. The manual part is `manual − (cancelled − Σ cancelled_line_qty)`, not below 0.
// bun test --serial src/test/purchase/po/amend/amend.utils-cancel-unit.test.ts

const D = (value: number | string): Prisma.Decimal => new Prisma.Decimal(value);
const RM = (path: Array<string | number> = ["items", 0, "ordered_qty"]) => ({ itemType: "RM" as const, itemUnitName: "KG", path });
const FG = (path: Array<string | number> = ["items", 0, "ordered_qty"]) => ({ itemType: "FG" as const, itemUnitName: "PCS", path });

type Alloc = { id: string; month: number; year: number; workOrderId: number; allocated: Prisma.Decimal; cancelled: Prisma.Decimal; cancelledLine: Prisma.Decimal };
const alloc = (id: string, workOrderId: number, allocated: number, cancelled: number, cancelledLine: number): Alloc => ({
    id, month: 1, year: 2026, workOrderId, allocated: D(allocated), cancelled: D(cancelled), cancelledLine: D(cancelledLine),
});
const ratio = (n: number, d: number) => ({ n: D(n), d: D(d) });
const QTY_PATH = { statusCode: 422, details: [{ path: ["items", 0, "ordered_qty"] }] };
/** The error that `run` throws, or the string "no error" when it returns; a plain Error has no `statusCode`, so it fails the match. */
const refusal = (run: () => unknown): unknown => {
    try {
        run();
    } catch (error) {
        return error;
    }
    return "no error";
};

describe("allocationCutCapacity (BR10, BR14, RB2)", () => {
    test("AC21: a closed allocation has capacity 0, not a negative value (0.01 − 0.02)", () => {
        // AC12 state: ratio 3/2 kg per unit; stored 0.01 kg each, cancelled_line_qty 0.01, 0.01, 0.00; exact 0.015 → ceil 0.02.
        const a1 = alloc("a1", 1, 0.01, 0.01, 0.01);
        const a2 = alloc("a2", 2, 0.01, 0.01, 0.01);
        const a3 = alloc("a3", 3, 0.01, 0.01, 0);

        expect(allocationCutCapacity(a1, ratio(3, 2), RM()).toFixed(2)).toBe("0.00");
        expect(allocationCutCapacity(a2, ratio(3, 2), RM()).toFixed(2)).toBe("0.00");
        expect(allocationCutCapacity(a3, ratio(3, 2), RM()).toFixed(2)).toBe("0.00");
    });

    test("AC21: an allocation without a cancel keeps its whole value as capacity", () => {
        expect(allocationCutCapacity(alloc("a4", 4, 0.09, 0, 0), ratio(3, 2), RM()).toFixed(2)).toBe("0.09");
    });

    test("AC19: the newer allocation with an exact cancel of 0.01333 kg (stored 0.01) keeps 0.02 kg, so its capacity is 0", () => {
        expect(allocationCutCapacity(alloc("new", 2, 0.02, 0.01, 4), ratio(1, 300), RM()).toFixed(2)).toBe("0.00");
    });

    test("AC20 (2): exact 0.014 kg rounds up to 0.02 kg, so an open allocation of 0.02 kg has capacity 0 (not 0.01)", () => {
        expect(allocationCutCapacity(alloc("a", 1, 0.02, 0.01, 4.2), ratio(1, 300), RM()).toFixed(2)).toBe("0.00");
    });

    test("an exact cancel on a stored boundary is not rounded up again (exact 0.02 kg → capacity 0.01 on 0.03 kg)", () => {
        // 6 units × 1/300 = 0.02 exactly; stored 0.02; the allocation is open at 0.03 kg.
        expect(allocationCutCapacity(alloc("a", 1, 0.03, 0.02, 6), ratio(1, 300), RM()).toFixed(2)).toBe("0.01");
    });

    test("an FG item rounds the exact cancel up to a whole number", () => {
        // 0.05 BOX × 12 PCS = 0.6 PCS exact → ceil 1; the allocation is 18 PCS, stored cancel 0.60.
        expect(allocationCutCapacity(alloc("a", 1, 18, 0.6, 0.05), ratio(12, 1), FG()).toFixed(2)).toBe("17.00");
    });

    test("a line without a ratio uses factor 1", () => {
        expect(allocationCutCapacity(alloc("a", 1, 10, 3, 3), undefined, undefined).toFixed(2)).toBe("7.00");
    });
});

describe("planAmendLineQuantity (BR10)", () => {
    test("AC18: the manual part is manual − (cancelled − Σ cancelled_line_qty), so a cancel of the allocation keeps the manual part", () => {
        // 4 ROLL at 100 PCS per ROLL: allocation 300 PCS (cancelled 1 ROLL = 100 PCS), manual 1 ROLL. Amend to 2 ROLL.
        const plan = planAmendLineQuantity({
            ordered: D(4), cancelled: D(1), manual: D(1), next: D(2), ratio: ratio(100, 1), precision: RM(),
            allocations: [alloc("a", 1, 300, 100, 1)],
        });

        expect(plan.manualQty.toFixed(2)).toBe("0.00");
        expect(plan.allocations.map((row) => [row.id, row.allocated.toFixed(2)])).toEqual([["a", "200.00"]]);
        expect(plan.removed).toEqual([]);
    });

    test("AC19: the newer allocation stays at 0.02 kg and the older one pays the cut (0.10 → 0.09)", () => {
        // 36 units, ratio 1/300 kg; the newer allocation (higher WO id) has a cancel of 4 units. Amend to 33 units.
        const older = alloc("older", 1, 0.1, 0, 0);
        const newer = alloc("newer", 2, 0.02, 0.01, 4);

        const plan = planAmendLineQuantity({
            ordered: D(36), cancelled: D(4), manual: D(0), next: D(33), ratio: ratio(1, 300), precision: RM(), allocations: [older, newer],
        });

        expect(plan.manualQty.toFixed(2)).toBe("0.00");
        expect(plan.allocations.map((row) => [row.id, row.allocated.toFixed(2)])).toEqual([["older", "0.09"]]);
    });

    test("AC20 (1): three closed allocations give no capacity, so the cut answers 422 on the quantity path", () => {
        const allocations = [alloc("a1", 1, 0.01, 0.01, 1.5), alloc("a2", 2, 0.01, 0.01, 1.5), alloc("a3", 3, 0.01, 0.01, 1.5)];

        const run = () => planAmendLineQuantity({
            ordered: D(9), cancelled: D(4.5), manual: D(0), next: D(6), ratio: ratio(1, 300), precision: RM(["items", 0, "ordered_qty"]), allocations,
        });

        expect(refusal(run)).toMatchObject(QTY_PATH);
    });

    test("AC20 (2): the capacities add up to 0 (0.02 − max(0.01, ceil 0.02)), so a cut of 0.01 kg answers 422", () => {
        const allocations = [alloc("a1", 1, 0.02, 0.01, 4.2), alloc("a2", 2, 0.02, 0.01, 4.2), alloc("a3", 3, 0.02, 0.01, 4.2)];

        const run = () => planAmendLineQuantity({
            ordered: D(18), cancelled: D(12.6), manual: D(0), next: D(15), ratio: ratio(1, 300), precision: RM(["items", 0, "ordered_qty"]), allocations,
        });

        expect(refusal(run)).toMatchObject(QTY_PATH);
    });

    test("AC21 control: a cut of 0.06 unit (0.09 kg) takes the fourth allocation and passes; the closed ones are skipped", () => {
        // The closed allocations are the newer ones, so the walk visits them first and must skip each.
        const plan = planAmendLineQuantity({
            ordered: D(0.08), cancelled: D(0.02), manual: D(0), next: D(0.02), ratio: ratio(3, 2), precision: RM(),
            allocations: [alloc("a4", 1, 0.09, 0, 0), alloc("a1", 5, 0.01, 0.01, 0.01), alloc("a2", 6, 0.01, 0.01, 0.01), alloc("a3", 7, 0.01, 0.01, 0)],
        });

        expect(plan.manualQty.toFixed(2)).toBe("0.00");
        expect(plan.allocations).toEqual([]);
        expect(plan.removed).toEqual(["a4"]);
    });

    test("AC31 (1): RM, a rest of 1 unit (0.00333 kg) is not storable, so the cut answers 422 on the quantity path", () => {
        // 6 units at 1/300 kg, manual 3, manual cancel 1 unit, allocation 0.01 kg. Amend to 3 units: manual takes 2, rest 1.
        const run = () => planAmendLineQuantity({
            ordered: D(6), cancelled: D(1), manual: D(3), next: D(3), ratio: ratio(1, 300), precision: RM(["items", 0, "ordered_qty"]),
            allocations: [alloc("a", 1, 0.01, 0, 0)],
        });

        expect(refusal(run)).toMatchObject(QTY_PATH);
    });

    test("AC31 (2): FG, an amend to 1.75 BOX works and an amend to 1.5 BOX leaves 0.6 PCS, which is refused", () => {
        const base = { ordered: D(2), cancelled: D(0.05), manual: D(0.5), ratio: ratio(12, 1), precision: FG(["items", 0, "ordered_qty"]), allocations: [alloc("a", 1, 18, 0, 0)] };

        const ok = planAmendLineQuantity({ ...base, next: D(1.75) });
        expect(ok.manualQty.toFixed(2)).toBe("0.25");
        expect(ok.allocations).toEqual([]);

        expect(refusal(() => planAmendLineQuantity({ ...base, next: D(1.5) }))).toMatchObject(QTY_PATH);
    });

    test("a raise goes to the manual part and reads no allocation", () => {
        const plan = planAmendLineQuantity({
            ordered: D(2), cancelled: D(0), manual: D(1), next: D(3), ratio: ratio(100, 1), precision: RM(), allocations: [alloc("a", 1, 100, 0, 0)],
        });

        expect(plan.manualQty.toFixed(2)).toBe("2.00");
        expect(plan.allocations).toEqual([]);
    });
});
