import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { normalizeSlug } from "../../../lib/utils/normalize-slug.js";
import {
    normalizeForecastGroupName,
    suggestForecastGroups,
} from "../../../lib/planning/settings.bootstrap.engine.js";

const mkFg = (
    overrides: Partial<Parameters<typeof suggestForecastGroups>[0][number]>,
) =>
    ({
        key: overrides.key ?? "fg-1",
        code: overrides.code ?? "FG-001",
        name: overrides.name ?? "HAMPERS Rose 100",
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
                key: "fg-parfum",
                name: "HAMPERS Rose 100",
                category_slug: "hampers-parfum",
            }),
            mkFg({
                key: "fg-edp",
                name: "Rose 110",
                category_slug: "edp",
                size: 110,
            }),
            mkFg({
                key: "fg-atomizer",
                name: "Rose",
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
                key: "fg-others",
                name: "Display Stand",
                category_slug: "premium-display",
                size: 50,
            }),
            mkFg({
                key: "fg-atom",
                name: "Atomizer Gold",
                category_slug: "atomizer",
                size: 15,
            }),
            mkFg({
                key: "fg-edp",
                name: "Rose 110",
                category_slug: "EDP",
                size: 110,
            }),
            mkFg({
                key: "fg-parfum",
                name: "Musk 120",
                category_slug: "perfume",
                size: 120,
            }),
            mkFg({
                key: "fg-independent",
                name: "Tester",
                category_slug: "unknown",
                size: 9,
            }),
        ]);

        const member = (slug: string) =>
            result.groups
                .flatMap((group) => group.members)
                .find((item) => item.key === slug);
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
                (item) => item.key === "fg-independent",
            ),
        ).toBe(true);
    });

    test("suggests Main Bottle and Vial roles while preserving ACUAN values", () => {
        const groups = suggestForecastGroups([
            mkFg({
                key: "fg-anchor",
                code: "FG-100",
                name: "HAMPERS Rose 100",
                category_slug: "hampers-parfum",
                size: 100,
                distribution_percentage: 120,
                reference_distribution_percentage: null,
            }),
            mkFg({
                key: "fg-vial-110",
                code: "FG-110",
                name: "Rose 110",
                category_slug: "parfum",
                size: 110,
                distribution_percentage: 80,
                reference_distribution_percentage: 125,
            }),
            mkFg({
                key: "fg-vial-2",
                code: "FG-002",
                name: "Rose 2",
                category_slug: "parfum",
                size: 2,
                distribution_percentage: 70,
                reference_distribution_percentage: null,
            }),
        ]);

        const rose = groups.groups.find((group) => group.name === "ROSE")!;
        expect(rose.members.map((member) => member.key)).toEqual([
            "fg-vial-2",
            "fg-anchor",
            "fg-vial-110",
        ]);
        expect(
            rose.members.find((member) => member.key === "fg-anchor")?.role,
        ).toBe("MAIN_BOTTLE");
        expect(
            rose.members.find((member) => member.key === "fg-vial-110")
                ?.role,
        ).toBe("VIAL");
        expect(
            rose.members.find((member) => member.key === "fg-vial-2")
                ?.role,
        ).toBe("VIAL");
        expect(
            rose.members.find((member) => member.key === "fg-anchor")
                ?.reference_distribution_percentage,
        ).toBe(120);
        expect(
            rose.members.find((member) => member.key === "fg-vial-110")
                ?.reference_distribution_percentage,
        ).toBe(125);
    });

    test("keeps 0, 125, and 200 percentage points without clamping", () => {
        const result = suggestForecastGroups([
            mkFg({
                key: "fg-zero",
                name: "Zero",
                distribution_percentage: 0,
                reference_distribution_percentage: 0,
            }),
            mkFg({
                key: "fg-125",
                name: "One Two Five",
                distribution_percentage: 125,
                reference_distribution_percentage: null,
            }),
            mkFg({
                key: "fg-200",
                name: "Two Hundred",
                distribution_percentage: 200,
                reference_distribution_percentage: 200,
            }),
        ]);
        const members = result.groups.flatMap((group) => group.members);

        expect(
            members.find((member) => member.key === "fg-zero")
                ?.reference_distribution_percentage,
        ).toBe(0);
        expect(
            members.find((member) => member.key === "fg-125")
                ?.reference_distribution_percentage,
        ).toBe(125);
        expect(
            members.find((member) => member.key === "fg-200")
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
            .find((member) => member.key === slug);

    test.each(["PP120E-ROS", "PW110E-ROS", "PU120E-ROS"])(
        "%s is MAIN_BOTTLE whatever its category says",
        (code) => {
            const member = roleOf(
                [
                    {
                        key: "fg-main",
                        code: code,
                        name: "Rose",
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
                key: "fg-vial",
                code: "V2E-LONE",
                name: "Lone",
                category_slug: "ext",
                size: 2,
            }),
        ]);
        const member = result.groups[0]!.members[0]!;
        expect(member.role).toBe("VIAL");
        expect(
            result.diagnostics.some((item) => item.key === "fg-vial"),
        ).toBe(false);
    });

    test("a vial code resolves to the Vial role next to its family Main Bottle", () => {
        const result = suggestForecastGroups([
            mkFg({ key: "main-e", code: "PW110E-ROS", name: "Rose", category_slug: "ext", size: 110 }),
            mkFg({ key: "main-p", code: "PW110P-ROS", name: "Rose", category_slug: "perfume-intense", size: 110 }),
            mkFg({ key: "vial-e", code: "V2E-ROS", name: "Rose", category_slug: "ext", size: 2 }),
            mkFg({ key: "vial-p", code: "V2P-ROS", name: "Rose", category_slug: "perfume-intense", size: 2 }),
        ]);
        const members = result.groups[0]!.members;
        const find = (slug: string) => members.find((m) => m.key === slug)!;
        expect(find("main-e").role).toBe("MAIN_BOTTLE");
        expect(find("main-p").role).toBe("MAIN_BOTTLE");
        expect(find("vial-e").role).toBe("VIAL");
        expect(find("vial-p").role).toBe("VIAL");
    });

    test("the family letter in the code wins over a mismatching category", () => {
        // Real seed data: V2P-MRF is filed under EXT.
        const result = suggestForecastGroups([
            mkFg({ key: "main-p", code: "PW110P-MRF", name: "Mr", category_slug: "perfume-intense", size: 110 }),
            mkFg({ key: "vial-p", code: "V2P-MRF", name: "Mr", category_slug: "ext", size: 2 }),
        ]);
        const vial = result.groups[0]!.members.find((m) => m.key === "vial-p")!;
        expect(vial.role).toBe("VIAL");
    });

    test.each([
        ["ext", 120],
        ["parfume", 110],
        ["parfum", 100],
        ["perfume-intense", 120],
    ])("falls back to category %s when the code has no PP/PW/PU/V prefix", (category, size) => {
        const member = roleOf(
            [{ key: "fg-x", code: "ZZ-1", name: "Solo", category_slug: category, size }],
            "fg-x",
        );
        expect(member?.role).toBe("MAIN_BOTTLE");
    });

    test("display and atomizer codes keep their own roles", () => {
        const result = suggestForecastGroups([
            mkFg({ key: "disp", code: "DW110E-ROS", name: "Rose", category_slug: "display-ext", size: 110 }),
            mkFg({ key: "atom", code: "A10M-ROS", name: "Rose", category_slug: "atomizer", size: 10 }),
        ]);
        const members = result.groups[0]!.members;
        expect(members.find((m) => m.key === "disp")?.role).toBe("SINGLE");
        expect(members.find((m) => m.key === "atom")?.role).toBe("ATOMIZER");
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
                key: item.slug,
                code: item.code,
                name: item.name,
                category_slug: normalizeSlug(item.category),
                category_name: item.category,
                size: item.size ?? 0,
                distribution_percentage: item.forecast_param.distribution_percentage,
                reference_distribution_percentage: item.forecast_param.reference_distribution_percentage,
                safety_percentage: item.forecast_param.safety_percentage,
            })),
        ).groups.flatMap((group) => group.members.map((m) => [m.key, m.role] as const)),
    );
    const roleByCode = (code: string) =>
        roles.get(seed.find((item) => item.code === code)!.slug);

    test("every PP/PW/PU code is a MAIN_BOTTLE and every V code is a VIAL", () => {
        const mains = seed.filter((i) => /^(PP|PW|PU)\d/.test(i.code));
        const vials = seed.filter((i) => /^V\d/.test(i.code));
        expect(mains.length).toBe(4);
        expect(vials.length).toBe(4);
        for (const item of mains) expect(roles.get(item.slug)).toBe("MAIN_BOTTLE");
        for (const item of vials) expect(roles.get(item.slug)).toBe("VIAL");
    });

    test("atomizers, displays and 15ml items keep their roles", () => {
        expect(roleByCode("A10M-GOR")).toBe("ATOMIZER");
        expect(roleByCode("DW110E-GOR")).toBe("SINGLE");
        expect(roleByCode("15GL-GOR")).toBe("SINGLE");
    });
});
