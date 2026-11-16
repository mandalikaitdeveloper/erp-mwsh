import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { normalizeSlug } from "../../../lib/utils/normalize-slug.js";
import {
    resolveSeedEdar,
    toNullablePercentagePoints,
    toPercentagePoints,
} from "../../../../prisma/seed-data/forecast-percentages.js";
import { buildForecastGroupSeedPlans } from "../../../../prisma/seed-data/forecast-groups.js";

describe("forecast percentage seed conversion", () => {
    test("converts legacy fractions to percentage points", () => {
        expect(toPercentagePoints(0.6)).toBe(60);
        expect(toPercentagePoints(1)).toBe(100);
        expect(toPercentagePoints(1.25)).toBe(125);
        expect(toPercentagePoints(0)).toBe(0);
        expect(toPercentagePoints(0.35)).toBe(35);
    });

    test("keeps null ACUAN null", () => {
        expect(toNullablePercentagePoints(null)).toBeNull();
        expect(toNullablePercentagePoints(0.5)).toBe(50);
    });

    test("zeroes EDAR for non-eligible statuses", () => {
        expect(resolveSeedEdar(1, "ACTIVE")).toBe(100);
        expect(resolveSeedEdar(1, "FAVOURITE")).toBe(0);
        expect(resolveSeedEdar(0.5, "NEW_LAUNCHING")).toBe(0);
        expect(resolveSeedEdar(0.5, "DISCONTINUE")).toBe(0);
    });
});

describe("forecast seed data totals per role", () => {
    type SeedFg = {
        code: string; slug: string; name: string; category: string; size: number | null; status: string;
        forecast_param: { distribution_percentage: number; reference_distribution_percentage: number | null; safety_percentage: number };
    };
    const seed = JSON.parse(
        readFileSync(new URL("../../../../prisma/seed-data/fg.json", import.meta.url), "utf8"),
    ) as SeedFg[];

    const plans = buildForecastGroupSeedPlans(
        seed.map((item) => ({
            code: item.code,
            slug: item.slug,
            name: item.name,
            category_slug: normalizeSlug(item.category),
            category_name: item.category,
            size: item.size ?? 0,
            distribution_percentage: resolveSeedEdar(item.forecast_param.distribution_percentage, item.status),
            reference_distribution_percentage: toNullablePercentagePoints(item.forecast_param.reference_distribution_percentage),
            safety_percentage: toPercentagePoints(item.forecast_param.safety_percentage),
        })),
    );

    const roleOf = (code: string): "MAIN_BOTTLE" | "VIAL" | "ATOMIZER" | "SINGLE" | null =>
        plans.flatMap((p) => p.members).find((m) => m.fg_code === code)?.role ?? null;

    test("eligible Main Bottle and Vial EDAR each total 100% per group", () => {
        const codeBySlug = new Map(seed.map((i) => [i.slug, i.code]));
        const statusByCode = new Map(seed.map((i) => [i.code, i.status]));
        for (const plan of plans) {
            for (const role of ["MAIN_BOTTLE", "VIAL"] as const) {
                const members = plan.members.filter((m) => m.role === role);
                if (members.length === 0) continue;
                const eligible = members.filter((m) => {
                    const status = statusByCode.get(m.fg_code);
                    return status === "ACTIVE" || status === "FAVOURITE";
                });
                if (eligible.length === 0) continue;
                const total = eligible.reduce(
                    (sum, m) => sum + Math.round(resolveSeedEdar(
                        seed.find((s) => s.code === m.fg_code)!.forecast_param.distribution_percentage,
                        statusByCode.get(m.fg_code)!,
                    ) * 100),
                    0,
                );
                expect(total).toBe(10000);
            }
        }
        // sanity: role lookup works
        expect(codeBySlug.size).toBeGreaterThan(0);
        expect(roleOf("A10M-GOR")).toBe("ATOMIZER");
    });
});
