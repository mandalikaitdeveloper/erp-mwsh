// Golden fixtures for the quality decision of a QC lot (ADR 0019, rule T13).
// The expected values live in lot-decision.json and were computed by hand from the business rules.
// This file only calls the implementation; it never computes an expected value.
import { describe, expect, test } from "bun:test";
import {
    entryRecommendation, hasOpenHold, lotQualityStatus, needsDeviationReason, startDecisionQuantities,
    type DecisionLot, type LotDecision, type QualityCheckEntry,
} from "@erp/shared/qc/incoming/decision-calculation";
import { summarizeFinalDecision } from "@erp/shared/qc/incoming/final-decision-calculation";
import fixture from "./lot-decision.json" with { type: "json" };

type Expected = { value: number | boolean; precision?: number };
type Subject =
    | { subject: "evaluateEntry"; inputs: { lot: DecisionLot; entry: QualityCheckEntry } }
    | { subject: "finalDecision"; inputs: { received_qty: number; lot: DecisionLot; samples: number[] } }
    | { subject: "lotStatus"; inputs: { lot_qty: number; decisions: LotDecision[] } };
type GoldenCase = Subject & { id: string; expected: Record<string, Expected>; retired?: { reason: string; approved_on: string } };

const runSubject = (golden: GoldenCase): Record<string, number | boolean> => {
    if (golden.subject === "finalDecision") return summarizeFinalDecision(golden.inputs);
    if (golden.subject === "lotStatus") {
        const { lot_qty, decisions } = golden.inputs;
        const status = lotQualityStatus(lot_qty, decisions);
        return { is_hold: status === "HOLD", is_release: status === "RELEASE", is_reject: status === "REJECT", has_open_hold: hasOpenHold(decisions) };
    }
    const { lot, entry } = golden.inputs;
    const recommendation = entryRecommendation(lot, entry.total_reject_qty);
    // A later check shows Jumlah cacat of the first one (BR44).
    const earlier = lot.decisions.find((decision) => decision.sample_defect_qty !== null);
    const released: LotDecision = {
        result: "RELEASED", good_qty: 0, reject_qty: 0, sample_defect_qty: earlier ? null : entry.total_reject_qty, uses_earlier_sample: earlier !== undefined,
        recommendation: earlier ? null : recommendation, defects: entry.defects.map(({ defect_qty }) => ({ source: earlier ? "SORTING" as const : "SAMPLE" as const, defect_qty })),
    };
    const final = startDecisionQuantities({ ...lot, decisions: [...lot.decisions, released] });
    return {
        sample_defect_qty: earlier?.sample_defect_qty ?? entry.total_reject_qty,
        is_accept: recommendation === "ACCEPT",
        is_hold: recommendation === "HOLD",
        final_good_qty: final.good_qty,
        final_reject_qty: final.reject_qty,
        needs_reason: needsDeviationReason(entry, lot),
    };
};

const allCases = fixture.cases as unknown as GoldenCase[];
const activeCases = allCases.filter((golden) => !golden.retired);

describe(`golden: ${fixture.calculation}`, () => {
    test("holds the cases D1 to D21, the retired ones included", () => {
        expect([...new Set(allCases.map((golden) => golden.id.split("-")[0]))]).toEqual(Array.from({ length: 21 }, (_, index) => `D${index + 1}`));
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
