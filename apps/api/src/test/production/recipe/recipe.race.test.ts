import { beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { takeDomainLock, PRODUCTION_RECIPE_GRAPH } from "../../../lib/locks.js";
import { updateItem } from "../../../modules/application/item/shared/item.shared.js";
import * as conversionService from "../../../modules/application/master/unit-conversion/unit-conversion.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import {
    PREFIX,
    WRITE_PERMS,
    cleanup,
    ITEM_UNIT_NAME,
    lineOf,
    lineWithUnit,
    mint,
    saveBody,
    saveRecipe,
    seedConversionTree,
    seedConvertedRm,
    seedFg,
    seedRecipe,
    seedRm,
    seedUnitConversion,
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

// F1 (BR38, BR46, BR47, D14, L381): a recipe save races the two edits that can drop a unit. Each pair has two cases,
// one per write order. The first writer is a held transaction that takes the lock the real writer takes; the second
// writer is the real service or route. A stored line never holds a unit outside the conversion of its component.
const conversionEdit = (conversion: Awaited<ReturnType<typeof seedUnitConversion>>) => ({
    name: `${PREFIX}Absorb 0.6MM`,
    base_unit_id: conversion.kg,
    // The edit removes PCS KTP: the last level of the tree is gone.
    levels: [
        { parent_unit_id: conversion.kg, parent_quantity: 5000, child_unit_id: conversion.pack, child_quantity: 150 },
        { parent_unit_id: conversion.pack, parent_quantity: 1, child_unit_id: conversion.ktl, child_quantity: 100 },
    ],
    version: 1,
});

const clearConversion = (rm: { id: string; version: number }) => ({
    type: "RM" as const,
    id: rm.id,
    data: { name: `${PREFIX}KA uji`, category: `${PREFIX}Botol`, unit: `${PREFIX}KG`, unit_conversion_id: null, version: rm.version },
});

const outcomeOf = (run: () => Promise<unknown>) => run().then(() => null, (error: unknown) => error);

describe("AB21: a recipe save races a conversion edit that removes the line unit", () => {
    test("AB21a: the save holds the conversion FOR SHARE; the edit waits, then answers 409 UNIT_IN_RECIPE_LINE and keeps the levels", async () => {
        const conversion = await seedUnitConversion();
        const rm = await seedConvertedRm(`${PREFIX}KA-0.6MM`, conversion);
        const fg = await seedFg(`${PREFIX}KTP-GOR`);
        const held = await holdLock(async (tx) => {
            // The save: the conversion row FOR SHARE, then its line with PCS KTP, uncommitted.
            await tx.$queryRaw`SELECT id FROM unit_conversions WHERE id = ${conversion.conversion_id} FOR SHARE`;
            await tx.productionRecipe.create({
                data: { item_id: fg.id, item_type: "FG", created_by: "prd-seed@test.local", lines: { create: [{ component_item_id: rm.id, quantity: 1, unit_id: conversion.ktp }] } },
            });
        });

        const edit = outcomeOf(() => conversionService.update(conversion.conversion_id, conversionEdit(conversion), "prd-editor@test.local"));
        await waitForLockWaiters(1);
        await held.release();

        expect(await edit).toMatchObject({ statusCode: 409, code: "UNIT_IN_RECIPE_LINE" });
        expect(await prisma.unitConversionLevel.count({ where: { conversion_id: conversion.conversion_id } })).toBe(3);
        expect((await prisma.unitConversion.findUniqueOrThrow({ where: { id: conversion.conversion_id } })).version).toBe(1);
        expect((await storedLines(fg.id)).map((line) => line.unit_id)).toEqual([conversion.ktp]);
    });

    test("AB21b: the edit holds its row; the save waits, reads the new levels, and answers 400 INVALID_RECIPE_UNIT", async () => {
        const conversion = await seedUnitConversion();
        const rm = await seedConvertedRm(`${PREFIX}KA-0.6MM`, conversion);
        const fg = await seedFg(`${PREFIX}KTP-GOR`);
        const held = await holdLock(async (tx) => {
            // The edit: the row update and the removed level, uncommitted.
            await tx.$executeRaw`UPDATE unit_conversions SET version = version + 1 WHERE id = ${conversion.conversion_id}`;
            await tx.$executeRaw`DELETE FROM unit_conversion_levels WHERE conversion_id = ${conversion.conversion_id} AND child_unit_id = ${conversion.ktp}`;
        });

        const pending = saveRecipe(writer, fg.id, saveBody(fg.version, [lineWithUnit(rm.id, 1, conversion.ktp)]));
        await waitForLockWaiters(1);
        await held.release();
        const response = await pending;

        expect(response.status).toBe(400);
        const body = (await response.json()) as { code: string; details: { lines: unknown[] } };
        expect(body.code).toBe("INVALID_RECIPE_UNIT");
        expect(body.details.lines).toEqual([{ index: 0 }]);
        expect(await storedLines(fg.id)).toHaveLength(0);
    });
});

describe("AB22: a recipe save races an item edit that clears the conversion of the component", () => {
    test("AB22a: the save holds the component row; the item edit waits, then answers 409 UNIT_IN_RECIPE_LINE and keeps the conversion", async () => {
        const conversion = await seedUnitConversion();
        const rm = await seedConvertedRm(`${PREFIX}KA-0.6MM`, conversion);
        const fg = await seedFg(`${PREFIX}KTP-GOR`);
        const held = await holdLock(async (tx) => {
            // The save: the component row FOR UPDATE, then its line with PCS KTP, uncommitted.
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${rm.id} FOR UPDATE`;
            await tx.productionRecipe.create({
                data: { item_id: fg.id, item_type: "FG", created_by: "prd-seed@test.local", lines: { create: [{ component_item_id: rm.id, quantity: 1, unit_id: conversion.ktp }] } },
            });
        });

        const edit = outcomeOf(() => updateItem(clearConversion(rm), "prd-editor@test.local"));
        await waitForLockWaiters(1);
        await held.release();

        expect(await edit).toMatchObject({ statusCode: 409, code: "UNIT_IN_RECIPE_LINE" });
        expect(await prisma.item.findUniqueOrThrow({ where: { id: rm.id } })).toMatchObject({ unit_conversion_id: conversion.conversion_id, version: rm.version });
        expect((await storedLines(fg.id)).map((line) => line.unit_id)).toEqual([conversion.ktp]);
    });

    test("AB22b: the item edit holds the component row; the save waits, reads the cleared conversion, and answers 400 INVALID_RECIPE_UNIT", async () => {
        const conversion = await seedUnitConversion();
        const rm = await seedConvertedRm(`${PREFIX}KA-0.6MM`, conversion);
        const fg = await seedFg(`${PREFIX}KTP-GOR`);
        const held = await holdLock(async (tx) => {
            // The item edit: the component row FOR UPDATE and the cleared conversion, uncommitted.
            await tx.$queryRaw`SELECT id FROM items WHERE id = ${rm.id} FOR UPDATE`;
            await tx.$executeRaw`UPDATE items SET unit_conversion_id = NULL WHERE id = ${rm.id}`;
        });

        const pending = saveRecipe(writer, fg.id, saveBody(fg.version, [lineWithUnit(rm.id, 1, conversion.ktp)]));
        await waitForLockWaiters(1);
        await held.release();
        const response = await pending;

        expect(response.status).toBe(400);
        expect(((await response.json()) as { code: string }).code).toBe("INVALID_RECIPE_UNIT");
        expect(await storedLines(fg.id)).toHaveLength(0);
    });

    test("AB22c: the item edit moves the component to a conversion while that conversion edit holds its row; the item edit waits and answers 409", async () => {
        // The gap of the first two pairs: the target conversion is edited while the item moves to it.
        const conversion = await seedUnitConversion();
        const rm = await seedConvertedRm(`${PREFIX}KA-0.6MM`, conversion);
        const fg = await seedFg(`${PREFIX}KTP-GOR`);
        await seedRecipe(fg.id, [{ component_item_id: rm.id, quantity: 1, unit_id: conversion.ktp }]);
        const target = await seedConversionTree("Absorb B", "KG", [
            ["KG", 5000, "PACK", 150],
            ["PACK", 1, "PCS KTL", 100],
            ["PCS KTL", 1, "PCS KTP", 232],
        ]);
        const held = await holdLock(async (tx) => {
            // The edit of the target: its row and the removed level, uncommitted.
            await tx.$executeRaw`UPDATE unit_conversions SET version = version + 1 WHERE id = ${target.conversion_id}`;
            await tx.$executeRaw`DELETE FROM unit_conversion_levels WHERE conversion_id = ${target.conversion_id} AND child_unit_id = ${conversion.ktp}`;
        });

        const edit = outcomeOf(() => updateItem({
            type: "RM",
            id: rm.id,
            data: { name: `${PREFIX}KA uji`, category: `${PREFIX}Botol`, unit: ITEM_UNIT_NAME.replace("UNIT", "KG"), unit_conversion_id: target.conversion_id, version: rm.version },
        }, "prd-editor@test.local"));
        await waitForLockWaiters(1);
        await held.release();

        expect(await edit).toMatchObject({ statusCode: 409, code: "UNIT_IN_RECIPE_LINE" });
        expect((await prisma.item.findUniqueOrThrow({ where: { id: rm.id } })).unit_conversion_id).toBe(conversion.conversion_id);
    });
});
