import { describe, expect, test } from "bun:test";
import {
    buildSeedRows,
    planPercentageRepairs,
    type PercentageRepair,
} from "../../../../scripts/repair-forecast-percentage-data.js";

const seed = [
    { code: "ACT", status: "ACTIVE", edar: 0.6, acuan: 0.6, safety: 1.25 },
    { code: "PEND", status: "PENDING", edar: 0.5, acuan: 0.5, safety: 0.05 },
    { code: "EDITED", status: "ACTIVE", edar: 0.4, acuan: 0.4, safety: 0.75 },
];

const dbRows = [
    { code: "ACT", distribution_percentage: 0.6, reference_distribution_percentage: 0.6, safety_percentage: 1.25 },
    { code: "PEND", distribution_percentage: 0.5, reference_distribution_percentage: 0.5, safety_percentage: 0.05 },
    // Already percentage points (user edited) -> must be untouched.
    { code: "EDITED", distribution_percentage: 40, reference_distribution_percentage: 40, safety_percentage: 75 },
];

describe("planPercentageRepairs", () => {
    test("converts only fixture-scale fractions and zeroes non-eligible EDAR", () => {
        const repairs = planPercentageRepairs(seed, dbRows);
        const byCode = new Map(repairs.map((r) => [r.code, r.patch]));
        expect(byCode.get("ACT")).toEqual({
            distribution_percentage: 60,
            reference_distribution_percentage: 60,
            safety_percentage: 125,
        });
        expect(byCode.get("PEND")).toEqual({
            distribution_percentage: 0,
            reference_distribution_percentage: 50,
            safety_percentage: 5,
        });
        expect(byCode.has("EDITED")).toBe(false);
    });

    test("is idempotent: a second pass over converted rows is a no-op", () => {
        const first = planPercentageRepairs(seed, dbRows);
        const converted = dbRows.map((row) => {
            const patch = first.find((r) => r.code === row.code)?.patch ?? {};
            return { ...row, ...patch };
        });
        expect(planPercentageRepairs(seed, converted)).toEqual([]);
    });

    test("buildSeedRows reads every fixture row", () => {
        const rows: PercentageRepair[] = planPercentageRepairs(buildSeedRows(), []);
        expect(rows).toEqual([]);
        expect(buildSeedRows().length).toBeGreaterThan(0);
    });
});
