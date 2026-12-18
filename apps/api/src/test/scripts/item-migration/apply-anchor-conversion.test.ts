import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { unitOptionsFor } from "@erp/shared/lib/unit-ratio";
import prisma from "../../../config/prisma.js";
import { normalizeSlug } from "../../../lib/utils/normalize-slug.js";
import { runApply } from "../../../../scripts/item-migration/apply.js";
import { planAnchorConversions } from "../../../../scripts/item-migration/anchor-conversion.js";
import type { IdentityMap } from "../../../../scripts/item-migration/identity-map.js";
import { findMismatches } from "../../../../scripts/item-migration/control-totals.js";
import { runDryRun } from "../../../../scripts/item-migration/index.js";
import { itemBomProduct } from "../../../lib/planning/recipe-bom.utils.js";
import { createFgRecipe, createUnit } from "./legacy-fixture.js";
import { cleanupItemWorld } from "./legacy-fixture.js";
import { itemBySku, resetApplyWorld, seedPair, seedRm, stageOneTwoCounts, NOTHING_WRITTEN } from "./apply-fixture.js";

// T8b (Q27, X5): the anchor conversion of a frozen anchor group becomes the unit conversion of the KA item, and each
// KT recipe line that uses the KA gets the anchor unit (the sheet) as its line unit. The tests use the legacy tables
// `rm_anchor_groups` and `rm_anchor_group_items` as the frozen source.

const LABEL = "IMIG Lembar";
const GROUP = "IMIG Kertas Absorb";
const SPA = "0.244389231";

async function cleanupAnchorWorld(): Promise<void> {
    await prisma.rmAnchorGroupItem.deleteMany({});
    await prisma.rmAnchorGroup.deleteMany({});
    await cleanupItemWorld();
    await prisma.unitConversion.deleteMany({ where: { name: { startsWith: "IMIG" } } });
    await prisma.unit.deleteMany({ where: { OR: [{ slug: "imig-lembar" }, { slug: { contains: "-per-imig-lembar" } }] } });
}

beforeEach(async () => {
    await cleanupAnchorWorld();
    await resetApplyWorld();
});
afterEach(async () => {
    await cleanupAnchorWorld();
    await resetApplyWorld();
});

/** One KA (RM, unit KG), a group with the given members (code, yield), and one KT recipe line per member. */
async function seedAnchorGroup(members: Array<{ code: string; yield: number }>, options: { name?: string; spa?: string } = {}) {
    const kg = await createUnit();
    const ka = await seedRm("KA-IMIG", { unit_id: kg });
    const memberRows = [];
    for (const member of members) {
        const { fg, rm } = await seedPair(member.code);
        await createFgRecipe(fg.id, [{ rm_id: ka.id, quantity: 0.006944 }]);
        memberRows.push({ fg, rm, yield: member.yield });
    }
    await prisma.rmAnchorGroup.create({
        data: {
            name: options.name ?? GROUP, anchor_unit_label: LABEL, units_per_pack: 100, stock_per_anchor_unit: options.spa ?? SPA,
            items: {
                create: [
                    { rm_id: ka.id, role: "ANCHOR" },
                    ...memberRows.map((member) => ({ rm_id: member.rm.id, role: "MEMBER" as const, yield_per_anchor_unit: member.yield })),
                ],
            },
        },
    });
    return { kg, ka, memberRows };
}

async function readConversion(name: string) {
    return prisma.unitConversion.findFirst({
        where: { name }, include: { levels: { orderBy: { id: "asc" }, include: { parent_unit: true, child_unit: true } }, base_unit: true },
    });
}

describe("runApply: KA unit conversion from the frozen anchor group (Q27)", () => {
    test("creates the conversion of the KA item: base unit = KA unit, a sheet level, one branch per member piece size", async () => {
        const { kg, memberRows } = await seedAnchorGroup([{ code: "KTB-A", yield: 144 }, { code: "KTB-B", yield: 144 }, { code: "KTP-A", yield: 232 }]);

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const conversion = await readConversion(GROUP);
        expect(conversion).not.toBeNull();
        expect(conversion!.base_unit_id).toBe(kg);
        // Level 1: the sheet (0.244389231 KG = 1 lembar, written with 6 decimals as 244.389231 KG = 1000 lembar); then one branch per distinct yield.
        expect(conversion!.levels).toHaveLength(3);
        const [sheet, ...pieces] = conversion!.levels;
        expect(sheet!.parent_unit_id).toBe(kg);
        expect(sheet!.child_unit.name).toBe(LABEL);
        expect(pieces.every((level) => level.parent_unit_id === sheet!.child_unit_id)).toBe(true);
        expect(pieces.map((level) => level.child_quantity.toString()).sort()).toEqual(["144", "232"]);
        expect(pieces.every((level) => level.parent_quantity.toString() === "1")).toBe(true);
        expect(new Set(memberRows.map((member) => member.rm.id)).size).toBe(3);

        const item = await itemBySku("KA-IMIG");
        expect(item!.unit_conversion_id).toBe(conversion!.id);
        expect(item!.unit_id).toBe(kg);
    });

    test("the sheet unit has the exact stock per anchor unit as its ratio to the KA unit (no rounding)", async () => {
        await seedAnchorGroup([{ code: "KTB-A", yield: 144 }]);

        await runApply(prisma, { mapping: null });

        const conversion = (await readConversion(GROUP))!;
        const options = unitOptionsFor({ id: conversion.base_unit_id, name: "" }, {
            base_unit: { id: conversion.base_unit_id, name: "" },
            levels: conversion.levels.map((level) => ({
                parent_unit: { id: level.parent_unit_id, name: "" }, parent_quantity: level.parent_quantity.toFixed(),
                child_unit: { id: level.child_unit_id, name: "" }, child_quantity: level.child_quantity.toFixed(),
            })),
        });
        const sheetUnit = conversion.levels[0]!.child_unit_id;
        const ratio = options.find((option) => option.unit_id === sheetUnit)!.ratio;
        expect(new Prisma.Decimal(ratio.n).div(ratio.d).toFixed()).toBe(SPA);
        // One piece of a member with yield 144 is 1/144 sheet.
        const piece = options.find((option) => option.unit_id === conversion.levels[1]!.child_unit_id)!.ratio;
        expect(new Prisma.Decimal(piece.n).div(piece.d).mul(144).toFixed()).toBe(SPA);
    });

    test("sets the line unit of each migrated KT recipe line that uses the KA; another line stays NULL", async () => {
        const { memberRows } = await seedAnchorGroup([{ code: "KTB-A", yield: 144 }, { code: "KTB-B", yield: 144 }]);
        const other = await seedRm("BTL-IMIG");
        await prisma.fGRecipeItem.create({ data: { fg_id: memberRows[0]!.fg.id, rm_id: other.id, quantity: 1 } });

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const conversion = (await readConversion(GROUP))!;
        const ka = (await itemBySku("KA-IMIG"))!;
        const kaLines = await prisma.productionRecipeLine.findMany({ where: { component_item_id: ka.id } });
        expect(kaLines).toHaveLength(2);
        // Q30: a member line takes the piece unit of its yield branch (level 2), not the sheet.
        const pieceUnit = conversion.levels[1]!.child_unit_id;
        expect(kaLines.every((line) => line.unit_id === pieceUnit)).toBe(true);
        const bottle = (await itemBySku("BTL-IMIG"))!;
        const bottleLines = await prisma.productionRecipeLine.findMany({ where: { component_item_id: bottle.id } });
        expect(bottleLines.length).toBeGreaterThan(0);
        expect(bottleLines.every((line) => line.unit_id === null)).toBe(true);
    });

    test("the KA need of a KT item equals the anchor need of main: sheets × stock per anchor unit", async () => {
        await seedAnchorGroup([{ code: "KTB-A", yield: 144 }]);

        await runApply(prisma, { mapping: null });

        const conversion = (await readConversion(GROUP))!;
        const ka = (await itemBySku("KA-IMIG"))!;
        const line = await prisma.productionRecipeLine.findFirstOrThrow({ where: { component_item_id: ka.id } });
        const options = unitOptionsFor({ id: conversion.base_unit_id, name: "" }, {
            base_unit: { id: conversion.base_unit_id, name: "" },
            levels: conversion.levels.map((level) => ({
                parent_unit: { id: level.parent_unit_id, name: "" }, parent_quantity: level.parent_quantity.toFixed(),
                child_unit: { id: level.child_unit_id, name: "" }, child_quantity: level.child_quantity.toFixed(),
            })),
        });
        const ratio = options.find((option) => option.unit_id === line.unit_id)!.ratio;

        // 23,750 pieces of the KT item per month (gap analysis X5, KTB-GOR).
        const need = itemBomProduct(23_750, line.quantity.toFixed(), ratio, false, null);
        // Q30: main derives the anchor need from the yield: pieces ÷ 144 × stock per anchor unit (no rounded line quantity).
        const mainNeed = new Prisma.Decimal(23_750).div(144).mul(SPA);
        expect(line.quantity.toFixed()).toBe("1");
        expect(need.toFixed(6)).toBe(mainNeed.toFixed(6));
        // 23,750 ÷ 144 = 164.93 sheets; × 0.244389231 = 40.3081 KG. Read as KG directly (the defect) it would be 164.93.
        expect(need.toFixed(2)).toBe("40.31");
    });

    test("Q30: each member line takes quantity 1 and the piece unit of its own yield; a line of a non-member FG keeps the sheet unit and its quantity", async () => {
        const { memberRows, ka } = await seedAnchorGroup([{ code: "KTP-PEL", yield: 240 }, { code: "KTP-OTH", yield: 232 }]);
        const nonMember = await seedPair("FG-IMIG-OTHER");
        await createFgRecipe(nonMember.fg.id, [{ rm_id: ka.id, quantity: 0.5 }]);

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const conversion = (await readConversion(GROUP))!;
        const sheetUnit = conversion.levels[0]!.child_unit_id;
        const pieceUnitOf = (pieceYield: string) => conversion.levels.find((level) => level.parent_unit_id === sheetUnit && level.child_quantity.toFixed() === pieceYield)!.child_unit_id;
        const kaItem = (await itemBySku("KA-IMIG"))!;
        for (const [index, pieceYield] of [[0, "240"], [1, "232"]] as const) {
            const memberItem = (await itemBySku(memberRows[index]!.fg.code))!;
            const line = await prisma.productionRecipeLine.findFirstOrThrow({ where: { recipe_item_id: memberItem.id, component_item_id: kaItem.id } });
            expect(line.quantity.toFixed()).toBe("1");
            expect(line.unit_id).toBe(pieceUnitOf(pieceYield));
        }
        const otherItem = (await itemBySku(nonMember.fg.code))!;
        const otherLine = await prisma.productionRecipeLine.findFirstOrThrow({ where: { recipe_item_id: otherItem.id, component_item_id: kaItem.id } });
        expect(otherLine.unit_id).toBe(sheetUnit);
        expect(otherLine.quantity.toFixed()).toBe("0.5");
    });

    test("a KA without an anchor group gets no conversion and its lines keep a NULL unit", async () => {
        const kg = await createUnit();
        const ka = await seedRm("KA-NOGROUP", { unit_id: kg });
        const { fg } = await seedPair("KTB-Z");
        await createFgRecipe(fg.id, [{ rm_id: ka.id, quantity: 0.5 }]);

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        expect(await prisma.unitConversion.count({ where: { name: { startsWith: "IMIG" } } })).toBe(0);
        const item = (await itemBySku("KA-NOGROUP"))!;
        expect(item.unit_conversion_id).toBeNull();
        const lines = await prisma.productionRecipeLine.findMany({ where: { component_item_id: item.id } });
        expect(lines).toHaveLength(1);
        expect(lines[0]!.unit_id).toBeNull();
    });

    test("control totals cover the conversions and the line units, and every total matches", async () => {
        await seedAnchorGroup([{ code: "KTB-A", yield: 144 }]);

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const totals = result.report.control_totals!;
        expect(findMismatches(totals)).toEqual([]);
        expect(totals.find((total) => total.name === "anchor_conversions")).toEqual({ name: "anchor_conversions", source: "1", target: "1" });
        expect(totals.find((total) => total.name === "anchor_line_units")).toEqual({ name: "anchor_line_units", source: "1", target: "1" });
        // Q30: the member lines that carry quantity 1 and a piece unit.
        expect(totals.find((total) => total.name === "anchor_line_pieces")).toEqual({ name: "anchor_line_pieces", source: "1", target: "1" });
    });

    test("a conversion with the group name that already exists refuses the run and writes nothing", async () => {
        await seedAnchorGroup([{ code: "KTB-A", yield: 144 }]);
        const base = await createUnit();
        await prisma.unitConversion.create({ data: { name: GROUP.toUpperCase(), base_unit_id: base } });

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(1);
        expect(result.lines.join("\n")).toContain(GROUP);
        expect(await stageOneTwoCounts()).toEqual(NOTHING_WRITTEN);
        expect(await prisma.unitConversion.count({ where: { name: { startsWith: "IMIG" } } })).toBe(1);
    });

    test("a group with more piece sizes than a conversion holds (20 units, BR18) refuses the run and writes nothing", async () => {
        // The KA unit, the sheet, and 19 piece sizes are 21 units.
        await seedAnchorGroup(Array.from({ length: 19 }, (_, index) => ({ code: `KT-${index}`, yield: 100 + index })));

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(1);
        expect(result.lines.join("\n")).toContain(GROUP);
        expect(await stageOneTwoCounts()).toEqual(NOTHING_WRITTEN);
    });
});

describe("runApply: readable refusals before any write (security review findings 1 to 3)", () => {
    test("finding 1: two piece sizes of one group that give the same unit slug (1.5 and 15) refuse the run with a readable line", async () => {
        await seedAnchorGroup([{ code: "KTS-A", yield: 1.5 }, { code: "KTS-B", yield: 15 }]);

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(1);
        const text = result.lines.join("\n");
        expect(text).toContain(GROUP);
        expect(text).toContain("slug");
        expect(await stageOneTwoCounts()).toEqual(NOTHING_WRITTEN);
    });

    test("finding 1: a piece unit slug that exists with another name refuses the run", async () => {
        const { memberRows } = await seedAnchorGroup([{ code: "KTS-C", yield: 144 }]);
        const base = await prisma.unit.findUniqueOrThrow({ where: { id: memberRows[0]!.fg.unit_id! } });
        await prisma.unit.create({ data: { slug: normalizeSlug(`${base.name} 144 per ${LABEL}`), name: "IMIG Other Meaning" } });

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(1);
        expect(result.lines.join("\n")).toContain(GROUP);
        expect(result.lines.join("\n")).toContain("IMIG Other Meaning");
        expect(await stageOneTwoCounts()).toEqual(NOTHING_WRITTEN);
    });

    test("finding 1: a sheet unit slug that exists with another name refuses the run", async () => {
        await seedAnchorGroup([{ code: "KTS-D", yield: 144 }]);
        await prisma.unit.create({ data: { slug: normalizeSlug(LABEL), name: "IMIG Other Sheet" } });

        const result = await runApply(prisma, { mapping: null });

        expect(result.exitCode).toBe(1);
        expect(result.lines.join("\n")).toContain("IMIG Other Sheet");
        expect(await stageOneTwoCounts()).toEqual(NOTHING_WRITTEN);
    });

    // The frozen table has a CHECK (0 < yield <= 1,000,000), so a bad yield cannot be seeded. The plan is tested with a fake
    // read of one group, to prove that it refuses on its own and the database is not the only guard.
    const planWithYield = (pieceYield: string) => {
        const db = {
            rmAnchorGroup: { findMany: async () => [{
                id: 1, name: GROUP, anchor_unit_label: LABEL, stock_per_anchor_unit: new Prisma.Decimal("0.25"),
                items: [
                    { role: "ANCHOR", yield_per_anchor_unit: null, rm: { id: "ka", unit_id: 1 } },
                    { role: "MEMBER", yield_per_anchor_unit: new Prisma.Decimal(pieceYield), rm: { id: "m1", unit_id: 1 } },
                ],
            }] },
            unit: { findMany: async () => [{ id: 1, name: "KG", slug: "kg" }] },
            unitConversion: { findMany: async () => [] },
        } as unknown as Parameters<typeof planAnchorConversions>[0];
        const identity = { itemOfFg: () => { throw new Error("unused"); }, itemOfRm: (rmId: string) => ({ ref: `RM:${rmId}` }) } as unknown as IdentityMap;
        return planAnchorConversions(db, identity);
    };

    // s1-F1: the write stage reuses a unit by slug across all groups, so two groups that plan one slug with two names must refuse.
    const planGroups = (groups: Array<{ id: number; name: string; yield: string }>) => {
        const db = {
            rmAnchorGroup: { findMany: async () => groups.map((group) => ({
                id: group.id, name: group.name, anchor_unit_label: LABEL, stock_per_anchor_unit: new Prisma.Decimal("0.25"),
                items: [
                    { role: "ANCHOR", yield_per_anchor_unit: null, rm: { id: `ka${group.id}`, unit_id: 1 } },
                    { role: "MEMBER", yield_per_anchor_unit: new Prisma.Decimal(group.yield), rm: { id: `m${group.id}`, unit_id: 1 } },
                ],
            })) },
            unit: { findMany: async () => [{ id: 1, name: "KG", slug: "kg" }] },
            unitConversion: { findMany: async () => [] },
        } as unknown as Parameters<typeof planAnchorConversions>[0];
        const identity = { itemOfFg: () => { throw new Error("unused"); }, itemOfRm: (rmId: string) => ({ ref: `RM:${rmId}` }) } as unknown as IdentityMap;
        return planAnchorConversions(db, identity);
    };

    test("s1-F1: two groups that plan one piece unit slug with two names refuse, naming both units", async () => {
        const plan = await planGroups([{ id: 1, name: "IMIG G1", yield: "1.5" }, { id: 2, name: "IMIG G2", yield: "15" }]);

        expect(plan.conversions).toHaveLength(1);
        expect(plan.problems.join("\n")).toContain("IMIG G2");
        expect(plan.problems.join("\n")).toContain("slug");
    });

    test("s1-F1: two groups that plan the same piece unit name share the unit and plan without a problem", async () => {
        const plan = await planGroups([{ id: 1, name: "IMIG G1", yield: "144" }, { id: 2, name: "IMIG G2", yield: "144" }]);

        expect(plan.problems).toEqual([]);
        expect(plan.conversions).toHaveLength(2);
    });

    test("finding 2: the plan refuses a piece yield of 0 and a yield above the level limit with a readable line", async () => {
        for (const bad of ["0", "-1", "2000000000"]) {
            const plan = await planWithYield(bad);

            expect(plan.conversions).toEqual([]);
            expect(plan.problems.join("\n")).toContain("hasil potongan");
        }
    });

    test("finding 2: the plan accepts a normal piece yield", async () => {
        const plan = await planWithYield("144");

        expect(plan.problems).toEqual([]);
        expect(plan.conversions).toHaveLength(1);
    });

    // Stage 1 (`assertRequiredFields`) already refuses an RM without a unit in a full run, so the plan is tested on its own:
    // it must not skip the member silently.
    test("finding 3: the plan lists a member with a yield and no unit as a problem and plans no conversion for the group", async () => {
        await seedAnchorGroup([{ code: "KTN-A", yield: 144 }]);
        const noUnit = await seedRm("KTN-NOUNIT", { unit_id: null });
        const group = await prisma.rmAnchorGroup.findFirstOrThrow({ where: { name: GROUP } });
        await prisma.rmAnchorGroupItem.create({ data: { group_id: group.id, rm_id: noUnit.id, role: "MEMBER", yield_per_anchor_unit: 100 } });
        const identity = { itemOfFg: () => { throw new Error("unused"); }, itemOfRm: (rmId: string) => ({ ref: `RM:${rmId}` }) } as unknown as IdentityMap;

        const plan = await planAnchorConversions(prisma, identity);

        expect(plan.conversions).toEqual([]);
        expect(plan.problems.join("\n")).toContain(GROUP);
        expect(plan.problems.join("\n")).toContain(noUnit.id);
        expect(plan.problems.join("\n")).toContain("tanpa unit");
    });
});

describe("runDryRun: planned KA conversions", () => {
    test("lists each planned conversion with its sheet ratio and member piece sizes, and writes nothing", async () => {
        await seedAnchorGroup([{ code: "KTB-A", yield: 144 }, { code: "KTP-A", yield: 232 }]);

        const result = await runDryRun(prisma, { mapping: null });

        expect(result.exitCode).toBe(0);
        const text = result.lines.join("\n");
        expect(text).toContain("Konversi KA");
        expect(text).toContain(GROUP);
        expect(text).toContain(SPA);
        expect(text).toContain("144");
        expect(text).toContain("232");
        // Q30: the dry run lists the member lines that become quantity 1 in the piece unit.
        expect(text).toContain("2 baris resep anggota");
        expect(await prisma.unitConversion.count({ where: { name: { startsWith: "IMIG" } } })).toBe(0);
        expect(await prisma.item.count()).toBe(0);
    });

    test("lists nothing when no anchor group exists", async () => {
        await seedRm("RM-PLAIN");

        const result = await runDryRun(prisma, { mapping: null });

        expect(result.lines.join("\n")).not.toContain("Konversi KA");
    });
});
