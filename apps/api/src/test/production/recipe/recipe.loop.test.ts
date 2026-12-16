import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { findBatchRecipeLoop, recipeLoopError } from "../../../lib/recipe-write.js";
import {
    PREFIX,
    WRITE_PERMS,
    cleanup,
    lineOf,
    mint,
    saveBody,
    saveRecipe,
    seedFg,
    seedRecipe,
    setItem,
    storedLines,
} from "./recipe.fixture.js";

// BR34: a save refuses a line that closes a loop of recipes. The message names the chain.

let writer: string;

beforeAll(async () => {
    writer = await mint(WRITE_PERMS);
});

beforeEach(async () => {
    await cleanup();
});

describe("AC64, AC66, BR34: a save that closes a loop answers 400 and names the chain", () => {
    test("AC64: KEM-GIF holds KTB-GOR; saving KEM-GIF as a line of KTB-GOR closes the loop of length 2", async () => {
        const ktbGor = await seedFg(`${PREFIX}KTB-GOR`);
        const kemGif = await seedFg(`${PREFIX}KEM-GIF`);
        await setItem(ktbGor.id, { plan_purchase: true });
        await setItem(kemGif.id, { plan_purchase: true });
        await seedRecipe(kemGif.id, [{ component_item_id: ktbGor.id, quantity: 1 }]);

        const response = await saveRecipe(writer, ktbGor.id, saveBody(ktbGor.version, [lineOf(kemGif.id, 1)]));

        expect(response.status).toBe(400);
        const body = (await response.json()) as { code: string; message: string; details: { chain: string[] } };
        expect(body.code).toBe("RECIPE_LOOP");
        expect(body.message).toBe(`Resep berputar: ${PREFIX}KTB-GOR → ${PREFIX}KEM-GIF → ${PREFIX}KTB-GOR`);
        expect(body.details.chain).toEqual([`${PREFIX}KTB-GOR`, `${PREFIX}KEM-GIF`, `${PREFIX}KTB-GOR`]);
        expect(await storedLines(ktbGor.id)).toHaveLength(0);
    });

    test("AC66: KEM-GIF holds KTB-GOR and KTB-GOR holds KTB-HOL; saving KEM-GIF under KTB-HOL names the 3-step chain", async () => {
        const ktbHol = await seedFg(`${PREFIX}KTB-HOL`);
        const ktbGor = await seedFg(`${PREFIX}KTB-GOR`);
        const kemGif = await seedFg(`${PREFIX}KEM-GIF`);
        for (const fg of [ktbHol, ktbGor, kemGif]) await setItem(fg.id, { plan_purchase: true });
        await seedRecipe(kemGif.id, [{ component_item_id: ktbGor.id, quantity: 1 }]);
        await seedRecipe(ktbGor.id, [{ component_item_id: ktbHol.id, quantity: 1 }]);

        const response = await saveRecipe(writer, ktbHol.id, saveBody(ktbHol.version, [lineOf(kemGif.id, 1)]));

        expect(response.status).toBe(400);
        const body = (await response.json()) as { code: string; message: string };
        expect(body.code).toBe("RECIPE_LOOP");
        expect(body.message).toBe(`Resep berputar: ${PREFIX}KTB-HOL → ${PREFIX}KEM-GIF → ${PREFIX}KTB-GOR → ${PREFIX}KTB-HOL`);
        expect(await storedLines(ktbHol.id)).toHaveLength(0);
    });

    test("BR34, N5: A→B and B→A in one batch of two recipes close a loop and answer the same 400 with the chain", async () => {
        const a = await seedFg(`${PREFIX}KEM-AAA`);
        const b = await seedFg(`${PREFIX}KEM-BBB`);
        for (const fg of [a, b]) await setItem(fg.id, { plan_purchase: true });

        const error = await prisma
            .$transaction(async (tx) => {
                const chain = await findBatchRecipeLoop(tx, [
                    { itemId: a.id, items: [{ component_item_id: b.id, quantity: 1 }] },
                    { itemId: b.id, items: [{ component_item_id: a.id, quantity: 1 }] },
                ]);
                if (chain) throw await recipeLoopError(tx, chain);
            })
            .catch((caught: unknown) => caught);

        expect(error).toMatchObject({
            statusCode: 400,
            code: "RECIPE_LOOP",
            message: `Resep berputar: ${PREFIX}KEM-AAA → ${PREFIX}KEM-BBB → ${PREFIX}KEM-AAA`,
            details: { chain: [`${PREFIX}KEM-AAA`, `${PREFIX}KEM-BBB`, `${PREFIX}KEM-AAA`] },
        });
        expect(await storedLines(a.id)).toHaveLength(0);
        expect(await storedLines(b.id)).toHaveLength(0);
    });

    test("BR34: a line that does not close a loop saves", async () => {
        const ktbHol = await seedFg(`${PREFIX}KTB-HOL`);
        const kemGif = await seedFg(`${PREFIX}KEM-GIF`);
        for (const fg of [ktbHol, kemGif]) await setItem(fg.id, { plan_purchase: true });

        const response = await saveRecipe(writer, ktbHol.id, saveBody(ktbHol.version, [lineOf(kemGif.id, 1)]));

        expect(response.status).toBe(200);
    });
});
