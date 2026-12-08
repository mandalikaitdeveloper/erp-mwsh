import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { encryptAccess } from "../../../lib/paseto.js";
import { createItem } from "../../../modules/application/item/shared/item.shared.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { lineOf, saveBody, saveRecipe, seedRecipe, WRITE_PERMS, mint as mintRecipeToken } from "../../production/recipe/recipe.fixture.js";
import { TEST_STAFF_ID } from "../../setup.js";

// BR30: turning "Rencanakan Pembelian" off on a component of a live recipe is refused (docs/modules/production/recipe).
// Route level and held-lock races, real Postgres and Redis (T02, T07). The recipe and the item share one fixture set.

const PREFIX = "IRC-";
const UNIT = `${PREFIX}UNIT`;
const CATEGORY = `${PREFIX}Parfum`;
const SIZE = 9971;
const EDITOR = "item-irc-editor@test.local";
const SEED = "seed@test.local";
const URL = "/api/app/item";
const BLOCKED_CODE = "COMPONENT_USED_IN_RECIPE";

const FG_EDITOR = ["item:fg:read", "item:fg:write", "supplier:read"];
const tokens: { editor: string; recipe: string; restore: string } = { editor: "", recipe: "", restore: "" };

const mint = (perms: string[]) => encryptAccess({ sub: TEST_STAFF_ID, role: "staff", perms, is_system: false, email: EDITOR });
const json = (token: string) => ({ Authorization: `Bearer ${token}`, "Content-Type": "application/json" });

const seedFg = (sku: string, plan_purchase = true) =>
    createItem({
        type: "FG",
        data: { sku, name: `${sku} uji`, category: CATEGORY, unit: UNIT, size: SIZE, gender: "WOMEN", plan_purchase },
    }, SEED);

// The FG Builder and the item edit send the same body (BR33): every field except `sku`, plus `version`.
const editBody = (version: number, overrides: Record<string, unknown> = {}) => ({
    name: `${PREFIX}Uji`,
    category: CATEGORY,
    unit: UNIT,
    size: SIZE,
    gender: "WOMEN",
    version,
    ...overrides,
});

const edit = (token: string, id: string, body: unknown) =>
    app.request(`${URL}/fg/${id}`, { method: "PUT", headers: json(token), body: JSON.stringify(body) });
const bulk = (token: string, body: unknown) =>
    app.request(`${URL}/fg/plan-purchase`, { method: "PATCH", headers: json(token), body: JSON.stringify(body) });

const storedItem = (id: string) => prisma.item.findUniqueOrThrow({ where: { id } });
const lineCount = (recipeItemId: string) => prisma.productionRecipeLine.count({ where: { recipe_item_id: recipeItemId } });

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
    await prisma.loggingActivity.deleteMany({ where: { email: EDITOR } });
}

beforeAll(async () => {
    tokens.editor = await mint(FG_EDITOR);
    tokens.recipe = await mintRecipeToken(WRITE_PERMS);
    tokens.restore = await mint(["item:fg:read", "item:fg:delete"]);
});
beforeEach(cleanup);
afterAll(cleanup);

// The five gift sets that use the component `KEM-GIF` in their live recipes (AC56, AC58).
async function seedGiftSets(component: string, count: number): Promise<string[]> {
    const skus: string[] = [];
    for (let index = 1; index <= count; index += 1) {
        const sku = `${PREFIX}GS15-${index}`;
        const gift = await seedFg(sku);
        await seedRecipe(gift.id, [lineOf(component, 1)]);
        skus.push(sku);
    }
    return skus;
}

describe("AC56: the setting off on a component of live recipes answers 409 and names the gift sets", () => {
    test("AC56 answers 409 COMPONENT_USED_IN_RECIPE with the 5 gift sets, and KEM-GIF keeps the setting", async () => {
        const kem = await seedFg(`${PREFIX}KEM-GIF`);
        const gifts = await seedGiftSets(kem.id, 5);

        const response = await edit(tokens.editor, kem.id, editBody(kem.version, { plan_purchase: false }));

        expect(response.status).toBe(409);
        const body = (await response.json()) as { code: string; details: { used_in: Array<{ sku: string; recipes: string[]; recipes_total: number }> } };
        expect(body.code).toBe(BLOCKED_CODE);
        expect(body.details.used_in).toEqual([{ sku: `${PREFIX}KEM-GIF`, recipes: [...gifts].sort(), recipes_total: 5 }]);
        expect(await storedItem(kem.id)).toMatchObject({ plan_purchase: true, version: kem.version });
    });
});

describe("AC60: the edit succeeds after the component line goes from every recipe", () => {
    test("AC60 turns the setting off after the KEM-GIF line is removed from the 5 gift sets", async () => {
        const kem = await seedFg(`${PREFIX}KEM-GIF`);
        await seedGiftSets(kem.id, 5);
        await prisma.productionRecipeLine.deleteMany({ where: { component_item_id: kem.id } });

        const response = await edit(tokens.editor, kem.id, editBody(kem.version, { plan_purchase: false }));

        expect(response.status).toBe(200);
        expect(await storedItem(kem.id)).toMatchObject({ plan_purchase: false, version: kem.version + 1 });
    });
});

describe("AC61: a recipe of a trashed FG item does not block the setting off", () => {
    test("AC61 turns the setting off when the only recipe that uses the component is in Trash", async () => {
        const kem = await seedFg(`${PREFIX}KEM-GIF`);
        const gift = await seedFg(`${PREFIX}GS15-B`);
        await seedRecipe(gift.id, [lineOf(kem.id, 1)]);
        await prisma.item.update({ where: { id: gift.id }, data: { deleted_at: new Date() } });

        const response = await edit(tokens.editor, kem.id, editBody(kem.version, { plan_purchase: false }));

        expect(response.status).toBe(200);
        expect(await storedItem(kem.id)).toMatchObject({ plan_purchase: false });
        expect(await lineCount(gift.id)).toBe(1);
    });

    test("AC61 after the restore of GS15-B, the KEM-GIF line shows tidak valid (valid false, NOT_BOUGHT)", async () => {
        const kem = await seedFg(`${PREFIX}KEM-GIF`);
        const gift = await seedFg(`${PREFIX}GS15-B`);
        await seedRecipe(gift.id, [lineOf(kem.id, 1)]);
        await prisma.item.update({ where: { id: gift.id }, data: { deleted_at: new Date() } });
        const off = await edit(tokens.editor, kem.id, editBody(kem.version, { plan_purchase: false }));
        expect(off.status).toBe(200);

        const restored = await app.request(`${URL}/fg/${gift.id}/restore`, { method: "PATCH", headers: json(tokens.restore) });
        const read = await app.request(`/api/app/production/recipe/${gift.id}`, { headers: { Authorization: `Bearer ${tokens.recipe}` } });

        expect(restored.status).toBe(200);
        expect(read.status).toBe(200);
        const body = (await read.json()) as { data: { lines: Array<{ component_item_id: string; valid: boolean; invalid_reason: string | null }> } };
        expect(body.data.lines).toEqual([expect.objectContaining({ component_item_id: kem.id, valid: false, invalid_reason: "NOT_BOUGHT" })]);
    });
});

describe("AC74: a Builder save keeps the recipe and bumps the version", () => {
    test("AC74 saves a new name with the current version, keeps the lines, and sets the next version", async () => {
        const gor = await seedFg(`${PREFIX}GOR-30`);
        const kem = await seedFg(`${PREFIX}KEM-GIF`);
        await seedRecipe(gor.id, [lineOf(kem.id, 2), lineOf(kem.id, 3, true)]);
        const linesBefore = await prisma.productionRecipeLine.findMany({ where: { recipe_item_id: gor.id }, orderBy: { id: "asc" } });

        const response = await edit(tokens.editor, gor.id, editBody(gor.version, { name: `${PREFIX}Baru` }));

        expect(response.status).toBe(200);
        expect(await storedItem(gor.id)).toMatchObject({ name: `${PREFIX}Baru`, version: gor.version + 1 });
        const linesAfter = await prisma.productionRecipeLine.findMany({ where: { recipe_item_id: gor.id }, orderBy: { id: "asc" } });
        expect(linesAfter).toEqual(linesBefore);
    });
});

describe("AB15: a bulk off and a recipe save of the same component wait for each other", () => {
    test("AB15 the bulk off that waits for a recipe save that holds the component answers 409", async () => {
        const kem = await seedFg(`${PREFIX}KEM-GIF`);
        const gift = await seedFg(`${PREFIX}GS15-A`);
        await seedRecipe(gift.id, []);
        // The recipe save: it holds the component row and adds the line before it commits.
        const save = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${kem.id} FOR UPDATE`;
            await tx.productionRecipeLine.create({ data: { recipe_item_id: gift.id, component_item_id: kem.id, quantity: 1 } });
        });
        try {
            const bulkCall = bulk(tokens.editor, { ids: [kem.id], plan_purchase: false });
            await waitForLockWaiters(1);
            await save.release();
            const response = await bulkCall;

            expect(response.status).toBe(409);
            expect(await response.json()).toMatchObject({ code: BLOCKED_CODE });
        } finally {
            await save.release();
        }
        expect(await storedItem(kem.id)).toMatchObject({ plan_purchase: true });
    });

    test("AB15 the recipe save that waits for a bulk off answers 400 NOT_BOUGHT and stores no line", async () => {
        const kem = await seedFg(`${PREFIX}KEM-GIF`);
        const gift = await seedFg(`${PREFIX}GS15-A`);
        await seedRecipe(gift.id, []);
        // The bulk off: it holds the component row, turns the setting off, and commits after the save waits.
        const off = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${kem.id} FOR UPDATE`;
            await tx.item.update({ where: { id: kem.id }, data: { plan_purchase: false } });
        });
        try {
            const saveCall = saveRecipe(tokens.recipe, gift.id, saveBody(gift.version, [lineOf(kem.id, 1)]));
            await waitForLockWaiters(1);
            await off.release();
            const response = await saveCall;

            expect(response.status).toBe(400);
            expect(await response.json()).toMatchObject({ code: "INVALID_RECIPE_COMPONENT" });
        } finally {
            await off.release();
        }
        expect(await lineCount(gift.id)).toBe(0);
    });
});
