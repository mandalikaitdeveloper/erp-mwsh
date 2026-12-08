import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { createItem } from "../../modules/application/item/shared/item.shared.js";
import { holdLock, waitForLockWaiters } from "../fixtures/race.js";
import { lineOf, seedRecipe } from "../production/recipe/recipe.fixture.js";
import { TEST_STAFF_ID } from "../setup.js";

// BR26, AC41, AB10 (docs/modules/production/recipe): permanent delete refuses an FG item that has a
// recipe, and an item that is a component of a recipe. The lines stay. Real Postgres and routes (T02, T07).

const PREFIX = "IRD-";
const UNIT = `${PREFIX}UNIT`;
const CATEGORY = `${PREFIX}Parfum`;
const SIZE = 9972;
const ACTOR = "item-recipe-delete@test.local";
const SEED = "seed@test.local";

const tokens: { delete: string } = { delete: "" };

const permanent = (type: "fg" | "rm", id: string) =>
    app.request(`/api/app/item/${type}/${id}/permanent`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${tokens.delete}` },
    });

const seedFg = (sku: string) =>
    createItem({
        type: "FG",
        data: { sku, name: `${sku} uji`, category: CATEGORY, unit: UNIT, size: SIZE, gender: "WOMEN" },
    }, SEED);

const seedRm = (sku: string) =>
    createItem({ type: "RM", data: { sku, name: `${sku} uji`, category: `${PREFIX}Botol`, unit: UNIT } }, SEED);

const trash = (id: string) => prisma.item.update({ where: { id }, data: { deleted_at: new Date() } });
const stored = (id: string) => prisma.item.findUniqueOrThrow({ where: { id } });

async function cleanup(): Promise<void> {
    // Lines go before the recipes and the recipes before the items (Restrict FKs, L144).
    await prisma.productionRecipeLine.deleteMany({
        where: { OR: [{ recipe: { item: { sku: { startsWith: PREFIX } } } }, { component: { sku: { startsWith: PREFIX } } }] },
    });
    await prisma.productionRecipe.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    // S8 BR6: the forecast parameter row of an FG item holds a Restrict key, so it goes before its item.
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: UNIT } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
    await prisma.loggingActivity.deleteMany({ where: { email: ACTOR } });
}

beforeAll(async () => {
    tokens.delete = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        perms: ["item:fg:read", "item:fg:delete", "item:rm:read", "item:rm:delete"],
        is_system: false,
        email: ACTOR,
    });
});
beforeEach(cleanup);
afterAll(cleanup);

describe("AC41: permanent delete of an FG item that has a recipe (BR26)", () => {
    test("AC41 answers 409 ITEM_HAS_RECIPE, keeps the item in Trash with its recipe, and writes no log row", async () => {
        const gift = await seedFg(`${PREFIX}GOR-30`);
        const component = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(gift.id, [lineOf(component.id, 2)]);
        await trash(gift.id);

        const response = await permanent("fg", gift.id);

        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject({ code: "ITEM_HAS_RECIPE" });
        expect((await stored(gift.id)).deleted_at).not.toBeNull();
        expect(await prisma.productionRecipe.count({ where: { item_id: gift.id } })).toBe(1);
        expect(await prisma.productionRecipeLine.count({ where: { recipe_item_id: gift.id } })).toBe(1);
        expect(await prisma.loggingActivity.count({ where: { email: ACTOR } })).toBe(0);
    });
});

describe("AB10: permanent delete of an item that is a component (BR26)", () => {
    test("AB10 answers 409 ITEM_IN_RECIPE with the recipes that use the component, and keeps every line", async () => {
        const component = await seedRm(`${PREFIX}KEM-GIF`);
        for (const sku of [`${PREFIX}GS15-1`, `${PREFIX}GS15-2`]) {
            const gift = await seedFg(sku);
            await seedRecipe(gift.id, [lineOf(component.id, 1)]);
        }
        await trash(component.id);

        const response = await permanent("rm", component.id);

        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject({
            code: "ITEM_IN_RECIPE",
            details: { recipes: [`${PREFIX}GS15-1`, `${PREFIX}GS15-2`], recipes_total: 2 },
        });
        expect((await stored(component.id)).deleted_at).not.toBeNull();
        expect(await prisma.productionRecipeLine.count({ where: { component_item_id: component.id } })).toBe(2);
    });

    test("AB10 a recipe of an FG item in Trash still blocks the permanent delete of its component", async () => {
        const component = await seedRm(`${PREFIX}KEM-OLD`);
        const gift = await seedFg(`${PREFIX}GS15-T`);
        await seedRecipe(gift.id, [lineOf(component.id, 1)]);
        await trash(gift.id);
        await trash(component.id);

        const response = await permanent("rm", component.id);

        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject({
            code: "ITEM_IN_RECIPE",
            details: { recipes: [`${PREFIX}GS15-T`], recipes_total: 1 },
        });
        expect(await prisma.productionRecipeLine.count({ where: { component_item_id: component.id } })).toBe(1);
    });

    test("AB10 a line that a recipe save adds before its commit is seen under the row lock: 409 ITEM_IN_RECIPE", async () => {
        const component = await seedRm(`${PREFIX}KEM-RACE`);
        const gift = await seedFg(`${PREFIX}GS15-R`);
        await seedRecipe(gift.id, []);
        await trash(component.id);
        // The recipe save: it holds the component row, adds the line, and commits after the delete waits.
        const save = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${component.id} FOR UPDATE`;
            await tx.productionRecipeLine.create({ data: { recipe_item_id: gift.id, component_item_id: component.id, quantity: 1 } });
        });
        try {
            const deleteCall = permanent("rm", component.id);
            await waitForLockWaiters(1);
            await save.release();
            const response = await deleteCall;

            expect(response.status).toBe(409);
            expect(await response.json()).toMatchObject({ code: "ITEM_IN_RECIPE" });
        } finally {
            await save.release();
        }
        expect((await stored(component.id)).deleted_at).not.toBeNull();
        expect(await prisma.productionRecipeLine.count({ where: { component_item_id: component.id } })).toBe(1);
    });
});
