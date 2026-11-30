import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { applyProductionRecipeChunk } from "../../../../modules/application/production/recipe/import/bulk/bulk.upsert.js";
import { getImportSnapshot } from "../../../../modules/application/production/recipe/import/import-cache.shared.js";
import { execute, preview } from "../../../../modules/application/production/recipe/import/import.service.js";
import { productionRecipeImportQueue } from "../../../../modules/application/production/recipe/import/queue/recipe-import.queue.js";
import { processProductionRecipeImportJob } from "../../../../modules/application/production/recipe/import/queue/recipe-import.worker.js";
import { PREFIX, cleanup, seedFg, seedRecipe, seedRm, storedLines } from "../recipe.fixture.js";

// F2 (security review 2026-11-30): a recipe holds at most 100 lines (README S22, the save schema). A file group
// with more lines is a row error on that group. The execute re-checks it, for a preview made before the check.

const ACTOR = "prd-import-line-limit@test.local";
const HEADERS = ["FG SKU", "RM SKU", "QUANTITY", "USE SIZE CALC"];
const GOR = `${PREFIX}GOR-30`;
const FO = `${PREFIX}FO-AAA`;
const MESSAGE = "Resep maksimal 100 bahan";
const APPEND_MESSAGE = "Resep maksimal 100 bahan termasuk bahan yang sudah ada";

const csv = (rows: string[][]): Buffer =>
    Buffer.from([HEADERS.join(","), ...rows.map((row) => row.join(","))].join("\r\n"), "utf8");

const linesOfGroup = (count: number): string[][] => Array.from({ length: count }, () => [GOR, FO, "1", "FALSE"]);

beforeEach(async () => {
    await cleanup();
    await productionRecipeImportQueue.drain(true);
    await seedFg(GOR);
    await seedRm(FO);
});

afterEach(async () => {
    await productionRecipeImportQueue.drain(true);
    await cleanup();
});

// The worker runs a job the way BullMQ does: the job data is read from the queue, and the processor runs under the lock.
async function queueAndRun(rows: string[][], mode: "replace" | "append"): Promise<Awaited<ReturnType<typeof processProductionRecipeImportJob>>> {
    const saved = await preview(csv(rows), ACTOR);
    await execute(saved.import_id, ACTOR, mode);
    const job = await productionRecipeImportQueue.getJob(saved.import_id);
    if (!job) throw new Error("the job is queued");
    return processProductionRecipeImportJob({ data: job.data, updateProgress: async () => undefined });
}

const idOf = async (sku: string): Promise<string> =>
    (await prisma.item.findUniqueOrThrow({ where: { sku }, select: { id: true } })).id;

describe("F2 (b): an Append group counts its existing lines toward the limit", () => {
    test("Append: 90 existing lines and 11 file lines skip the group with the append message; the lines stay", async () => {
        const gor = await idOf(GOR);
        const fo = await idOf(FO);
        await seedRecipe(gor, Array.from({ length: 90 }, () => ({ component_item_id: fo, quantity: 1 })));

        const result = await queueAndRun(linesOfGroup(11), "append");

        const group = result.groups.find((item) => item.fg_sku === GOR);
        expect(group?.outcome).toBe("skipped");
        expect(group?.reasons.some((reason) => reason.message === APPEND_MESSAGE)).toBe(true);
        expect(await storedLines(gor)).toHaveLength(90);
    });

    test("Append: 90 existing lines and 10 file lines reach exactly 100 and apply", async () => {
        const gor = await idOf(GOR);
        const fo = await idOf(FO);
        await seedRecipe(gor, Array.from({ length: 90 }, () => ({ component_item_id: fo, quantity: 1 })));

        await queueAndRun(linesOfGroup(10), "append");

        expect(await storedLines(gor)).toHaveLength(100);
    });

    test("Replace: the same 11 file lines apply, because Replace drops the existing lines", async () => {
        const gor = await idOf(GOR);
        const fo = await idOf(FO);
        await seedRecipe(gor, Array.from({ length: 90 }, () => ({ component_item_id: fo, quantity: 1 })));

        await queueAndRun(linesOfGroup(11), "replace");

        expect(await storedLines(gor)).toHaveLength(11);
    });
});

describe("F2: a file group over 100 lines is a row error", () => {
    test("a group of 101 lines skips every row of the group with the line limit message", async () => {
        const saved = await preview(csv(linesOfGroup(101)), ACTOR);

        const rows = saved.rows.filter((row) => row.fg_sku === GOR);
        expect(rows).toHaveLength(101);
        expect(rows.every((row) => row.status === "skipped")).toBe(true);
        expect(rows.every((row) => row.errors.some((error) => error.message === MESSAGE))).toBe(true);
    });

    test("a group of 100 lines is valid", async () => {
        const saved = await preview(csv(linesOfGroup(100)), ACTOR);

        const rows = saved.rows.filter((row) => row.fg_sku === GOR);
        expect(rows).toHaveLength(100);
        expect(rows.every((row) => row.status === "valid")).toBe(true);
    });

    test("execute re-checks the group: a snapshot made before the limit writes no line", async () => {
        const saved = await preview(csv(linesOfGroup(100)), ACTOR);
        await execute(saved.import_id, ACTOR, "append");
        const snapshot = await getImportSnapshot(saved.import_id, ACTOR);
        const group = snapshot?.groups.find((item) => item.fg_sku === GOR);
        if (!snapshot || !group || group.fg_item_id === null) throw new Error("the snapshot holds the group");
        const first = group.items[0];
        if (!first) throw new Error("the group holds a line");
        // A snapshot of the old code had no check: add one line beyond the limit.
        const oversized = { ...group, fg_item_id: group.fg_item_id, row_numbers: [...group.row_numbers, 999], items: [...group.items, { ...first, row_number: 999 }] };
        const job = await productionRecipeImportQueue.getJob(saved.import_id);
        if (!job) throw new Error("the job is queued");

        const results = await applyProductionRecipeChunk(job.data, [oversized]);

        expect(results[0]?.outcome).toBe("skipped");
        expect(results[0]?.reasons.some((reason) => reason.message === MESSAGE)).toBe(true);
        expect(await storedLines(group.fg_item_id)).toHaveLength(0);
    });
});
