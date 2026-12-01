import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import { processItemRetentionJob } from "../../../../modules/application/item/retention/item-retention.worker.js";
import { execute, preview } from "../../../../modules/application/production/recipe/import/import.service.js";
import { PRODUCTION_RECIPE_IMPORT_GROUPS_PREFIX } from "../../../../modules/application/production/recipe/import/import-result.service.js";
import { productionRecipeImportQueue } from "../../../../modules/application/production/recipe/import/queue/recipe-import.queue.js";
import { processProductionRecipeImportJob } from "../../../../modules/application/production/recipe/import/queue/recipe-import.worker.js";
import { PREFIX, cleanup, seedFg, seedRm, storedLines } from "../recipe.fixture.js";

// F-c (security review 2026-11-30, accepted): the markers of an import are temporary.
// - A successful job deletes its markers after the Redis result is saved.
// - A failed job keeps its markers: the retry needs them.
// - The daily item retention job purges markers older than 7 days; a fresh marker stays.

const ACTOR = "prd-import-markers@test.local";
const HEADERS = ["FG SKU", "RM SKU", "QUANTITY", "USE SIZE CALC"];
const GOR = `${PREFIX}GOR-30`;
const MYS = `${PREFIX}MYS-50`;
const FO = `${PREFIX}FO-AAA`;
const DAY_MS = 86_400_000;

const csv = (rows: string[][]): Buffer =>
    Buffer.from([HEADERS.join(","), ...rows.map((row) => row.join(","))].join("\r\n"), "utf8");

// Preview, execute, then the processor, as the worker runs it. Returns the result and the import id.
async function runImport(rows: string[][], mode: "replace" | "append") {
    const saved = await preview(csv(rows), ACTOR);
    await execute(saved.import_id, ACTOR, mode);
    const job = await productionRecipeImportQueue.getJob(saved.import_id);
    if (!job) throw new Error("the job is queued");
    const result = await processProductionRecipeImportJob({ data: job.data, updateProgress: async () => undefined });
    return { result, importId: saved.import_id };
}

const markersOf = (importId: string) => prisma.productionRecipeImportGroup.findMany({ where: { import_id: importId } });

// The first write of the groups fails after the chunk commit. Returns the restore function.
function failFirstGroupsWrite(): () => void {
    const real = ImportCacheService.save.bind(ImportCacheService);
    let failed = false;
    const spy = spyOn(ImportCacheService, "save").mockImplementation((...args) => {
        if (!failed && args[0] === PRODUCTION_RECIPE_IMPORT_GROUPS_PREFIX) {
            failed = true;
            return Promise.reject(new Error("redis unavailable"));
        }
        return real(...args);
    });
    return () => spy.mockRestore();
}

beforeEach(async () => {
    await cleanup();
    await productionRecipeImportQueue.drain(true);
    await seedFg(GOR);
    await seedFg(MYS);
    await seedRm(FO);
});

afterEach(async () => {
    await productionRecipeImportQueue.drain(true);
    await cleanup();
});

describe("F-c: the markers of an import are removed when the job succeeds", () => {
    test("a successful job deletes its markers and keeps the lines", async () => {
        const { importId } = await runImport([[GOR, FO, "1", "FALSE"], [MYS, FO, "2", "TRUE"]], "replace");

        expect(await markersOf(importId)).toHaveLength(0);
        expect(await storedLines((await prisma.item.findUniqueOrThrow({ where: { sku: GOR } })).id)).toHaveLength(1);
    });

    test("a failed job keeps its markers, so the retry can skip the written groups", async () => {
        const saved = await preview(csv([[GOR, FO, "1", "FALSE"]]), ACTOR);
        await execute(saved.import_id, ACTOR, "replace");
        const job = await productionRecipeImportQueue.getJob(saved.import_id);
        if (!job) throw new Error("the job is queued");
        const restore = failFirstGroupsWrite();
        try {
            await expect(processProductionRecipeImportJob({ data: job.data, updateProgress: async () => undefined })).rejects.toThrow("redis unavailable");
        } finally {
            restore();
        }

        expect(await markersOf(saved.import_id)).toHaveLength(1);
    });
});

describe("F-c: the daily item retention job purges markers older than 7 days", () => {
    test("an old marker is purged, a fresh marker stays", async () => {
        const gor = (await prisma.item.findUniqueOrThrow({ where: { sku: GOR } })).id;
        const mys = (await prisma.item.findUniqueOrThrow({ where: { sku: MYS } })).id;
        const oldImport = crypto.randomUUID();
        const freshImport = crypto.randomUUID();
        await prisma.productionRecipeImportGroup.create({
            data: { import_id: oldImport, fg_item_id: gor, created_at: new Date(Date.now() - 8 * DAY_MS) },
        });
        await prisma.productionRecipeImportGroup.create({
            data: { import_id: freshImport, fg_item_id: mys, created_at: new Date() },
        });

        const result = await processItemRetentionJob({ id: "item-retention-test", data: {} }, new Date());

        expect(result.skipped).toBe(false);
        expect(result.markers_purged).toBeGreaterThanOrEqual(1);
        expect(await markersOf(oldImport)).toHaveLength(0);
        expect(await markersOf(freshImport)).toHaveLength(1);
    });
});
