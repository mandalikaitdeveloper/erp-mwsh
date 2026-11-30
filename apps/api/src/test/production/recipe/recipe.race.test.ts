import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { takeDomainLock, PRODUCTION_RECIPE_GRAPH } from "../../../lib/locks.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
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
    seedRm,
    setItem,
    storedLines,
} from "./recipe.fixture.js";

// Held-lock races (D14, L036, L042, L153). The holder keeps a lock until the racing saves wait on it.
// Each save starts with `.then`-free `app.request`, which reaches the database at once, then waits.

let writer: string;

beforeAll(async () => {
    writer = await mint(WRITE_PERMS);
});

beforeEach(async () => {
    await cleanup();
});

describe("AB4: two saves of one recipe serialize on the FG item row", () => {
    test("AB4: the second save waits, then answers 409 STALE_VERSION and the recipe holds only the first list", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        const btl = await seedRm(`${PREFIX}BTL-30`);
        const held = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${fg.id} FOR UPDATE`;
        });

        const first = saveRecipe(writer, fg.id, saveBody(fg.version, [lineOf(fo.id, 1)]));
        await waitForLockWaiters(1);
        const second = saveRecipe(writer, fg.id, saveBody(fg.version, [lineOf(btl.id, 2)]));
        await waitForLockWaiters(2);
        await held.release();

        const [firstResponse, secondResponse] = [await first, await second];
        expect(firstResponse.status).toBe(200);
        expect(secondResponse.status).toBe(409);
        expect(((await secondResponse.json()) as { code: string }).code).toBe("STALE_VERSION");
        expect((await storedLines(fg.id)).map((line) => line.component_item_id)).toEqual([fo.id]);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: fg.id } })).version).toBe(fg.version + 1);
    });
});

describe("AB5: a component moved to Trash while a save waits is refused by the re-read", () => {
    test("AB5: the save locks the component, waits for the Trash, then re-reads deleted_at and answers 400 TRASHED", async () => {
        const fg = await seedFg(`${PREFIX}GOR-30`);
        const fo = await seedRm(`${PREFIX}FO-AAA`);
        const held = await holdLock(async (tx) => {
            // The Trash of FO-AAA: its row lock is held until the Trash commits.
            await tx.item.update({ where: { id: fo.id }, data: { deleted_at: new Date() } });
        });

        const pending = saveRecipe(writer, fg.id, saveBody(fg.version, [lineOf(fo.id, 1)]));
        await waitForLockWaiters(1);
        await held.release();
        const response = await pending;

        expect(response.status).toBe(400);
        const body = (await response.json()) as { code: string; details: { lines: unknown[] } };
        expect(body.code).toBe("INVALID_RECIPE_COMPONENT");
        expect(body.details.lines).toEqual([{ index: 0, reason: "TRASHED" }]);
        expect(await storedLines(fg.id)).toHaveLength(0);
    });
});

describe("AB16: two half loops of one graph serialize on the advisory lock", () => {
    test("AB16: two saves that each close half of a loop race; exactly one commits, the other answers 400 RECIPE_LOOP", async () => {
        // Stored edges: N2 holds N3, N4 holds N1. Save A adds N1 -> N2; save B adds N3 -> N4.
        const n1 = await seedFg(`${PREFIX}KTB-A`);
        const n2 = await seedFg(`${PREFIX}KTB-B`);
        const n3 = await seedFg(`${PREFIX}KTB-C`);
        const n4 = await seedFg(`${PREFIX}KTB-D`);
        for (const fg of [n1, n2, n3, n4]) await setItem(fg.id, { plan_purchase: true });
        await seedRecipe(n2.id, [{ component_item_id: n3.id, quantity: 1 }]);
        await seedRecipe(n4.id, [{ component_item_id: n1.id, quantity: 1 }]);
        const held = await holdLock(async (tx) => {
            await takeDomainLock(tx, PRODUCTION_RECIPE_GRAPH);
        });

        const first = saveRecipe(writer, n1.id, saveBody(n1.version, [lineOf(n2.id, 1)]));
        await waitForLockWaiters(1);
        const second = saveRecipe(writer, n3.id, saveBody(n3.version, [lineOf(n4.id, 1)]));
        await waitForLockWaiters(2);
        await held.release();

        const responses = [await first, await second];
        const statuses = responses.map((response) => response.status).sort();
        expect(statuses).toEqual([200, 400]);
        const loser = responses.find((response) => response.status === 400);
        const refusal = (await loser?.json()) as { code: string; details: { chain: string[] } };
        expect(refusal.code).toBe("RECIPE_LOOP");
        expect(refusal.details.chain[0]).toBe(refusal.details.chain.at(-1));
        // Only the winner wrote its one line; the loser never wrote.
        const newLines = await prisma.productionRecipeLine.count({
            where: { recipe_item_id: { in: [n1.id, n3.id] } },
        });
        expect(newLines).toBe(1);
    });
});
