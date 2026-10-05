import { describe, expect, test } from "bun:test";
import { diagnoseForecastGroup } from "../../../modules/application/forecast/settings/settings.diagnostics.engine.js";

type GroupInput = Parameters<typeof diagnoseForecastGroup>[0];
type MemberInput = GroupInput["members"][number];

const member = (overrides: Partial<MemberInput>): MemberInput => ({
    fg_slug: overrides.fg_slug ?? "fg-anchor",
    fg_code: overrides.fg_code ?? "FG-100",
    fg_name: overrides.fg_name ?? "Rose 100",
    category_slug:
        overrides.category_slug === undefined ? "parfum" : overrides.category_slug,
    role: overrides.role === undefined ? "MAIN_BOTTLE" : overrides.role,
    mirror_source_fg_slug: overrides.mirror_source_fg_slug ?? null,
    reference_distribution_percentage:
        overrides.reference_distribution_percentage ?? 100,
    distribution_percentage: overrides.distribution_percentage ?? 100,
    safety_percentage: overrides.safety_percentage ?? 20,
    is_forecast_eligible: overrides.is_forecast_eligible ?? true,
});

const group = (members: MemberInput[]): GroupInput => ({
    name: "ROSE",
    members,
});

describe("settings diagnostics", () => {
    test("preserves whole-group ACUAN while EDAR splits by role", () => {
        const diagnostics = diagnoseForecastGroup(group([
            member({ fg_slug: "main", reference_distribution_percentage: 60 }),
            member({ fg_slug: "vial", role: "VIAL", mirror_source_fg_slug: "main", reference_distribution_percentage: 40 }),
        ]));
        expect(diagnostics).toEqual([]);
    });

    test("ACUAN still includes Single, Atomizer and ineligible members", () => {
        const diagnostics = diagnoseForecastGroup(group([
            member({ fg_slug: "main", reference_distribution_percentage: 40 }),
            member({ fg_slug: "single", role: "SINGLE", reference_distribution_percentage: 20 }),
            member({ fg_slug: "atomizer", role: "ATOMIZER", reference_distribution_percentage: 20 }),
            member({ fg_slug: "pending", reference_distribution_percentage: 20, is_forecast_eligible: false }),
        ]));
        expect(diagnostics.filter((item) => item.code === "ACUAN_TOTAL_NOT_100")).toEqual([]);
        expect(diagnostics.filter((item) => item.code === "FG_NOT_ELIGIBLE")).toHaveLength(1);
    });

    test("returns no warnings for a ready group", () => {
        expect(diagnoseForecastGroup(group([member({})]))).toEqual([]);
    });

    test("reports staged setup and eligibility warnings", () => {
        const diagnostics = diagnoseForecastGroup(
            group([
                member({
                    fg_slug: "fg-role",
                    role: null,
                    distribution_percentage: 40,
                    reference_distribution_percentage: 40,
                }),
                member({
                    fg_slug: "fg-source",
                    role: "VIAL",
                    mirror_source_fg_slug: null,
                    distribution_percentage: 60,
                    reference_distribution_percentage: 60,
                    is_forecast_eligible: false,
                }),
            ]),
        );

        expect(diagnostics.map((item) => item.code)).toEqual(
            expect.arrayContaining([
                "MISSING_ROLE",
                "MISSING_MIRROR_SOURCE",
                "FG_NOT_ELIGIBLE",
                "NO_ANCHOR",
            ]),
        );
    });

    test("reports invalid cross-group and self mirror sources", () => {
        const diagnostics = diagnoseForecastGroup(
            group([
                member({ fg_slug: "fg-anchor" }),
                member({
                    fg_slug: "fg-cross",
                    role: "VIAL",
                    mirror_source_fg_slug: "outside-group",
                }),
                member({
                    fg_slug: "fg-self",
                    role: "VIAL",
                    mirror_source_fg_slug: "fg-self",
                }),
            ]),
        );

        expect(
            diagnostics
                .filter((item) => item.code === "INVALID_MIRROR_SOURCE")
                .map((item) => item.fg_slug),
        ).toEqual(expect.arrayContaining(["fg-cross", "fg-self"]));
    });

    test("reports EDAR and ACUAN totals independently with 0, 125, and 200 values", () => {
        const diagnostics = diagnoseForecastGroup(
            group([
                member({
                    fg_slug: "fg-a",
                    distribution_percentage: 0,
                    reference_distribution_percentage: 0,
                }),
                member({
                    fg_slug: "fg-b",
                    role: "SINGLE",
                    distribution_percentage: 125,
                    reference_distribution_percentage: 200,
                }),
            ]),
        );

        expect(diagnostics.map((item) => item.code)).toEqual(
            expect.arrayContaining([
                "EDAR_TOTAL_NOT_100",
                "ACUAN_TOTAL_NOT_100",
            ]),
        );
    });

    test("does not warn for exact two-decimal totals affected by floating point math", () => {
        const diagnostics = diagnoseForecastGroup(
            group([
                member({ fg_slug: "fg-a", distribution_percentage: 43.7, reference_distribution_percentage: 43.7 }),
                member({ fg_slug: "fg-b", distribution_percentage: 28.1, reference_distribution_percentage: 28.1 }),
                member({ fg_slug: "fg-c", distribution_percentage: 28.2, reference_distribution_percentage: 28.2 }),
            ]),
        );

        expect(diagnostics.map((item) => item.code)).not.toContain("EDAR_TOTAL_NOT_100");
        expect(diagnostics.map((item) => item.code)).not.toContain("ACUAN_TOTAL_NOT_100");
    });

    test("detects a simple mirror cycle", () => {
        const diagnostics = diagnoseForecastGroup(
            group([
                member({ fg_slug: "fg-a" }),
                member({
                    fg_slug: "fg-b",
                    role: "VIAL",
                    mirror_source_fg_slug: "fg-c",
                }),
                member({
                    fg_slug: "fg-c",
                    role: "VIAL",
                    mirror_source_fg_slug: "fg-b",
                }),
            ]),
        );

        expect(
            diagnostics.some(
                (item) =>
                    item.code === "INVALID_MIRROR_SOURCE" &&
                    item.details.toLowerCase().includes("cycle"),
            ),
        ).toBe(true);
    });

    test("accepts a valid resolved mirror source", () => {
        const diagnostics = diagnoseForecastGroup(
            group([
                member({ fg_slug: "fg-anchor" }),
                member({
                    fg_slug: "fg-mirror",
                    role: "VIAL",
                    mirror_source_fg_slug: "fg-anchor",
                    distribution_percentage: 0,
                    reference_distribution_percentage: 0,
                }),
            ]),
        );

        expect(diagnostics.map((item) => item.code)).not.toContain(
            "MISSING_MIRROR_SOURCE",
        );
        expect(diagnostics.map((item) => item.code)).not.toContain(
            "INVALID_MIRROR_SOURCE",
        );
    });

    describe("EDAR total is checked per role over eligible members", () => {
        const codes = (input: MemberInput[]) =>
            diagnoseForecastGroup(group(input)).filter(
                (item) => item.code === "EDAR_TOTAL_NOT_100",
            );

        test("Main Bottle and Vial each totalling 100% is valid, not 200%", () => {
            expect(
                codes([
                    member({ fg_slug: "mb-e", distribution_percentage: 60 }),
                    member({ fg_slug: "mb-p", distribution_percentage: 40 }),
                    member({ fg_slug: "v-e", role: "VIAL", mirror_source_fg_slug: "mb-e", distribution_percentage: 70 }),
                    member({ fg_slug: "v-p", role: "VIAL", mirror_source_fg_slug: "mb-p", distribution_percentage: 30 }),
                ]),
            ).toEqual([]);
        });

        test("flags an over-allocated Main Bottle set and names the role", () => {
            const result = codes([
                member({ fg_slug: "mb-e", distribution_percentage: 100 }),
                member({ fg_slug: "mb-p", distribution_percentage: 50 }),
            ]);
            expect(result).toHaveLength(1);
            expect(result[0]!.details).toContain("Main Bottle");
        });

        test("flags only the role that is off", () => {
            const result = codes([
                member({ fg_slug: "mb", distribution_percentage: 100 }),
                member({ fg_slug: "v", role: "VIAL", mirror_source_fg_slug: "mb", distribution_percentage: 80 }),
            ]);
            expect(result).toHaveLength(1);
            expect(result[0]!.details).toContain("Vial");
        });

        test("ignores a PENDING member, so a leftover EDAR on it cannot over-allocate", () => {
            expect(
                codes([
                    member({ fg_slug: "mb-active", distribution_percentage: 100 }),
                    member({ fg_slug: "mb-pending", distribution_percentage: 50, is_forecast_eligible: false }),
                ]),
            ).toEqual([]);
        });

        test("does not flag a role that has no eligible member", () => {
            expect(
                codes([
                    member({ fg_slug: "mb", distribution_percentage: 100 }),
                    member({ fg_slug: "v", role: "VIAL", mirror_source_fg_slug: "mb", distribution_percentage: 0, is_forecast_eligible: false }),
                ]),
            ).toEqual([]);
        });

        test("Atomizer and Single EDAR never count toward the total", () => {
            expect(
                codes([
                    member({ fg_slug: "mb", distribution_percentage: 100 }),
                    member({ fg_slug: "atom", role: "ATOMIZER", distribution_percentage: 100 }),
                    member({ fg_slug: "solo", role: "SINGLE", distribution_percentage: 100 }),
                ]),
            ).toEqual([]);
        });
    });
});
