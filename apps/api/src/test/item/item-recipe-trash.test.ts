import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { createItem } from "../../modules/application/item/shared/item.shared.js";
import { holdLock, waitForLockWaiters } from "../fixtures/race.js";
import { lineOf, saveBody, saveRecipe, seedRecipe, storedLines } from "../production/recipe/recipe.fixture.js";
import { TEST_STAFF_ID } from "../setup.js";

// BR36, BR26, AB19 (docs/modules/production/recipe): the Trash of an FG item with the choice "Hapus juga
// Resep (BOM)". Real Postgres and real routes (T02, T07). The RM Trash does not change (AC85).

const PREFIX = "IRT-";
const FG_URL = "/api/app/item/fg";
const RM_URL = "/api/app/item/rm";
const UNIT = `${PREFIX}UNIT`;
const CATEGORY = `${PREFIX}Parfum`;
const SIZE = 9974;
const ACTOR = "item-recipe-trash@test.local";
const WRITER = "item-recipe-trash-writer@test.local";
const SEED = "seed@test.local";

const tokens: { both: string; writer: string } = { both: "", writer: "" };

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
const trashFg = (id: string, query: string) =>
    app.request(`${FG_URL}/${id}${query}`, { method: "DELETE", headers: auth(tokens.both) });
const permanentFg = (id: string) =>
    app.request(`${FG_URL}/${id}/permanent`, { method: "DELETE", headers: auth(tokens.both) });

const seedFg = (sku: string) =>
    createItem({
        type: "FG",
        data: { sku, name: `${sku} uji`, category: CATEGORY, unit: UNIT, size: SIZE, gender: "WOMEN" },
    }, SEED);

const seedRm = (sku: string) =>
    createItem({ type: "RM", data: { sku, name: `${sku} uji`, category: `${PREFIX}Botol`, unit: UNIT } }, SEED);

// The version the screen loaded: the fixture sets it, so the stale and the match cases are explicit.
const setVersion = (id: string, version: number) =>
    prisma.item.update({ where: { id }, data: { version } });

const stored = (id: string) => prisma.item.findUniqueOrThrow({ where: { id } });
const recipeLines = (id: string) => prisma.productionRecipeLine.count({ where: { recipe_item_id: id } });
const recipeHeaders = (id: string) => prisma.productionRecipe.count({ where: { item_id: id } });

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
    await prisma.loggingActivity.deleteMany({ where: { email: { in: [ACTOR, WRITER] } } });
}

beforeAll(async () => {
    tokens.both = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        perms: ["item:fg:read", "item:fg:delete", "item:rm:read", "item:rm:delete", "production:recipe:read", "production:recipe:write"],
        is_system: false,
        email: ACTOR,
    });
    tokens.writer = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        perms: ["production:recipe:read", "production:recipe:write"],
        is_system: false,
        email: WRITER,
    });
});
beforeEach(cleanup);
afterAll(cleanup);

describe("AC76: the Trash with the recipe delete (BR36)", () => {
    test("AC76 moves GOR-30 to Trash, deletes its recipe and both lines, bumps the version once, and logs one row that names both", async () => {
        const gift = await seedFg(`${PREFIX}GOR-30`);
        const first = await seedRm(`${PREFIX}FO-AAA`);
        const second = await seedRm(`${PREFIX}FO-BBB`);
        await seedRecipe(gift.id, [lineOf(first.id, 2), lineOf(second.id, 1)]);
        await setVersion(gift.id, 3);

        const response = await trashFg(gift.id, "?delete_recipe=true&version=3");

        expect(response.status).toBe(200);
        const body = (await response.json()) as { data: { version: number; recipe_line_count: number; deleted_at: string | null } };
        expect(body.data.version).toBe(4);
        expect(body.data.recipe_line_count).toBe(0);
        expect(body.data.deleted_at).not.toBeNull();
        expect((await stored(gift.id)).version).toBe(4);
        expect(await recipeHeaders(gift.id)).toBe(0);
        expect(await recipeLines(gift.id)).toBe(0);
        const logs = await prisma.loggingActivity.findMany({ where: { email: ACTOR } });
        expect(logs).toHaveLength(1);
        expect(logs[0]!.description).toContain(`${PREFIX}GOR-30`);
        expect(logs[0]!.description).toContain("recipe");
        expect(logs[0]!.description).toContain("2 lines");
    });
});

describe("AC77: the answer no keeps the recipe (BR36, BR26)", () => {
    test("AC77 moves GOR-30 to Trash without the recipe delete, keeps its 2 lines, and then the permanent delete answers 409 ITEM_HAS_RECIPE", async () => {
        const gift = await seedFg(`${PREFIX}GOR-30`);
        const first = await seedRm(`${PREFIX}FO-AAA`);
        const second = await seedRm(`${PREFIX}FO-BBB`);
        await seedRecipe(gift.id, [lineOf(first.id, 2), lineOf(second.id, 1)]);
        await setVersion(gift.id, 3);

        const trashed = await trashFg(gift.id, "");

        expect(trashed.status).toBe(200);
        expect((await stored(gift.id)).deleted_at).not.toBeNull();
        expect((await stored(gift.id)).version).toBe(4);
        expect(await recipeLines(gift.id)).toBe(2);

        const permanent = await permanentFg(gift.id);

        expect(permanent.status).toBe(409);
        expect(await permanent.json()).toMatchObject({ code: "ITEM_HAS_RECIPE" });
        expect(await recipeLines(gift.id)).toBe(2);
    });
});

describe("AC78: an FG item without a recipe (BR36)", () => {
    test("AC78 moves FG-X to Trash with the recipe delete, deletes nothing, and the log does not mention a recipe", async () => {
        const bare = await seedFg(`${PREFIX}FG-X`);
        const other = await seedFg(`${PREFIX}FG-Y`);
        const component = await seedRm(`${PREFIX}FO-CCC`);
        await seedRecipe(other.id, [lineOf(component.id, 1)]);

        const response = await trashFg(bare.id, `?delete_recipe=true&version=${bare.version}`);

        expect(response.status).toBe(200);
        expect((await stored(bare.id)).deleted_at).not.toBeNull();
        expect((await stored(bare.id)).version).toBe(bare.version + 1);
        expect(await recipeLines(other.id)).toBe(1);
        const logs = await prisma.loggingActivity.findMany({ where: { email: ACTOR } });
        expect(logs).toHaveLength(1);
        expect(logs[0]!.description).not.toMatch(/recipe/i);
    });
});

describe("AC81: a stale version answers STALE_VERSION (BR36, BR33)", () => {
    test("AC81 answers 409 STALE_VERSION when another user saved the recipe first, keeps GOR-30 live, and keeps the saved recipe", async () => {
        const gift = await seedFg(`${PREFIX}GOR-30`);
        const component = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(gift.id, [lineOf(component.id, 1)]);
        await setVersion(gift.id, 3);
        const saved = await saveRecipe(tokens.writer, gift.id, saveBody(3, [lineOf(component.id, 2)]));
        expect(saved.status).toBe(200);
        expect((await stored(gift.id)).version).toBe(4);

        const response = await trashFg(gift.id, "?delete_recipe=true&version=3");

        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject({ code: "STALE_VERSION" });
        expect((await stored(gift.id)).deleted_at).toBeNull();
        const lines = await storedLines(gift.id);
        expect(lines).toHaveLength(1);
        expect(Number(lines[0]!.quantity)).toBe(2);
    });
});

describe("AC82: the recipe delete needs a version (BR36)", () => {
    test("AC82 answers 422 VALIDATION_ERROR for the recipe delete without a version, and changes nothing", async () => {
        const gift = await seedFg(`${PREFIX}GOR-30`);
        const component = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(gift.id, [lineOf(component.id, 2)]);
        await setVersion(gift.id, 3);

        const response = await trashFg(gift.id, "?delete_recipe=true");

        expect(response.status).toBe(422);
        expect(await response.json()).toMatchObject({ code: "VALIDATION_ERROR" });
        expect((await stored(gift.id)).deleted_at).toBeNull();
        expect((await stored(gift.id)).version).toBe(3);
        expect(await recipeLines(gift.id)).toBe(1);
    });
});

describe("AC83: an item already in Trash (BR36)", () => {
    test("AC83 answers 409 for the Trash with the recipe delete and keeps its recipe unchanged", async () => {
        const gift = await seedFg(`${PREFIX}GOR-30`);
        const component = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(gift.id, [lineOf(component.id, 2)]);
        await setVersion(gift.id, 3);
        await prisma.item.update({ where: { id: gift.id }, data: { deleted_at: new Date() } });

        const response = await trashFg(gift.id, "?delete_recipe=true&version=3");

        expect(response.status).toBe(409);
        expect(await response.json()).toMatchObject({ code: "CONFLICT" });
        expect((await stored(gift.id)).version).toBe(3);
        expect(await recipeLines(gift.id)).toBe(1);
    });
});

describe("AC85: the RM Trash does not change (BR36)", () => {
    test("AC85 moves an RM component to Trash without a recipe question and its line stays", async () => {
        const gift = await seedFg(`${PREFIX}GOR-30`);
        const component = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(gift.id, [lineOf(component.id, 2)]);

        const response = await app.request(`${RM_URL}/${component.id}`, { method: "DELETE", headers: auth(tokens.both) });

        expect(response.status).toBe(200);
        expect((await stored(component.id)).deleted_at).not.toBeNull();
        expect(await recipeLines(gift.id)).toBe(1);
        expect(await recipeHeaders(gift.id)).toBe(1);
    });
});

describe("AB19: the Trash with the recipe delete against a recipe save (BR36, BR33, D14)", () => {
    test("AB19 a Trash that waits for a save of the same item answers 409 STALE_VERSION and keeps the saved line", async () => {
        const gift = await seedFg(`${PREFIX}GOR-30`);
        const component = await seedRm(`${PREFIX}FO-AAA`);
        const added = await seedRm(`${PREFIX}FO-BBB`);
        await seedRecipe(gift.id, [lineOf(component.id, 2)]);
        await setVersion(gift.id, 3);
        // The save: it locks the FG item row, bumps the version, adds a line, and commits after the Trash waits.
        const save = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${gift.id} FOR UPDATE`;
            await tx.item.update({ where: { id: gift.id }, data: { version: { increment: 1 } } });
            await tx.productionRecipeLine.create({ data: { recipe_item_id: gift.id, component_item_id: added.id, quantity: 3 } });
        });
        try {
            const trashCall = trashFg(gift.id, "?delete_recipe=true&version=3");
            await waitForLockWaiters(1);
            await save.release();
            const response = await trashCall;

            expect(response.status).toBe(409);
            expect(await response.json()).toMatchObject({ code: "STALE_VERSION" });
            expect((await stored(gift.id)).deleted_at).toBeNull();
            expect(await recipeLines(gift.id)).toBe(2);
        } finally {
            await save.release();
        }
    });

    test("AB19 a save that comes after a committed Trash with the recipe delete answers 404 and writes no line", async () => {
        const gift = await seedFg(`${PREFIX}GOR-30`);
        const component = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(gift.id, [lineOf(component.id, 2)]);
        await setVersion(gift.id, 3);
        const trashed = await trashFg(gift.id, "?delete_recipe=true&version=3");
        expect(trashed.status).toBe(200);

        const saved = await saveRecipe(tokens.writer, gift.id, saveBody(4, [lineOf(component.id, 1)]));

        expect(saved.status).toBe(404);
        expect(await recipeLines(gift.id)).toBe(0);
    });
});
