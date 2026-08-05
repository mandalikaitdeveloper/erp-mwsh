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
    role: overrides.role === undefined ? "ANCHOR" : overrides.role,
    mirror_source_fg_slug: overrides.mirror_source_fg_slug ?? null,
    reference_distribution_percentage:
        overrides.reference_distribution_percentage ?? 100,
    distribution_percentage: overrides.distribution_percentage ?? 100,
    safety_percentage: overrides.safety_percentage ?? 20,
    is_forecast_eligible: overrides.is_forecast_eligible ?? true,
});

const group = (members: MemberInput[]): GroupInput => ({
    name: "ROSE",
    is_others: false,
    members,
});

describe("settings diagnostics", () => {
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
                    role: "MIRROR",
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
                    role: "MIRROR",
                    mirror_source_fg_slug: "outside-group",
                }),
                member({
                    fg_slug: "fg-self",
                    role: "MIRROR",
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
                    role: "INDEPENDENT",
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
                member({ fg_slug: "fg-b", role: "INDEPENDENT", distribution_percentage: 28.1, reference_distribution_percentage: 28.1 }),
                member({ fg_slug: "fg-c", role: "INDEPENDENT", distribution_percentage: 28.2, reference_distribution_percentage: 28.2 }),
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
                    role: "MIRROR",
                    mirror_source_fg_slug: "fg-c",
                }),
                member({
                    fg_slug: "fg-c",
                    role: "MIRROR",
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
                    role: "MIRROR",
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

    test("warns when an OTHERS group contains a regular forecast category", () => {
        const diagnostics = diagnoseForecastGroup({
            name: "NEUTRAL GROUP",
            is_others: true,
            members: [
                member({
                    fg_slug: "fg-regular-edp",
                    fg_code: "FG-REGULAR-100",
                    fg_name: "Neutral Product 100",
                    category_slug: "hampers-parfum",
                    role: "ANCHOR",
                    distribution_percentage: 100,
                    reference_distribution_percentage: 100,
                }),
            ],
        });

        expect(diagnostics).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    code: "AMBIGUOUS_SUGGESTION",
                    fg_slug: "fg-regular-edp",
                    field: "is_others",
                }),
            ]),
        );
    });

    test("warns when a regular group contains an OTHERS category", () => {
        const diagnostics = diagnoseForecastGroup(
            group([
                member({
                    fg_slug: "fg-display-box",
                    fg_code: "FG-OTHER-001",
                    fg_name: "Neutral Product 001",
                    category_slug: "premium-display",
                    role: "INDEPENDENT",
                    distribution_percentage: 100,
                    reference_distribution_percentage: 100,
                }),
            ]),
        );

        expect(diagnostics).toEqual(
            expect.arrayContaining([
                expect.objectContaining({
                    code: "AMBIGUOUS_SUGGESTION",
                    fg_slug: "fg-display-box",
                    field: "is_others",
                }),
            ]),
        );
    });

    test("treats missing category as ambiguous for both group types", () => {
        for (const isOthers of [false, true]) {
            const diagnostics = diagnoseForecastGroup({
                name: "NEUTRAL GROUP",
                is_others: isOthers,
                members: [member({ category_slug: null })],
            });

            expect(diagnostics).toEqual([
                expect.objectContaining({
                    code: "AMBIGUOUS_SUGGESTION",
                    field: "is_others",
                }),
            ]);
        }
    });
});
