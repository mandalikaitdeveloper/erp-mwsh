// Golden fixtures for the allocation cancel of a PO line in the item unit (ADR 0019, rule T13).
// The expected values live in po-cancel-allocation-unit.json and were computed by hand from the module README
// (docs/modules/purchase/po-cancel-allocation-unit/README.md). This file only calls the implementation; it never
// computes an expected value. The state of every step is an explicit input, so a drift in one step cannot hide in the next.
import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { ValidationError } from "../../lib/errors.js";
import {
    applyPartialAllocationCancel, assertManualCancelWithinCapacity, deriveActiveLineQty, manualCancelCapacity, planCloseAllocationSplit,
} from "../../modules/application/purchase/internal/purchase-order.shared.js";
import { allocationCutCapacity, planAmendLineQuantity, type AmendQtyAllocation } from "../../modules/application/purchase/po/amend/amend.utils.js";
import fixture from "./po-cancel-allocation-unit.json" with { type: "json" };

type Expected = { value: number | boolean; precision?: number };
type RatioInput = { n: string; d: string } | null;
type AllocationInput = { allocated_qty: string; cancelled_qty: string; cancelled_line_qty: string };
type Step =
    | { op: "derive"; ratio: RatioInput; allocation: AllocationInput }
    | { op: "partial"; ratio: RatioInput; allocation: AllocationInput; cancel_qty: string }
    | { op: "close"; ratio: RatioInput; allocations: AllocationInput[]; close_qty: string }
    | {
        op: "partial_with_manual"; ratio: RatioInput; allocation: AllocationInput; cancel_qty: string;
        line: { manual_qty: string; cancelled_qty: string }; cancelled_line_total: string; manual_cancel_qty: string;
    }
    | { op: "manual_bound"; line: { manual_qty: string; cancelled_qty: string }; cancelled_line_total: string; manual_cancel_qty: string }
    | {
        op: "amend"; ratio: { n: string; d: string }; item_type: "FG" | "RM"; ordered: string; cancelled: string; manual: string;
        next: string; allocations: AllocationInput[];
    };
type GoldenCase = {
    id: string;
    inputs: { steps: Step[] };
    expected: Record<string, Expected>;
    retired?: { reason: string; approved_on: string };
};

const dec = (value: string): Prisma.Decimal => new Prisma.Decimal(value);
const ZERO = dec("0");
const sum = (values: Prisma.Decimal[]): Prisma.Decimal => values.reduce((total, value) => total.plus(value), ZERO);

const toAllocation = (input: AllocationInput, index: number) => ({
    work_order_id: index + 1,
    allocated_qty: dec(input.allocated_qty),
    cancelled_qty: dec(input.cancelled_qty),
    cancelled_line_qty: dec(input.cancelled_line_qty),
});

/** A refusal of the business rules is a result (`refused: true`); any other error is a defect of the test or the code. */
const refusal = <T>(run: () => T): T | { refused: true } => {
    try {
        return run();
    } catch (error) {
        if (error instanceof ValidationError) return { refused: true };
        throw error;
    }
};

const runStep = (step: Step): Record<string, unknown> => {
    switch (step.op) {
        case "derive":
            return { active_line_qty: deriveActiveLineQty(toAllocation(step.allocation, 0), step.ratio).toNumber() };
        case "partial":
            return refusal(() => {
                const allocation = toAllocation(step.allocation, 0);
                const next = applyPartialAllocationCancel(allocation, dec(step.cancel_qty), step.ratio, allocation.work_order_id);
                const active = deriveActiveLineQty(
                    { allocated_qty: allocation.allocated_qty, cancelled_qty: next.cancelledQty, cancelled_line_qty: next.cancelledLineQty },
                    step.ratio,
                );
                return {
                    refused: false,
                    cancelled_line_qty: next.cancelledLineQty.toNumber(),
                    cancelled_qty: next.cancelledQty.toNumber(),
                    active_line_qty: active.toNumber(),
                };
            });
        case "partial_with_manual":
            // One request of the cancel: the manual bound first, then the allocation cancel. Either refusal refuses the whole request (T-R2-F1).
            return refusal(() => {
                const line = { manual_qty: dec(step.line.manual_qty), cancelled_qty: dec(step.line.cancelled_qty) };
                assertManualCancelWithinCapacity(line, dec(step.cancelled_line_total), dec(step.manual_cancel_qty), "golden");
                const allocation = toAllocation(step.allocation, 0);
                const next = applyPartialAllocationCancel(allocation, dec(step.cancel_qty), step.ratio, allocation.work_order_id);
                return { refused: false, cancelled_line_qty: next.cancelledLineQty.toNumber(), cancelled_qty: next.cancelledQty.toNumber() };
            });
        case "close":
            return refusal(() => {
                const rows = step.allocations.map(toAllocation);
                const plan = planCloseAllocationSplit(rows, dec(step.close_qty), step.ratio);
                const planned = new Map(plan.allocations.map((entry) => [entry.allocation, entry]));
                const after = rows.map((row) => ({
                    allocated_qty: row.allocated_qty,
                    cancelled_line_qty: planned.get(row)?.cancelledLineQty ?? row.cancelled_line_qty,
                    cancelled_qty: planned.get(row)?.cancelledQty ?? row.cancelled_qty,
                }));
                return {
                    refused: false,
                    manual_qty: plan.manualQty.toNumber(),
                    allocations: after.map((row) => ({ cancelled_line_qty: row.cancelled_line_qty.toNumber(), cancelled_qty: row.cancelled_qty.toNumber() })),
                    cancelled_line_total: sum(after.map((row) => row.cancelled_line_qty)).toNumber(),
                    reserved_qty: sum(after.map((row) => row.allocated_qty.minus(row.cancelled_qty))).toNumber(),
                };
            });
        case "manual_bound": {
            const line = { manual_qty: dec(step.line.manual_qty), cancelled_qty: dec(step.line.cancelled_qty) };
            const capacity = manualCancelCapacity(line, dec(step.cancelled_line_total));
            // The refusal is the one of the cancel (B3-R1-F4): the production validation throws, the runner never compares the numbers itself.
            const outcome = refusal(() => {
                assertManualCancelWithinCapacity(line, dec(step.cancelled_line_total), dec(step.manual_cancel_qty), "golden");
                return { refused: false };
            });
            return { capacity: capacity.toNumber(), refused: outcome.refused };
        }
        case "amend": {
            const ratio = { n: dec(step.ratio.n), d: dec(step.ratio.d) };
            const allocations: AmendQtyAllocation[] = step.allocations.map((row, index) => ({
                id: `allocation-${index + 1}`, month: 1, year: 2027, workOrderId: index + 1,
                allocated: dec(row.allocated_qty), cancelled: dec(row.cancelled_qty), cancelledLine: dec(row.cancelled_line_qty),
            }));
            const precision = { itemType: step.item_type, itemUnitName: step.item_type === "FG" ? "PCS" : "kg", path: ["items", 0, "ordered_qty"] };
            // The cut capacity of each allocation is a result of every amend step, also of a refused one.
            const capacities = allocations.map((row) => allocationCutCapacity(row, ratio, { itemType: step.item_type }).toNumber());
            const plan = refusal(() => {
                const planned = planAmendLineQuantity({
                    ordered: dec(step.ordered), cancelled: dec(step.cancelled), manual: dec(step.manual), allocations, next: dec(step.next), ratio, precision,
                });
                return { refused: false, manual_qty: planned.manualQty.toNumber(), changed_allocations: planned.allocations.length + planned.removed.length };
            });
            return { ...plan, capacities };
        }
    }
};

const runCase = (golden: GoldenCase): unknown => ({ steps: golden.inputs.steps.map(runStep) });

/** Reads a field such as "steps.0.cancelled_qty" or "steps.1.allocations.0.cancelled_qty" from the result. */
const readField = (result: unknown, path: string): unknown =>
    path.split(".").reduce<unknown>((current, key) =>
        (current === null || typeof current !== "object" ? undefined : (current as Record<string, unknown>)[key]), result);

const activeCases = (fixture.cases as unknown as GoldenCase[]).filter((golden) => !golden.retired);

describe(`golden: ${fixture.calculation}`, () => {
    test("holds the approved cases G1 to G20", () => {
        expect(activeCases.map((golden) => golden.id)).toEqual(Array.from({ length: 20 }, (_, index) => `G${index + 1}`));
    });

    test.each(activeCases.map((golden) => [golden.id, golden] as const))("%s matches its hand-computed values", (_id, golden) => {
        const result = runCase(golden);

        for (const [field, expected] of Object.entries(golden.expected)) {
            const actual = readField(result, field);
            if (typeof expected.value === "boolean") {
                expect({ field, actual }).toEqual({ field, actual: expected.value });
                continue;
            }
            if (typeof actual !== "number") throw new Error(`${golden.id}: ${field} is not a number`);
            expect(actual).toBeCloseTo(expected.value, expected.precision ?? 6);
        }
    });
});
