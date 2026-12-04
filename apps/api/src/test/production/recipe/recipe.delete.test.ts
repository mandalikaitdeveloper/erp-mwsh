import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import {
    PREFIX,
    WRITE_PERMS,
    cleanup,
    deleteRecipe,
    mint,
    seedFg,
    seedRecipe,
    seedRm,
    setItem,
    storedLines,
    storedRecipeCount,
    writerActivity,
} from "./recipe.fixture.js";

// DELETE /api/app/production/recipe/:item_id (BR10, BR33, BR5). The FG item stays.

let writer: string;

beforeAll(async () => {
    writer = await mint(WRITE_PERMS);
});

beforeEach(async () => {
    await cleanup();
});

describe("AC12, AC39: delete removes the recipe and keeps the FG item", () => {
    test("AC12: the delete removes the header and both lines, bumps the version once, and a second delete answers 404", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        const btl = await seedRm(`${PREFIX}BTL-30`);
        await seedRecipe(fg.id, [{ component_item_id: fo.id, quantity: 0.9, use_size_calc: true }, { component_item_id: btl.id, quantity: 1 }]);

        const response = await deleteRecipe(writer, fg.id);

        expect(response.status).toBe(200);
        expect(await storedRecipeCount(fg.id)).toBe(0);
        expect(await storedLines(fg.id)).toHaveLength(0);
        const item = await prisma.item.findUniqueOrThrow({ where: { id: fg.id } });
        expect(item.deleted_at).toBeNull();
        expect(item.version).toBe(fg.version + 1);

        const second = await deleteRecipe(writer, fg.id);
        expect(second.status).toBe(404);
        expect(((await second.json()) as { message: string }).message).toBe("Resep belum ada");
    });

    test("AC39: one delete writes one DELETE activity row that names the item", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(fg.id, [{ component_item_id: fo.id, quantity: 1 }]);

        await deleteRecipe(writer, fg.id);

        const rows = await writerActivity("DELETE");
        expect(rows).toHaveLength(1);
        expect(rows[0]?.description).toContain(`${PREFIX}GOR-30`);
    });
});

describe("BR5: only a live FG item with ACTIVE or DISCONTINUE has a recipe to delete", () => {
    test("BR5: an FG item in Trash keeps its recipe and answers 404", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(fg.id, [{ component_item_id: fo.id, quantity: 1 }]);
        await setItem(fg.id, { deleted_at: new Date() });

        const response = await deleteRecipe(writer, fg.id);

        expect(response.status).toBe(404);
        expect(await storedLines(fg.id)).toHaveLength(1);
    });

    test("BR5: an FG item with NEW_LAUNCHING keeps its recipe and answers 404", async () => {
        const fg = await seedFg(`${PREFIX}NEW-01`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(fg.id, [{ component_item_id: fo.id, quantity: 1 }]);
        await setItem(fg.id, { status: "NEW_LAUNCHING" });

        const response = await deleteRecipe(writer, fg.id);

        expect(response.status).toBe(404);
        expect(await storedLines(fg.id)).toHaveLength(1);
    });

    test("BR5: an RM item has no recipe and answers 404", async () => {
        const rm = await seedRm(`${PREFIX}FO-AAA`);

        const response = await deleteRecipe(writer, rm.id);

        expect(response.status).toBe(404);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: rm.id } })).version).toBe(rm.version);
    });

    test("BR5: a DISCONTINUE FG item with a recipe deletes it", async () => {
        const fg = await seedFg(`${PREFIX}MYS-50`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        await seedRecipe(fg.id, [{ component_item_id: fo.id, quantity: 1 }]);
        await setItem(fg.id, { status: "DISCONTINUE" });

        const response = await deleteRecipe(writer, fg.id);

        expect(response.status).toBe(200);
        expect(await storedRecipeCount(fg.id)).toBe(0);
    });
});
