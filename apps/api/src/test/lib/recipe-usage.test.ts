import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../config/prisma.js";
import { countRecipeLines, deleteRecipeOfItem, findRecipeUsage } from "../../lib/recipe-usage.js";
import { createItem } from "../../modules/application/item/shared/item.shared.js";
import { resetDatabase } from "../setup.js";

// T7: the recipe usage helpers of src/lib/recipe-usage.ts (N6). They serve BR26 (usage of a
// component), BR30 (live recipes that use a component), and BR36 (the recipe delete of a Trash).

const PREFIX = "RU-";
const UNIT = `${PREFIX}UNIT`;
const SIZE = 9944;
const ACTOR = "recipe-usage@test.local";

const pad = (index: number) => String(index).padStart(2, "0");

const seedFg = (sku: string) =>
    createItem(
        { type: "FG", data: { sku, name: `${PREFIX}Parfum`, category: `${PREFIX}Parfum`, unit: UNIT, size: SIZE, gender: "WOMEN" } },
        ACTOR,
    );
const seedRm = (sku: string) =>
    createItem({ type: "RM", data: { sku, name: `${PREFIX}Botol`, category: `${PREFIX}Botol`, unit: UNIT } }, ACTOR);

// One recipe with one line per component id, in the order given (a repeat is a second line, BR35).
async function saveRecipe(fgId: string, componentIds: string[]): Promise<void> {
    await prisma.productionRecipe.create({
        data: {
            item_id: fgId,
            item_type: "FG",
            created_by: ACTOR,
            lines: { create: componentIds.map((component_item_id) => ({ component_item_id, quantity: 1 })) },
        },
    });
}

async function trash(itemId: string): Promise<void> {
    await prisma.item.update({ where: { id: itemId }, data: { deleted_at: new Date() } });
}

// Wraps the real client and counts the raw queries that reach it. The helper runs against the database.
function countedRawQueries() {
    let count = 0;
    const db = {
        $queryRaw: ((strings: TemplateStringsArray, ...values: unknown[]) => {
            count += 1;
            return prisma.$queryRaw(strings, ...values);
        }) as typeof prisma.$queryRaw,
    };
    return { db, queries: () => count };
}

async function cleanup(): Promise<void> {
    await prisma.productionRecipeLine.deleteMany({ where: { recipe: { item: { sku: { startsWith: PREFIX } } } } });
    await prisma.productionRecipe.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: UNIT } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
}

beforeEach(cleanup);
afterAll(cleanup);

describe("findRecipeUsage (BR26, BR30)", () => {
    test("names at most 20 recipes of a component in SKU order and counts the rest", async () => {
        const component = await seedRm(`${PREFIX}RM01`);
        for (let index = 0; index < 25; index += 1) {
            const fg = await seedFg(`${PREFIX}FG${pad(index)}`);
            await saveRecipe(fg.id, [component.id]);
        }

        const usage = await findRecipeUsage(prisma, [component.id], { liveRecipesOnly: true });

        expect(usage).toHaveLength(1);
        expect(usage[0]?.recipes).toEqual(Array.from({ length: 20 }, (_, index) => `${PREFIX}FG${pad(index)}`));
        expect(usage[0]?.recipes_total).toBe(25);
    });

    test("skips a recipe of a trashed FG item when liveRecipesOnly is set", async () => {
        const component = await seedRm(`${PREFIX}RM02`);
        const live = await seedFg(`${PREFIX}FG-LIVE`);
        const gone = await seedFg(`${PREFIX}FG-GONE`);
        await saveRecipe(live.id, [component.id]);
        await saveRecipe(gone.id, [component.id]);
        await trash(gone.id);

        const liveOnly = await findRecipeUsage(prisma, [component.id], { liveRecipesOnly: true });
        const everything = await findRecipeUsage(prisma, [component.id], { liveRecipesOnly: false });

        expect(liveOnly[0]).toMatchObject({ recipes: [`${PREFIX}FG-LIVE`], recipes_total: 1 });
        expect(everything[0]).toMatchObject({
            recipes: [`${PREFIX}FG-GONE`, `${PREFIX}FG-LIVE`],
            recipes_total: 2,
        });
    });

    test("counts a recipe once when it repeats the component (BR35)", async () => {
        const component = await seedRm(`${PREFIX}RM03`);
        const fg = await seedFg(`${PREFIX}FG-REPEAT`);
        await saveRecipe(fg.id, [component.id, component.id]);

        const usage = await findRecipeUsage(prisma, [component.id], { liveRecipesOnly: true });

        expect(usage[0]).toMatchObject({ recipes: [`${PREFIX}FG-REPEAT`], recipes_total: 1 });
    });

    test("returns no entry for a component without a recipe, and no query for no ids", async () => {
        const unused = await seedRm(`${PREFIX}RM04`);
        const counted = countedRawQueries();

        expect(await findRecipeUsage(counted.db, [], { liveRecipesOnly: true })).toEqual([]);
        expect(counted.queries()).toBe(0);
        expect(await findRecipeUsage(counted.db, [unused.id], { liveRecipesOnly: true })).toEqual([]);
    });
});

describe("countRecipeLines (BR36, D09)", () => {
    test("returns the line count of every id with one grouped query", async () => {
        const component = await seedRm(`${PREFIX}RM05`);
        const withTwo = await seedFg(`${PREFIX}FG-TWO`);
        const withThree = await seedFg(`${PREFIX}FG-THREE`);
        const without = await seedFg(`${PREFIX}FG-NONE`);
        await saveRecipe(withTwo.id, [component.id, component.id]);
        await saveRecipe(withThree.id, [component.id, component.id, component.id]);
        const counted = countedRawQueries();

        const counts = await countRecipeLines(counted.db, [withTwo.id, withThree.id, without.id]);

        expect(counts.get(withTwo.id)).toBe(2);
        expect(counts.get(withThree.id)).toBe(3);
        expect(counts.get(without.id)).toBe(0);
        expect(counted.queries()).toBe(1);
    });
});

describe("deleteRecipeOfItem (BR36)", () => {
    test("removes the header and its lines, keeps the other recipes, and returns the line count", async () => {
        const component = await seedRm(`${PREFIX}RM06`);
        const target = await seedFg(`${PREFIX}FG-DROP`);
        const keep = await seedFg(`${PREFIX}FG-KEEP`);
        await saveRecipe(target.id, [component.id, component.id]);
        await saveRecipe(keep.id, [component.id]);

        const removed = await prisma.$transaction((tx) => deleteRecipeOfItem(tx, target.id));

        expect(removed).toBe(2);
        expect(await prisma.productionRecipe.count({ where: { item_id: target.id } })).toBe(0);
        expect(await prisma.productionRecipeLine.count({ where: { recipe_item_id: target.id } })).toBe(0);
        expect(await prisma.productionRecipeLine.count({ where: { recipe_item_id: keep.id } })).toBe(1);
        expect(await prisma.item.count({ where: { id: component.id } })).toBe(1);
    });

    test("returns 0 and changes nothing when the item has no recipe", async () => {
        const fg = await seedFg(`${PREFIX}FG-EMPTY`);

        const removed = await prisma.$transaction((tx) => deleteRecipeOfItem(tx, fg.id));

        expect(removed).toBe(0);
        expect(await prisma.item.count({ where: { id: fg.id } })).toBe(1);
    });
});

describe("test database reset (N8, L144)", () => {
    test("resetDatabase removes recipe lines and recipes before the items they restrict", async () => {
        const component = await seedRm(`${PREFIX}RM07`);
        const fg = await seedFg(`${PREFIX}FG-RESET`);
        await saveRecipe(fg.id, [component.id]);

        await resetDatabase();

        expect(await prisma.productionRecipeLine.count()).toBe(0);
        expect(await prisma.productionRecipe.count()).toBe(0);
        expect(await prisma.item.count({ where: { sku: { startsWith: PREFIX } } })).toBe(0);
    });
});
