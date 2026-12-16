// Golden fixtures for the quality decision of a QC lot (ADR 0019, rule T13).
// The expected values live in lot-decision.json and were computed by hand from the business rules.
// This file only calls the implementation; it never computes an expected value.
import { describe, expect, test } from "bun:test";
import {
    entryRecommendation, findDecisionIssues, hasOpenHold, isHoldRequired, lotQualityStatus, needsDeviationReason, rejectLimit, startDecisionQuantities,
    sumDefects, type DecisionEntry, type DecisionLot, type LotDecision,
} from "@erp/shared/qc/incoming/decision-calculation";
import fixture from "./lot-decision.json" with { type: "json" };

type Expected = { value: number | boolean; precision?: number };
type Subject =
    | { subject: "evaluateEntry"; inputs: { lot: DecisionLot; entry: DecisionEntry } }
    | { subject: "lotStatus"; inputs: { lot_qty: number; decisions: LotDecision[] } };
type GoldenCase = Subject & { id: string; expected: Record<string, Expected>; retired?: { reason: string; approved_on: string } };

const runSubject = (golden: GoldenCase): Record<string, number | boolean> => {
    if (golden.subject === "lotStatus") {
        const { lot_qty, decisions } = golden.inputs;
        const status = lotQualityStatus(lot_qty, decisions);
        return { is_hold: status === "HOLD", is_release: status === "RELEASE", is_reject: status === "REJECT", has_open_hold: hasOpenHold(decisions) };
    }
    const { lot, entry } = golden.inputs;
    const defects = entry.defects ?? [];
    const recommendation = entryRecommendation(lot, defects);
    const start = startDecisionQuantities(lot, defects);
    // A later decision shows Jumlah cacat of the first one (BR44).
    const earlier = lot.decisions.find((decision) => decision.sample_defect_qty !== null);
    return {
        sample_defect_qty: earlier?.sample_defect_qty ?? sumDefects(defects, "SAMPLE"),
        is_accept: recommendation === "ACCEPT",
        is_hold: recommendation === "HOLD",
        is_hold_required: isHoldRequired(lot, defects),
        start_good_qty: start.good_qty,
        start_reject_qty: start.reject_qty,
        reject_limit_qty: rejectLimit(lot, defects),
        is_reject_allowed: !findDecisionIssues(entry, lot).some((issue) => issue.path[0] === "reject_qty"),
        needs_reason: needsDeviationReason(entry, lot),
    };
};

const activeCases = (fixture.cases as unknown as GoldenCase[]).filter((golden) => !golden.retired);

describe(`golden: ${fixture.calculation}`, () => {
    test("holds the approved cases D1 to D17", () => {
        expect([...new Set(activeCases.map((golden) => golden.id.split("-")[0]))]).toEqual(Array.from({ length: 17 }, (_, index) => `D${index + 1}`));
    });

    test.each(activeCases.map((golden) => [golden.id, golden] as const))("%s matches its hand-computed values", (_id, golden) => {
        const result = runSubject(golden);

        for (const [field, expected] of Object.entries(golden.expected)) {
            const actual = result[field];
            if (typeof expected.value === "boolean") {
                expect({ field, actual }).toEqual({ field, actual: expected.value });
                continue;
            }
            if (typeof actual !== "number") throw new Error(`${golden.id}: ${field} is not a number`);
            expect(actual).toBeCloseTo(expected.value, expected.precision ?? 6);
        }
    });
});
