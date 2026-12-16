import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import {
    componentRefusals,
    conversionIdsOf,
    findBatchRecipeLoop,
    findRecipeLoop,
    lockItemsInOrder,
    normalizeLineUnits,
    readReachableLoopEdges,
    recipeLoopError,
    recipeTargetRefusals,
    replaceRecipe,
    replaceRecipes,
    type ConversionTrees,
    type LockedItem,
    type RecipeLineInput,
} from "../../lib/recipe-write.js";
import { createItem } from "../../modules/application/item/item.service.js";
import { countingTx } from "../fixtures/counting-tx.js";
import { resetDatabase } from "../setup.js";

// T7: the recipe write steps of src/lib/recipe-write.ts (item FG builder, N2). The production recipe suites
// (src/test/production/recipe/) prove them through the routes. This file calls the functions directly.

const PREFIX = "RW-";
const UNIT = `${PREFIX}UNIT`;
const SIZE = 9945;
const ACTOR = "recipe-write@test.local";

const KG = { id: 1, name: "KG" };
const PACK = { id: 2, name: "PACK" };

const locked = (overrides: Partial<LockedItem> & { id: string }): LockedItem => ({
    sku: overrides.id,
    name: overrides.id,
    type: "RM",
    status: "ACTIVE",
    deleted_at: null,
    version: 1,
    is_others: false,
    plan_purchase: false,
    unit: "KG",
    unit_id: KG.id,
    unit_conversion_id: null,
    ...overrides,
});

const line = (component_item_id: string, unit_id?: number | null): RecipeLineInput => ({
    component_item_id,
    quantity: 1,
    use_size_calc: false,
    unit_id,
});

describe("componentRefusals: BR6, BR11 reasons per line", () => {
    test("names the reason of each refused line and keeps the line index", () => {
        const map = new Map<string, LockedItem>([
            ["ok", locked({ id: "ok" })],
            ["trashed", locked({ id: "trashed", deleted_at: new Date() })],
            ["others", locked({ id: "others", is_others: true })],
            ["fg-not-bought", locked({ id: "fg-not-bought", type: "FG", plan_purchase: false })],
            ["fg-bought", locked({ id: "fg-bought", type: "FG", plan_purchase: true })],
        ]);

        const refusals = componentRefusals(
            "fg",
            [line("ok"), line("fg"), line("missing"), line("trashed"), line("others"), line("fg-not-bought"), line("fg-bought")],
            map,
        );

        expect(refusals).toEqual([
            { index: 1, reason: "SELF" },
            { index: 2, reason: "UNKNOWN" },
            { index: 3, reason: "TRASHED" },
            { index: 4, reason: "OTHERS" },
            { index: 5, reason: "NOT_BOUGHT" },
        ]);
    });

    test("returns no refusal when every component is live", () => {
        const map = new Map<string, LockedItem>([["rm", locked({ id: "rm" })]]);

        expect(componentRefusals("fg", [line("rm")], map)).toEqual([]);
    });
});

describe("conversionIdsOf: the distinct conversion ids in id order", () => {
    test("drops null, undefined, and repeats, and sorts ascending", () => {
        const ids = conversionIdsOf([{ unit_conversion_id: 9 }, undefined, { unit_conversion_id: null }, { unit_conversion_id: 3 }, { unit_conversion_id: 9 }]);

        expect(ids).toEqual([3, 9]);
    });
});

describe("normalizeLineUnits: BR37, BR38", () => {
    const trees: ConversionTrees = new Map([
        [
            7,
            {
                base_unit: KG,
                levels: [{ parent_unit: KG, parent_quantity: "5000.000000", child_unit: PACK, child_quantity: "150.000000" }],
            },
        ],
    ]);
    const map = new Map<string, LockedItem>([["rm", locked({ id: "rm", unit_conversion_id: 7 })]]);

    test("stores the item unit as null and keeps a unit of the conversion", () => {
        const normalized = normalizeLineUnits([line("rm", KG.id), line("rm", PACK.id), line("rm"), line("rm", null)], map, trees);

        expect(normalized.map((entry) => entry.unit_id)).toEqual([null, PACK.id, null, null]);
    });

    test("refuses a unit that is not an option of its component with INVALID_RECIPE_UNIT and the line index", () => {
        expect(() => normalizeLineUnits([line("rm", PACK.id), line("rm", 99)], map, trees)).toThrow(
            expect.objectContaining({ statusCode: 400, code: "INVALID_RECIPE_UNIT", details: { lines: [{ index: 1 }] } }),
        );
    });

    test("fails loudly when the conversion of a component was not read", () => {
        expect(() => normalizeLineUnits([line("rm", PACK.id)], map, new Map())).toThrow("Unit conversion 7 of item rm was not read");
    });
});

const seedFg = (sku: string) =>
    createItem({ type: "FG", data: { sku, name: `${PREFIX}Parfum`, category: `${PREFIX}Parfum`, unit: UNIT, size: SIZE, gender: "WOMEN" } }, ACTOR);

async function cleanup(): Promise<void> {
    await prisma.productionRecipeLine.deleteMany({
        where: { OR: [{ recipe: { item: { sku: { startsWith: PREFIX } } } }, { component: { sku: { startsWith: PREFIX } } }] },
    });
    await prisma.productionRecipe.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
}

describe("the loop check and the writes against the real database", () => {
    beforeEach(async () => {
        await cleanup();
    });

    afterAll(async () => {
        await cleanup();
        await resetDatabase();
    });

    test("findRecipeLoop names the chain through two stored recipes, and recipeLoopError maps it to SKUs", async () => {
        const a = await seedFg(`${PREFIX}A`);
        const b = await seedFg(`${PREFIX}B`);
        const c = await seedFg(`${PREFIX}C`);
        // Stored: B holds C, C holds A. Saving A with B closes A → B → C → A.
        await replaceInTx(b.id, [c.id]);
        await replaceInTx(c.id, [a.id]);

        const chain = await prisma.$transaction((tx) => findRecipeLoop(tx, a.id, [b.id]));
        const error = await prisma.$transaction((tx) => recipeLoopError(tx, chain ?? []));

        expect(chain).toEqual([a.id, b.id, c.id, a.id]);
        expect(error).toMatchObject({
            statusCode: 400,
            code: "RECIPE_LOOP",
            message: `Resep berputar: ${PREFIX}A → ${PREFIX}B → ${PREFIX}C → ${PREFIX}A`,
            details: { chain: [`${PREFIX}A`, `${PREFIX}B`, `${PREFIX}C`, `${PREFIX}A`] },
        });
    });

    test("findRecipeLoop returns null when no chain returns to the FG item", async () => {
        const a = await seedFg(`${PREFIX}A`);
        const b = await seedFg(`${PREFIX}B`);
        const c = await seedFg(`${PREFIX}C`);
        await replaceInTx(b.id, [c.id]);

        const chain = await prisma.$transaction((tx) => findRecipeLoop(tx, a.id, [b.id]));

        expect(chain).toBeNull();
    });

    test("readReachableLoopEdges returns every stored line reachable from the seeds with both SKUs", async () => {
        const a = await seedFg(`${PREFIX}A`);
        const b = await seedFg(`${PREFIX}B`);
        const c = await seedFg(`${PREFIX}C`);
        const d = await seedFg(`${PREFIX}D`);
        await replaceInTx(a.id, [b.id]);
        await replaceInTx(b.id, [c.id]);
        await replaceInTx(d.id, [c.id]);

        const edges = await prisma.$transaction((tx) => readReachableLoopEdges(tx, [a.id]));
        const none = await prisma.$transaction((tx) => readReachableLoopEdges(tx, []));

        expect(edges.map((edge) => `${edge.from_sku}>${edge.to_sku}`).sort()).toEqual([`${PREFIX}A>${PREFIX}B`, `${PREFIX}B>${PREFIX}C`]);
        expect(none).toEqual([]);
    });

    test("lockItemsInOrder returns the rows by id with the unit name, and replaceRecipe replaces the lines", async () => {
        const a = await seedFg(`${PREFIX}A`);
        const b = await seedFg(`${PREFIX}B`);
        const c = await seedFg(`${PREFIX}C`);
        await replaceInTx(a.id, [b.id]);

        const rows = await prisma.$transaction(async (tx) => {
            const map = await lockItemsInOrder(tx, [c.id, a.id, "missing-id"]);
            await replaceRecipe(tx, a.id, { description: "second", items: [line(c.id), line(c.id)] }, ACTOR);
            return map;
        });

        expect([...rows.keys()].sort()).toEqual([a.id, c.id].sort());
        expect(rows.get(a.id)).toMatchObject({ sku: `${PREFIX}A`, type: "FG", unit: UNIT, version: 1 });
        const stored = await prisma.productionRecipeLine.findMany({ where: { recipe_item_id: a.id }, orderBy: { id: "asc" } });
        expect(stored.map((row) => row.component_item_id)).toEqual([c.id, c.id]);
        const header = await prisma.productionRecipe.findUniqueOrThrow({ where: { item_id: a.id } });
        expect(header.description).toBe("second");
    });
});

describe("replaceRecipes: N5, one batched write for every member (D09)", () => {
    beforeEach(async () => {
        await cleanup();
    });

    afterAll(async () => {
        await cleanup();
    });

    const batchLine = (component_item_id: string, unit_id: number | null, use_size_calc: boolean, quantity: number): RecipeLineInput =>
        ({ component_item_id, quantity, unit_id, use_size_calc });

    test("writes three recipes in 4 statements, whatever the row count, with units and use_size_calc", async () => {
        const a = await seedFg(`${PREFIX}A`);
        const b = await seedFg(`${PREFIX}B`);
        const c = await seedFg(`${PREFIX}C`);
        const rm1 = await seedFg(`${PREFIX}R1`);
        const rm2 = await seedFg(`${PREFIX}R2`);
        const unit = await prisma.unit.findFirstOrThrow({ where: { name: UNIT }, select: { id: true } });
        let calls = 0;

        await prisma.$transaction((tx) =>
            replaceRecipes(
                countingTx(tx, () => { calls += 1; }),
                [
                    { itemId: a.id, items: [batchLine(rm1.id, unit.id, true, 2), batchLine(rm2.id, null, false, 3)] },
                    { itemId: b.id, items: [batchLine(rm1.id, null, false, 1)] },
                    { itemId: c.id, items: [batchLine(rm2.id, unit.id, true, 4)] },
                ],
                ACTOR,
            ),
        );

        expect(calls).toBe(4);
        const lines = await prisma.productionRecipeLine.findMany({ where: { recipe_item_id: { in: [a.id, b.id, c.id] } }, orderBy: { id: "asc" } });
        expect(lines.map((row) => [row.recipe_item_id, row.component_item_id, Number(row.quantity), row.unit_id, row.use_size_calc])).toEqual([
            [a.id, rm1.id, 2, unit.id, true],
            [a.id, rm2.id, 3, null, false],
            [b.id, rm1.id, 1, null, false],
            [c.id, rm2.id, 4, unit.id, true],
        ]);
        const headers = await prisma.productionRecipe.findMany({ where: { item_id: { in: [a.id, b.id, c.id] } } });
        expect(headers).toHaveLength(3);
        expect(headers.every((header) => header.item_type === "FG" && header.updated_by === ACTOR)).toBe(true);
    });

    test("replaces the stored lines of a member and keeps one header", async () => {
        const a = await seedFg(`${PREFIX}A`);
        const rm = await seedFg(`${PREFIX}R1`);
        const other = await seedFg(`${PREFIX}R2`);
        await replaceInTx(a.id, [rm.id, rm.id]);

        await prisma.$transaction((tx) => replaceRecipes(tx, [{ itemId: a.id, items: [batchLine(other.id, null, false, 1)] }], ACTOR));

        const stored = await prisma.productionRecipeLine.findMany({ where: { recipe_item_id: a.id } });
        expect(stored.map((row) => row.component_item_id)).toEqual([other.id]);
        expect(await prisma.productionRecipe.count({ where: { item_id: a.id } })).toBe(1);
    });

    test("an empty batch writes nothing", async () => {
        let calls = 0;

        await prisma.$transaction((tx) => replaceRecipes(countingTx(tx, () => { calls += 1; }), [], ACTOR));

        expect(calls).toBe(0);
    });
});

describe("findBatchRecipeLoop: N5, one loop check over every member of a write", () => {
    beforeEach(async () => {
        await cleanup();
    });

    afterAll(async () => {
        await cleanup();
    });

    test("refuses A→B and B→A that come in the same batch and names the chain", async () => {
        const a = await seedFg(`${PREFIX}A`);
        const b = await seedFg(`${PREFIX}B`);

        const chain = await prisma.$transaction((tx) =>
            findBatchRecipeLoop(tx, [{ itemId: a.id, items: [line(b.id)] }, { itemId: b.id, items: [line(a.id)] }]),
        );
        const error = await prisma.$transaction((tx) => recipeLoopError(tx, chain ?? []));

        expect(chain).toEqual([a.id, b.id, a.id]);
        expect(error).toMatchObject({ statusCode: 400, code: "RECIPE_LOOP", message: `Resep berputar: ${PREFIX}A → ${PREFIX}B → ${PREFIX}A` });
    });

    test("closes a loop through a stored recipe of a component outside the batch", async () => {
        const a = await seedFg(`${PREFIX}A`);
        const b = await seedFg(`${PREFIX}B`);
        const c = await seedFg(`${PREFIX}C`);
        await replaceInTx(c.id, [a.id]);

        const chain = await prisma.$transaction((tx) =>
            findBatchRecipeLoop(tx, [{ itemId: a.id, items: [line(b.id)] }, { itemId: b.id, items: [line(c.id)] }]),
        );

        expect(chain).toEqual([a.id, b.id, c.id, a.id]);
    });

    test("ignores the stored lines of a member that the batch replaces", async () => {
        const a = await seedFg(`${PREFIX}A`);
        const b = await seedFg(`${PREFIX}B`);
        await replaceInTx(b.id, [a.id]);

        const chain = await prisma.$transaction((tx) =>
            findBatchRecipeLoop(tx, [{ itemId: a.id, items: [line(b.id)] }, { itemId: b.id, items: [] }]),
        );

        expect(chain).toBeNull();
    });

    test("returns null for members that share a component", async () => {
        const a = await seedFg(`${PREFIX}A`);
        const b = await seedFg(`${PREFIX}B`);
        const rm = await seedFg(`${PREFIX}R1`);

        const chain = await prisma.$transaction((tx) =>
            findBatchRecipeLoop(tx, [{ itemId: a.id, items: [line(rm.id)] }, { itemId: b.id, items: [line(rm.id)] }]),
        );

        expect(chain).toBeNull();
    });
});

describe("recipeTargetRefusals: BR5 and the NEW_LAUNCHING option", () => {
    const fg = (overrides: Partial<LockedItem> & { id: string }) => locked({ type: "FG", ...overrides });

    test("refuses an unknown, RM, trashed, or NEW_LAUNCHING target and keeps the target id", () => {
        const map = new Map<string, LockedItem>([
            ["ok", fg({ id: "ok" })],
            ["disc", fg({ id: "disc", status: "DISCONTINUE" })],
            ["rm", locked({ id: "rm" })],
            ["trashed", fg({ id: "trashed", deleted_at: new Date() })],
            ["new", fg({ id: "new", status: "NEW_LAUNCHING" })],
        ]);

        expect(recipeTargetRefusals(["ok", "disc", "missing", "rm", "trashed", "new"], map)).toEqual(["missing", "rm", "trashed", "new"]);
    });

    test("accepts a NEW_LAUNCHING target when the caller allows it, and still refuses the rest", () => {
        const map = new Map<string, LockedItem>([
            ["new", fg({ id: "new", status: "NEW_LAUNCHING" })],
            ["trashed", fg({ id: "trashed", status: "NEW_LAUNCHING", deleted_at: new Date() })],
        ]);

        expect(recipeTargetRefusals(["new", "trashed"], map, { allowNewLaunching: true })).toEqual(["trashed"]);
    });
});

// Writes one recipe through the function under test, one line per component id.
const replaceInTx = (fgId: string, componentIds: string[]) =>
    prisma.$transaction((tx) => replaceRecipe(tx, fgId, { items: componentIds.map((id) => line(id)) }, ACTOR));
