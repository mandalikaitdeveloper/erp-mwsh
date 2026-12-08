import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import { PRODUCTION_RECIPE_GRAPH, takeDomainLock } from "../../../lib/locks.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import {
    bearer,
    cleanup as recipeFixtureCleanup,
    ITEM_UNIT_NAME,
    lineOf,
    mint,
    PREFIX,
    saveBody,
    saveRecipe,
    seedFg,
    seedRm,
    setItem,
    storedLines,
    WRITE_PERMS,
} from "../../production/recipe/recipe.fixture.js";

// Held-lock races of the Builder save with a recipe (F2: AB26, AB27; flow.md → F2 delta → Lock order; D13, D14, L381).
// A holder transaction takes the lock that the real writer takes. The racing routes start, then wait on it (waitForLockWaiters).
// Each pair has one case per write order where the order is fixed by the held lock.

const URL = "/api/app/item/fg";
const BUILDER_EMAIL = "prd-builder-race@test.local";
const SIZE = 9961;
const FULL_PERMS = ["item:fg:read", "item:fg:write", "item:rm:read", "item:rm:write", "production:recipe:read", "production:recipe:write"];

let builder = "";
let sheet = "";

beforeAll(async () => {
    builder = await mint(FULL_PERMS, BUILDER_EMAIL);
    sheet = await mint(WRITE_PERMS);
});

// S8 BR6: the forecast parameter row of an FG item holds a Restrict key. The recipe fixture cleanup (outside this folder)
// deletes the items, so the rows go first.
const cleanup = async (): Promise<void> => {
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await recipeFixtureCleanup();
};

beforeEach(cleanup);
afterAll(cleanup);

const jsonHeaders = (token: string) => ({ ...bearer(token), "Content-Type": "application/json" });
const post = async (body: unknown) => app.request(URL, { method: "POST", headers: jsonHeaders(builder), body: JSON.stringify(body) });
const put = async (id: string, body: unknown) => app.request(`${URL}/${id}`, { method: "PUT", headers: jsonHeaders(builder), body: JSON.stringify(body) });

const createBody = (sku: string, items: unknown[]) => ({
    sku,
    name: `${sku} baru`,
    category: `${PREFIX}Parfum`,
    unit: ITEM_UNIT_NAME,
    size: SIZE,
    gender: "WOMEN",
    recipe: { items },
});
const updateBody = (version: number, items?: unknown[]) => ({
    name: `${PREFIX}NAMA BARU`,
    category: `${PREFIX}Parfum`,
    unit: ITEM_UNIT_NAME,
    size: SIZE,
    gender: "WOMEN",
    version,
    ...(items ? { recipe: { items } } : {}),
});
const newLine = (sku: string, name: string) => ({
    new_item: { sku, name, category: `${PREFIX}Botol`, unit: `${PREFIX}PCS` },
    quantity: 1,
});

type ErrorBody = { code: string; details?: unknown };

describe("lock order (flow.md → F2 delta → Lock order)", () => {
    test("the graph lock comes before the item row lock: a Builder edit that waits on the graph lock holds no row of the FG item", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        const held = await holdLock((tx) => takeDomainLock(tx, PRODUCTION_RECIPE_GRAPH));

        const pending = put(fg.id, updateBody(fg.version, [lineOf(fo.id, 1)]));
        await waitForLockWaiters(1);
        // NOWAIT fails with a lock error when the waiting save already holds the row lock.
        const probe = await prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${fg.id} FOR UPDATE NOWAIT`;
            return "row is free";
        });
        await held.release();
        const response = await pending;

        expect(probe).toBe("row is free");
        expect(response.status).toBe(200);
    });

    test("an edit without `recipe` takes no graph lock: it saves while another writer holds the graph lock", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const held = await holdLock((tx) => takeDomainLock(tx, PRODUCTION_RECIPE_GRAPH));
        try {
            const outcome = await Promise.race([
                put(fg.id, updateBody(fg.version)).then((response) => response.status),
                Bun.sleep(3000).then(() => "waiting for the graph lock"),
            ]);

            expect(outcome).toBe(200);
        } finally {
            await held.release();
        }
    });
});

describe("AB26: two Builder saves create the same new RM SKU", () => {
    test("AB26: a held uncommitted insert of the SKU BTL-NEW; the save waits on the unique key, then answers 409 SKU_TAKEN at its line and saves nothing", async () => {
        const seed = await seedRm(`${PREFIX}SEED`);
        const seedRow = await prisma.item.findUniqueOrThrow({ where: { id: seed.id } });
        const held = await holdLock(async (tx) => {
            await tx.item.create({
                data: { sku: `${PREFIX}BTL-NEW`, type: "RM", name: "BOTOL TAHAN", category_id: seedRow.category_id, unit_id: seedRow.unit_id },
            });
        });

        const pending = post(createBody(`${PREFIX}NEW-FG-1`, [newLine(`${PREFIX}BTL-NEW`, "BOTOL BARU")]));
        await waitForLockWaiters(1);
        await held.release();
        const response = await pending;

        expect(response.status).toBe(409);
        const body = (await response.json()) as ErrorBody;
        expect(body.code).toBe("SKU_TAKEN");
        expect(body.details).toEqual([{ code: "custom", path: ["recipe", "items", 0, "new_item", "sku"], message: "SKU sudah dipakai item lain" }]);
        expect(await prisma.item.count({ where: { sku: `${PREFIX}NEW-FG-1` } })).toBe(0);
        expect((await prisma.item.findUniqueOrThrow({ where: { sku: `${PREFIX}BTL-NEW` } })).name).toBe("BOTOL TAHAN");
        expect(await prisma.productionRecipe.count({ where: { item: { sku: `${PREFIX}NEW-FG-1` } } })).toBe(0);
    });

    test("AB26: two creates with the new SKU BTL-NEW run at once; one saves, the other answers 409 SKU_TAKEN and saves nothing", async () => {
        const held = await holdLock((tx) => takeDomainLock(tx, PRODUCTION_RECIPE_GRAPH));

        const first = post(createBody(`${PREFIX}NEW-FG-1`, [newLine(`${PREFIX}BTL-NEW`, "BOTOL A")]));
        await waitForLockWaiters(1);
        const second = post(createBody(`${PREFIX}NEW-FG-2`, [newLine(`${PREFIX}BTL-NEW`, "BOTOL B")]));
        await waitForLockWaiters(2);
        await held.release();

        const responses = [await first, await second];
        expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
        const loser = (await responses.find((response) => response.status === 409)?.json()) as ErrorBody;
        expect(loser.code).toBe("SKU_TAKEN");
        expect(loser.details).toMatchObject([{ path: ["recipe", "items", 0, "new_item", "sku"] }]);
        // Only the winner wrote: one FG item, one new RM item, one recipe with one line.
        expect(await prisma.item.count({ where: { sku: { in: [`${PREFIX}NEW-FG-1`, `${PREFIX}NEW-FG-2`] } } })).toBe(1);
        expect(await prisma.item.count({ where: { sku: `${PREFIX}BTL-NEW` } })).toBe(1);
        expect(await prisma.productionRecipe.count({ where: { item: { sku: { startsWith: `${PREFIX}NEW-FG-` } } } })).toBe(1);
        expect(await prisma.productionRecipeLine.count({ where: { recipe: { item: { sku: { startsWith: `${PREFIX}NEW-FG-` } } } } })).toBe(1);
    });
});

describe("AB27: a Builder edit and a recipe sheet save of the same recipe with the same version", () => {
    test("AB27: the Builder holds the row first; the sheet then answers 409 STALE_VERSION and the recipe holds the Builder lines", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        const btl = await seedRm(`${PREFIX}BTL-100`);
        const held = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${fg.id} FOR UPDATE`;
        });

        const builderSave = put(fg.id, updateBody(fg.version, [lineOf(fo.id, 1)]));
        await waitForLockWaiters(1);
        const sheetSave = saveRecipe(sheet, fg.id, saveBody(fg.version, [lineOf(btl.id, 2)]));
        await waitForLockWaiters(2);
        await held.release();

        const [builderResponse, sheetResponse] = [await builderSave, await sheetSave];
        expect(builderResponse.status).toBe(200);
        expect(sheetResponse.status).toBe(409);
        expect(((await sheetResponse.json()) as ErrorBody).code).toBe("STALE_VERSION");
        expect((await storedLines(fg.id)).map((line) => line.component_item_id)).toEqual([fo.id]);
        expect(await prisma.item.findUniqueOrThrow({ where: { id: fg.id } })).toMatchObject({ version: fg.version + 1, name: `${PREFIX}NAMA BARU` });
    });

    test("AB27: the sheet holds the row first; the Builder then answers 409 STALE_VERSION, and its name and new RM item roll back", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        const btl = await seedRm(`${PREFIX}BTL-100`);
        const held = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${fg.id} FOR UPDATE`;
        });

        const sheetSave = saveRecipe(sheet, fg.id, saveBody(fg.version, [lineOf(btl.id, 2)]));
        await waitForLockWaiters(1);
        const builderSave = put(fg.id, updateBody(fg.version, [lineOf(fo.id, 1), newLine(`${PREFIX}BTL-NEW`, "BOTOL BARU")]));
        await waitForLockWaiters(2);
        await held.release();

        const [sheetResponse, builderResponse] = [await sheetSave, await builderSave];
        expect(sheetResponse.status).toBe(200);
        expect(builderResponse.status).toBe(409);
        expect(((await builderResponse.json()) as ErrorBody).code).toBe("STALE_VERSION");
        expect((await storedLines(fg.id)).map((line) => line.component_item_id)).toEqual([btl.id]);
        expect(await prisma.item.findUniqueOrThrow({ where: { id: fg.id } })).toMatchObject({ version: fg.version + 1, name: `${PREFIX}GOR-30 uji` });
        expect(await prisma.item.count({ where: { sku: `${PREFIX}BTL-NEW` } })).toBe(0);
    });

    test("AB27: a Builder edit with a recipe and a plain item edit with the same version serialize on the item row; one answers 409", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        const held = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${fg.id} FOR UPDATE`;
        });

        const withRecipe = put(fg.id, updateBody(fg.version, [lineOf(fo.id, 1)]));
        await waitForLockWaiters(1);
        const plain = put(fg.id, updateBody(fg.version));
        await waitForLockWaiters(2);
        await held.release();

        const statuses = [(await withRecipe).status, (await plain).status];
        expect([...statuses].sort()).toEqual([200, 409]);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: fg.id } })).version).toBe(fg.version + 1);
    });
});

describe("AB5: a component moved to Trash while the Builder save waits", () => {
    test("the save locks the component, waits for the Trash, re-reads deleted_at, and answers 400 TRASHED; nothing is saved", async () => {
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        const held = await holdLock(async (tx) => {
            await tx.item.update({ where: { id: fo.id }, data: { deleted_at: new Date() } });
        });

        const pending = post(createBody(`${PREFIX}NEW-FG-1`, [lineOf(fo.id, 1), newLine(`${PREFIX}BTL-NEW`, "BOTOL BARU")]));
        await waitForLockWaiters(1);
        await held.release();
        const response = await pending;

        expect(response.status).toBe(400);
        const body = (await response.json()) as ErrorBody;
        expect(body.code).toBe("INVALID_RECIPE_COMPONENT");
        expect(body.details).toEqual({ lines: [{ index: 0, reason: "TRASHED" }] });
        expect(await prisma.item.count({ where: { sku: { in: [`${PREFIX}NEW-FG-1`, `${PREFIX}BTL-NEW`] } } })).toBe(0);
    });

    test("a component that gets Others on while the save waits is refused at the re-read", async () => {
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        const held = await holdLock(async (tx) => {
            await tx.item.update({ where: { id: fo.id }, data: { is_others: true } });
        });

        const pending = post(createBody(`${PREFIX}NEW-FG-1`, [lineOf(fo.id, 1)]));
        await waitForLockWaiters(1);
        await held.release();
        const response = await pending;

        expect(response.status).toBe(400);
        expect(((await response.json()) as ErrorBody).details).toEqual({ lines: [{ index: 0, reason: "OTHERS" }] });
        await setItem(fo.id, { is_others: false });
        expect(await prisma.item.count({ where: { sku: `${PREFIX}NEW-FG-1` } })).toBe(0);
    });
});
