import { describe, expect, test } from "bun:test";
import type { Gap } from "../../../../scripts/item-gate/compare.js";
import { applyIntended, parseIntended } from "../../../../scripts/item-gate/intended.js";
import { renderGapReport } from "../../../../scripts/item-gate/gap-report.js";

// S12e (release BR27, AC45): a GAP that obeys several intended rules is counted by each of them, and the report names
// every rule for it, so the count of a rule shows all its rows. The GAP still leaves the report once.

const recommendation = (overrides: Partial<Gap> = {}): Gap => ({
    group: "rm_recommendation", sku: "HS-GMFK", period: null, key: "", field: "recommendation_quantity", kind: "changed", a: "54614", b: "0", ...overrides,
});
const twoRules = parseIntended(JSON.stringify({
    differences: [
        { id: "forecast/rm-items#ID6-X1-RECOMMENDATION", area: "whole-unit floor", rule: { group: "rm_recommendation", field: "recommendation_quantity", kind: "changed" } },
        { id: "forecast/rm-items#ID11", area: "carried stock", rule: { group: "rm_recommendation", field: "recommendation_quantity", kind: "changed", b: "0" } },
    ],
}), "x.json");

describe("S12e BR27: every rule a GAP obeys", () => {
    test("AC45: a GAP that obeys two rules is counted by both and leaves the report once", () => {
        const result = applyIntended([recommendation(), recommendation({ sku: "A10M-DB", b: "1054" })], twoRules);

        expect(result.gaps).toHaveLength(0);
        expect(result.applied.map((row) => [row.id, row.count])).toEqual([
            ["forecast/rm-items#ID6-X1-RECOMMENDATION", 2],
            ["forecast/rm-items#ID11", 1],
        ]);
        expect(result.multiRule).toEqual([
            { gap: recommendation(), rules: ["forecast/rm-items#ID6-X1-RECOMMENDATION", "forecast/rm-items#ID11"] },
        ]);
    });

    test("AC45: the report names both rules of that GAP in the table of GAPs with several rules", () => {
        const result = applyIntended([recommendation()], twoRules);

        const report = renderGapReport({ gaps: result.gaps, applied: result.applied, multiRule: result.multiRule });

        expect(report).toContain("## GAPs with several rules");
        expect(report).toContain("| HS-GMFK | rm_recommendation | - | recommendation_quantity | 54614 | 0 | forecast/rm-items#ID6-X1-RECOMMENDATION, forecast/rm-items#ID11 |");
    });

    test("a report without such a GAP has no table of several rules", () => {
        const report = renderGapReport({ gaps: [], applied: [], multiRule: [] });

        expect(report).not.toContain("## GAPs with several rules");
    });
});
