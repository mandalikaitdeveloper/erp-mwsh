import { describe, expect, test } from "bun:test";
import {
    normalizeForecastGroupName,
    suggestForecastGroups,
} from "../../../modules/application/forecast/settings/settings.bootstrap.engine.js";

const mkFg = (
    overrides: Partial<Parameters<typeof suggestForecastGroups>[0][number]>,
) =>
    ({
        fg_slug: overrides.fg_slug ?? "fg-1",
        fg_code: overrides.fg_code ?? "FG-001",
        fg_name: overrides.fg_name ?? "HAMPERS Rose 100",
        category_slug: overrides.category_slug ?? "parfum",
        category_name: overrides.category_name ?? "Parfum",
        size: overrides.size ?? 100,
        distribution_percentage: overrides.distribution_percentage ?? 100,
        reference_distribution_percentage:
            overrides.reference_distribution_percentage ?? null,
        safety_percentage: overrides.safety_percentage ?? 20,
    }) satisfies Parameters<typeof suggestForecastGroups>[0][number];

describe("normalizeForecastGroupName", () => {
    test("uppercases trimmed names and removes one leading HAMPERS prefix", () => {
        expect(normalizeForecastGroupName("  hampers rose 100  ")).toBe("ROSE");
        expect(normalizeForecastGroupName("HAMPERS HAMPERS Rose 100")).toBe(
            "HAMPERS ROSE",
        );
    });
});

describe("suggestForecastGroups", () => {
    test("groups only by normalized base name", () => {
        const result = suggestForecastGroups([
            mkFg({
                fg_slug: "fg-parfum",
                fg_name: "HAMPERS Rose 100",
                category_slug: "hampers-parfum",
            }),
            mkFg({
                fg_slug: "fg-edp",
                fg_name: "Rose 110",
                category_slug: "edp",
                size: 110,
            }),
            mkFg({
                fg_slug: "fg-atomizer",
                fg_name: "Rose",
                category_slug: "atomizer",
                size: 15,
            }),
        ]);

        expect(result.groups).toHaveLength(1);
        expect(result.groups[0]?.name).toBe("ROSE");
        expect(result.groups[0]?.members).toHaveLength(3);
    });

    test("classifies others, atomizer, anchors, and independent fallback", () => {
        const result = suggestForecastGroups([
            mkFg({
                fg_slug: "fg-others",
                fg_name: "Display Stand",
                category_slug: "premium-display",
                size: 50,
            }),
            mkFg({
                fg_slug: "fg-atom",
                fg_name: "Atomizer Gold",
                category_slug: "atomizer",
                size: 15,
            }),
            mkFg({
                fg_slug: "fg-edp",
                fg_name: "Rose 110",
                category_slug: "EDP",
                size: 110,
            }),
            mkFg({
                fg_slug: "fg-parfum",
                fg_name: "Musk 120",
                category_slug: "perfume",
                size: 120,
            }),
            mkFg({
                fg_slug: "fg-independent",
                fg_name: "Tester",
                category_slug: "unknown",
                size: 9,
            }),
        ]);

        const member = (slug: string) =>
            result.groups
                .flatMap((group) => group.members)
                .find((item) => item.fg_slug === slug);
        expect(
            result.groups.find((group) => group.name === "DISPLAY STAND")
                ?.is_others,
        ).toBe(true);
        expect(member("fg-others")?.role).toBe("INDEPENDENT");
        expect(member("fg-atom")?.role).toBe("FULL_ATOM");
        expect(member("fg-edp")?.role).toBe("ANCHOR");
        expect(member("fg-parfum")?.role).toBe("ANCHOR");
        expect(member("fg-independent")?.role).toBe("INDEPENDENT");
        expect(
            result.diagnostics.some(
                (item) => item.fg_slug === "fg-independent",
            ),
        ).toBe(true);
    });

    test("suggests anchor and mirrors while preserving ACUAN values", () => {
        const groups = suggestForecastGroups([
            mkFg({
                fg_slug: "fg-anchor",
                fg_code: "FG-100",
                fg_name: "HAMPERS Rose 100",
                category_slug: "hampers-parfum",
                size: 100,
                distribution_percentage: 120,
                reference_distribution_percentage: null,
            }),
            mkFg({
                fg_slug: "fg-mirror-110",
                fg_code: "FG-110",
                fg_name: "Rose 110",
                category_slug: "parfum",
                size: 110,
                distribution_percentage: 80,
                reference_distribution_percentage: 125,
            }),
            mkFg({
                fg_slug: "fg-mirror-2",
                fg_code: "FG-002",
                fg_name: "Rose 2",
                category_slug: "parfum",
                size: 2,
                distribution_percentage: 70,
                reference_distribution_percentage: null,
            }),
        ]);

        const rose = groups.groups.find((group) => group.name === "ROSE")!;
        expect(rose.members.map((member) => member.fg_slug)).toEqual([
            "fg-mirror-2",
            "fg-anchor",
            "fg-mirror-110",
        ]);
        expect(
            rose.members.find((member) => member.fg_slug === "fg-anchor")?.role,
        ).toBe("ANCHOR");
        expect(
            rose.members.find((member) => member.fg_slug === "fg-mirror-110")
                ?.role,
        ).toBe("MIRROR");
        expect(
            rose.members.find((member) => member.fg_slug === "fg-mirror-2")
                ?.role,
        ).toBe("MIRROR");
        expect(
            rose.members.find((member) => member.fg_slug === "fg-anchor")
                ?.reference_distribution_percentage,
        ).toBe(120);
        expect(
            rose.members.find((member) => member.fg_slug === "fg-mirror-110")
                ?.reference_distribution_percentage,
        ).toBe(125);
        expect(
            rose.members.find((member) => member.fg_slug === "fg-mirror-110")
                ?.mirror_source_fg_slug,
        ).toBe("fg-anchor");
        expect(
            rose.members.find((member) => member.fg_slug === "fg-mirror-2")
                ?.mirror_source_fg_slug,
        ).toBe("fg-anchor");
    });

    test("prioritizes mirror source size 100 then lowest FG code", () => {
        const groups = suggestForecastGroups([
            mkFg({
                fg_slug: "fg-120",
                fg_code: "FG-001",
                fg_name: "HAMPERS Rose 120",
                category_slug: "hampers-parfum",
                size: 120,
            }),
            mkFg({
                fg_slug: "fg-a",
                fg_code: "FG-020",
                fg_name: "HAMPERS Rose 100",
                category_slug: "hampers-parfum",
                size: 100,
                distribution_percentage: 100,
            }),
            mkFg({
                fg_slug: "fg-b",
                fg_code: "FG-010",
                fg_name: "HAMPERS Rose 100",
                category_slug: "hampers-parfum",
                size: 100,
                distribution_percentage: 100,
            }),
            mkFg({
                fg_slug: "fg-c",
                fg_code: "FG-030",
                fg_name: "Rose 2",
                category_slug: "parfum",
                size: 2,
                distribution_percentage: 100,
            }),
        ]);

        const rose = groups.groups.find((group) => group.name === "ROSE")!;
        expect(
            rose.members.find((member) => member.fg_slug === "fg-c")
                ?.mirror_source_fg_slug,
        ).toBe("fg-b");
    });

    test("keeps 0, 125, and 200 percentage points without clamping", () => {
        const result = suggestForecastGroups([
            mkFg({
                fg_slug: "fg-zero",
                fg_name: "Zero",
                distribution_percentage: 0,
                reference_distribution_percentage: 0,
            }),
            mkFg({
                fg_slug: "fg-125",
                fg_name: "One Two Five",
                distribution_percentage: 125,
                reference_distribution_percentage: null,
            }),
            mkFg({
                fg_slug: "fg-200",
                fg_name: "Two Hundred",
                distribution_percentage: 200,
                reference_distribution_percentage: 200,
            }),
        ]);
        const members = result.groups.flatMap((group) => group.members);

        expect(
            members.find((member) => member.fg_slug === "fg-zero")
                ?.reference_distribution_percentage,
        ).toBe(0);
        expect(
            members.find((member) => member.fg_slug === "fg-125")
                ?.reference_distribution_percentage,
        ).toBe(125);
        expect(
            members.find((member) => member.fg_slug === "fg-200")
                ?.distribution_percentage,
        ).toBe(200);
    });
});
