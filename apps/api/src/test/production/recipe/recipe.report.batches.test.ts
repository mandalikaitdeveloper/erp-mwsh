import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import type { Prisma } from "@prisma/client";
import prisma from "../../../config/prisma.js";
import { readRecipeReport } from "../../../modules/application/production/recipe/recipe-report.shared.js";
import { PREFIX, cleanup, seedFg, seedRm } from "./recipe.fixture.js";

// F3 (security review 2026-11-30): the report reads its rows in batches of 1,000 ids. The batches must not run
// in parallel without a limit. Real Postgres. The test counts the reads of the report that are in flight at once.

const SEARCH = `${PREFIX}BULK`;
const COUNT = 1_001;
const WRITER = "prd-report-batches@test.local";

type Model = { findMany: (args: unknown) => Promise<unknown> };

// Counts the findMany calls of the report that are in flight at the same time. Every other call goes to the real client.
function measured(tx: Prisma.TransactionClient): { client: Prisma.TransactionClient; peak: () => number } {
    let inFlight = 0;
    let peak = 0;
    const metered = (model: Model): Model => ({
        findMany: async (args) => {
            inFlight += 1;
            peak = Math.max(peak, inFlight);
            try {
                return await model.findMany(args);
            } finally {
                inFlight -= 1;
            }
        },
    });
    const client = new Proxy(tx, {
        get(target, prop) {
            if (prop === "item" || prop === "productionRecipeLine") {
                return metered(target[prop] as unknown as Model);
            }
            const value = Reflect.get(target, prop, target) as unknown;
            return typeof value === "function" ? (value as (...args: unknown[]) => unknown).bind(target) : value;
        },
    });
    return { client: client as unknown as Prisma.TransactionClient, peak: () => peak };
}

beforeEach(async () => {
    await cleanup();
    const template = await seedFg(`${PREFIX}BULK-TPL`);
    // The component sku must not start with the search prefix, or the item query below picks it up as an FG.
    const fo = await seedRm(`${PREFIX}FO-BULK`);
    const base = await prisma.item.findUniqueOrThrow({ where: { id: template.id } });
    const { id: _id, sku: _sku, name: _name, ...shared } = base;
    await prisma.item.createMany({
        data: Array.from({ length: COUNT - 1 }, (_, index) => ({ ...shared, sku: `${PREFIX}BULK-${index}`, name: `${PREFIX}BULK ${index}` })),
    });
    const items = await prisma.item.findMany({ where: { sku: { startsWith: SEARCH } }, select: { id: true } });
    await prisma.productionRecipe.createMany({ data: items.map((item) => ({ item_id: item.id, item_type: "FG", created_by: WRITER })) });
    await prisma.productionRecipeLine.createMany({
        data: items.map((item) => ({ recipe_item_id: item.id, component_item_id: fo.id, quantity: 1, use_size_calc: false })),
    });
});

afterEach(async () => {
    await cleanup();
});

describe("F3: the report reads its batches with a bounded concurrency", () => {
    test("1,001 FG items are read in two batches; at most one batch query runs at a time", async () => {
        const report = await prisma.$transaction(async (tx) => {
            const meter = measured(tx);
            const result = await readRecipeReport(meter.client, { scope: "ALL", query: { search: SEARCH } });
            return { result, peak: meter.peak() };
        });

        expect(report.result.total).toBe(COUNT);
        expect(report.result.rows).toHaveLength(COUNT);
        expect(report.peak).toBeLessThanOrEqual(2);
    });
});
