import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { normalizeSlug } from "../../../lib/utils/normalize-slug.js";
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
        ).toBeDefined();
        expect(member("fg-others")?.role).toBe("SINGLE");
        expect(member("fg-atom")?.role).toBe("ATOMIZER");
        expect(member("fg-edp")?.role).toBe("MAIN_BOTTLE");
        expect(member("fg-parfum")?.role).toBe("MAIN_BOTTLE");
        expect(member("fg-independent")?.role).toBe("SINGLE");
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
        ).toBe("MAIN_BOTTLE");
        expect(
            rose.members.find((member) => member.fg_slug === "fg-mirror-110")
                ?.role,
        ).toBe("VIAL");
        expect(
            rose.members.find((member) => member.fg_slug === "fg-mirror-2")
                ?.role,
        ).toBe("VIAL");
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

describe("suggestForecastGroups — role from FG code", () => {
    const roleOf = (
        items: Parameters<typeof mkFg>[0][],
        slug: string,
    ) =>
        suggestForecastGroups(items.map((item) => mkFg(item)))
            .groups.flatMap((group) => group.members)
            .find((member) => member.fg_slug === slug);

    test.each(["PP120E-ROS", "PW110E-ROS", "PU120E-ROS"])(
        "%s is MAIN_BOTTLE whatever its category says",
        (code) => {
            const member = roleOf(
                [
                    {
                        fg_slug: "fg-main",
                        fg_code: code,
                        fg_name: "Rose",
                        category_slug: "ext",
                        size: 110,
                    },
                ],
                "fg-main",
            );
            expect(member?.role).toBe("MAIN_BOTTLE");
        },
    );

    test("a V code is always a VIAL, even when it has no Main Bottle", () => {
        const result = suggestForecastGroups([
            mkFg({
                fg_slug: "fg-vial",
                fg_code: "V2E-LONE",
                fg_name: "Lone",
                category_slug: "ext",
                size: 2,
            }),
        ]);
        const member = result.groups[0]!.members[0]!;
        expect(member.role).toBe("VIAL");
        expect(member.mirror_source_fg_slug).toBeNull();
        expect(
            result.diagnostics.some((item) => item.fg_slug === "fg-vial"),
        ).toBe(true);
    });

    test("a vial mirrors the Main Bottle of the same family letter", () => {
        const result = suggestForecastGroups([
            mkFg({ fg_slug: "main-e", fg_code: "PW110E-ROS", fg_name: "Rose", category_slug: "ext", size: 110 }),
            mkFg({ fg_slug: "main-p", fg_code: "PW110P-ROS", fg_name: "Rose", category_slug: "perfume-intense", size: 110 }),
            mkFg({ fg_slug: "vial-e", fg_code: "V2E-ROS", fg_name: "Rose", category_slug: "ext", size: 2 }),
            mkFg({ fg_slug: "vial-p", fg_code: "V2P-ROS", fg_name: "Rose", category_slug: "perfume-intense", size: 2 }),
        ]);
        const members = result.groups[0]!.members;
        const find = (slug: string) => members.find((m) => m.fg_slug === slug)!;
        expect(find("main-e").role).toBe("MAIN_BOTTLE");
        expect(find("main-p").role).toBe("MAIN_BOTTLE");
        expect(find("vial-e")).toMatchObject({ role: "VIAL", mirror_source_fg_slug: "main-e" });
        expect(find("vial-p")).toMatchObject({ role: "VIAL", mirror_source_fg_slug: "main-p" });
    });

    test("the family letter in the code wins over a mismatching category", () => {
        // Real seed data: V2P-MRF is filed under EXT.
        const result = suggestForecastGroups([
            mkFg({ fg_slug: "main-p", fg_code: "PW110P-MRF", fg_name: "Mr", category_slug: "perfume-intense", size: 110 }),
            mkFg({ fg_slug: "vial-p", fg_code: "V2P-MRF", fg_name: "Mr", category_slug: "ext", size: 2 }),
        ]);
        const vial = result.groups[0]!.members.find((m) => m.fg_slug === "vial-p")!;
        expect(vial).toMatchObject({ role: "VIAL", mirror_source_fg_slug: "main-p" });
    });

    test.each([
        ["ext", 120],
        ["parfume", 110],
        ["parfum", 100],
        ["perfume-intense", 120],
    ])("falls back to category %s when the code has no PP/PW/PU/V prefix", (category, size) => {
        const member = roleOf(
            [{ fg_slug: "fg-x", fg_code: "ZZ-1", fg_name: "Solo", category_slug: category, size }],
            "fg-x",
        );
        expect(member?.role).toBe("MAIN_BOTTLE");
    });

    test("display and atomizer codes keep their own roles", () => {
        const result = suggestForecastGroups([
            mkFg({ fg_slug: "disp", fg_code: "DW110E-ROS", fg_name: "Rose", category_slug: "display-ext", size: 110 }),
            mkFg({ fg_slug: "atom", fg_code: "A10M-ROS", fg_name: "Rose", category_slug: "atomizer", size: 10 }),
        ]);
        const members = result.groups[0]!.members;
        expect(members.find((m) => m.fg_slug === "disp")?.role).toBe("SINGLE");
        expect(members.find((m) => m.fg_slug === "atom")?.role).toBe("ATOMIZER");
    });
});

describe("suggestForecastGroups — real seed data (fg.json)", () => {
    type SeedFg = {
        code: string; slug: string; name: string; category: string; size: number | null;
        forecast_param: { distribution_percentage: number; reference_distribution_percentage: number; safety_percentage: number };
    };
    const seed = JSON.parse(
        readFileSync(new URL("../../../../prisma/seed-data/fg.json", import.meta.url), "utf8"),
    ) as SeedFg[];
    const roles = new Map(
        suggestForecastGroups(
            seed.map((item) => ({
                fg_slug: item.slug,
                fg_code: item.code,
                fg_name: item.name,
                category_slug: normalizeSlug(item.category),
                category_name: item.category,
                size: item.size ?? 0,
                distribution_percentage: item.forecast_param.distribution_percentage,
                reference_distribution_percentage: item.forecast_param.reference_distribution_percentage,
                safety_percentage: item.forecast_param.safety_percentage,
            })),
        ).groups.flatMap((group) => group.members.map((m) => [m.fg_slug, m.role] as const)),
    );
    const roleByCode = (code: string) =>
        roles.get(seed.find((item) => item.code === code)!.slug);

    test("every PP/PW/PU code is a MAIN_BOTTLE and every V code is a VIAL", () => {
        const mains = seed.filter((i) => /^(PP|PW|PU)\d/.test(i.code));
        const vials = seed.filter((i) => /^V\d/.test(i.code));
        expect(mains.length).toBe(37);
        expect(vials.length).toBe(41);
        for (const item of mains) expect(roles.get(item.slug)).toBe("MAIN_BOTTLE");
        for (const item of vials) expect(roles.get(item.slug)).toBe("VIAL");
    });

    test("atomizers, displays and 15ml items keep their roles", () => {
        expect(roleByCode("A10M-24H")).toBe("ATOMIZER");
        expect(roleByCode("DW110E-GOR")).toBe("SINGLE");
        expect(roleByCode("15GL-GOR")).toBe("SINGLE");
    });
});
