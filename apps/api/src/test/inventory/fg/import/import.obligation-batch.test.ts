import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import type { Prisma } from "@prisma/client";
import prisma from "../../../../config/prisma.js";
import { bulkUpsertFG, type BulkFGRow } from "../../../../modules/application/inventory/fg/import/bulk/bulk.upsert.js";
import { createPrismaCallCounter } from "../../../forecast/discontinue/discontinue.fixtures.js";
import { deleteItemLeftovers, deleteItems, itemActor, seedItem } from "../fg-item.fixture.js";

/*
 * Slice 03 F1 (D09): the IM9 fractional-obligation guard of an FG import chunk runs as one batched read, so
 * the number of Prisma calls does not grow with the number of rows that add the FG role.
 */

const PREFIX = "FGOB9-";
const ACTOR = "fgob9@test.local";

const row = (sku: string): BulkFGRow => ({
    slug: null, sku, name: `${PREFIX}${sku}`, gender: "UNISEX", category_id: null, size_id: sizeId, unit_id: null,
    safety_percentage: 0, distribution_percentage: 0, is_others: undefined, z_value: null, lead_time: null, updated_by: ACTOR,
});

let sizeId = 0;

const countCalls = async (skus: string[]): Promise<{ calls: number; saved: number; skipped: number }> => {
    let result = { calls: 0, saved: 0, skipped: 0 };
    await prisma.$transaction(async (tx) => {
        const counter = createPrismaCallCounter(tx);
        const out = await bulkUpsertFG(counter.db as Prisma.TransactionClient, skus.map(row), "update", itemActor(ACTOR));
        result = { calls: counter.prismaCallCount(), saved: out.saved.length, skipped: out.skipped.length };
        throw new RollbackSignal();
    }).catch((error: unknown) => {
        if (!(error instanceof RollbackSignal)) throw error;
    });
    return result;
};

class RollbackSignal extends Error {}

const cleanup = async () => {
    await deleteItems({ sku: { startsWith: PREFIX } });
    await deleteItemLeftovers(PREFIX);
};

beforeEach(async () => {
    await cleanup();
    const size = await prisma.finishGoodSize.upsert({ where: { size: 7409 }, update: {}, create: { size: 7409 } });
    sizeId = size.id;
});
afterAll(async () => {
    await cleanup();
    await prisma.finishGoodSize.deleteMany({ where: { size: 7409 } });
});

describe("FG import: fractional obligation guard is batched (D09)", () => {
    test("the Prisma call count is equal for 1 and 5 rows that add the FG role", async () => {
        const one = [await seedItem({ sku: `${PREFIX}A1`, slug: `${PREFIX.toLowerCase()}a1`, roles: ["RM"] })];
        const oneCalls = await countCalls(one.map((item) => item.sku));

        const five = [];
        for (let index = 0; index < 5; index += 1) {
            five.push(await seedItem({ sku: `${PREFIX}B${index}`, slug: `${PREFIX.toLowerCase()}b${index}`, roles: ["RM"] }));
        }
        const fiveCalls = await countCalls(five.map((item) => item.sku));

        expect(oneCalls.saved).toBe(1);
        expect(fiveCalls.saved).toBe(5);
        expect(fiveCalls.calls).toBe(oneCalls.calls);
    });

    test("only the row whose item has a fractional stock row is skipped", async () => {
        const clean = await seedItem({ sku: `${PREFIX}C1`, slug: `${PREFIX.toLowerCase()}c1`, roles: ["RM"] });
        const fractional = await seedItem({ sku: `${PREFIX}C2`, slug: `${PREFIX.toLowerCase()}c2`, roles: ["RM"] });
        const warehouse = await prisma.warehouse.create({ data: { slug: `${PREFIX.toLowerCase()}wh`, name: "FGOB9 WH", type: ["RAW_MATERIAL"] } });
        await prisma.itemStock.create({
            data: { item_id: fractional.id, location_id: warehouse.id, stock_condition: "GOOD", period_month: new Date(Date.UTC(2026, 10, 1)), qty: 2.5 },
        });
        try {
            const result = await countCalls([clean.sku, fractional.sku]);
            expect(result.saved).toBe(1);
            expect(result.skipped).toBe(1);
        } finally {
            await prisma.itemStock.deleteMany({ where: { item_id: fractional.id } });
            await prisma.warehouse.delete({ where: { id: warehouse.id } });
        }
    });
});
