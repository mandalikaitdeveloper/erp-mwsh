import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import { execute, preview } from "../../../../modules/application/production/recipe/import/import.service.js";
import { PRODUCTION_RECIPE_IMPORT_GROUPS_PREFIX } from "../../../../modules/application/production/recipe/import/import-result.service.js";
import { productionRecipeImportQueue } from "../../../../modules/application/production/recipe/import/queue/recipe-import.queue.js";
import { processProductionRecipeImportJob } from "../../../../modules/application/production/recipe/import/queue/recipe-import.worker.js";
import { PREFIX, cleanup, seedFg, seedRecipe, seedRm, storedLines } from "../recipe.fixture.js";

// F1 (security review 2026-11-30, candidate C1): a retry after a Redis failure must not write a chunk twice.
// The chunk commits its lines and one marker per FG group in one transaction. The groups write to Redis after the
// commit. The first run fails at that write, as a Redis outage would. The retry skips every group with a marker.

const ACTOR = "prd-import-retry@test.local";
const HEADERS = ["FG SKU", "RM SKU", "QUANTITY", "USE SIZE CALC"];
const GOR = `${PREFIX}GOR-30`;
const MYS = `${PREFIX}MYS-50`;
const FO = `${PREFIX}FO-AAA`;
const BTL = `${PREFIX}BTL-30`;

type Row = [string, string, string, string];

const csv = (rows: Row[]): Buffer => Buffer.from([HEADERS.join(","), ...rows.map((row) => row.join(","))].join("\r\n"));

async function queueImport(rows: Row[], mode: "replace" | "append"): Promise<string> {
    const saved = await preview(csv(rows), ACTOR);
    await execute(saved.import_id, ACTOR, mode);
    return saved.import_id;
}

async function jobDataOf(importId: string) {
    const job = await productionRecipeImportQueue.getJob(importId);
    if (!job) throw new Error(`job ${importId} is missing`);
    return job.data;
}

// The processor the worker runs. A second call is the BullMQ retry of the same job.
async function runWorker(importId: string) {
    return processProductionRecipeImportJob({ data: await jobDataOf(importId), updateProgress: async () => undefined });
}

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

const linesOf = async (itemId: string) => (await storedLines(itemId)).map((line) => Number(line.quantity));

let gor: string;
let mys: string;
let fo: string;
let btl: string;

beforeEach(async () => {
    await cleanup();
    await productionRecipeImportQueue.drain(true);
    gor = (await seedFg(GOR)).id;
    mys = (await seedFg(MYS)).id;
    fo = (await seedRm(FO)).id;
    btl = (await seedRm(BTL)).id;
});

afterEach(async () => {
    await productionRecipeImportQueue.drain(true);
    await cleanup();
});

describe("F1: a retry after a Redis failure does not write a chunk twice", () => {
    test("Append: the retry adds the file lines once, next to the old line", async () => {
        await seedRecipe(gor, [{ component_item_id: btl, quantity: 2 }]);
        const importId = await queueImport([[GOR, FO, "1", "FALSE"], [GOR, BTL, "3", "TRUE"]], "append");
        const restore = failFirstGroupsWrite();
        try {
            await expect(runWorker(importId)).rejects.toThrow("redis unavailable");
        } finally {
            restore();
        }

        const result = await runWorker(importId);

        expect(await linesOf(gor)).toEqual([2, 1, 3]);
        const groups = result.groups.filter((group) => group.fg_sku === GOR);
        expect(groups).toHaveLength(1);
        expect(groups[0]?.row_count).toBe(2);
    });

    test("Replace: the retry keeps the file lines only", async () => {
        await seedRecipe(gor, [{ component_item_id: btl, quantity: 2 }, { component_item_id: btl, quantity: 5 }]);
        const importId = await queueImport([[GOR, FO, "1", "FALSE"], [GOR, BTL, "3", "TRUE"]], "replace");
        const restore = failFirstGroupsWrite();
        try {
            await expect(runWorker(importId)).rejects.toThrow("redis unavailable");
        } finally {
            restore();
        }

        await runWorker(importId);

        expect(await linesOf(gor)).toEqual([1, 3]);
    });

    test("the chunk writes one marker per FG group, in the same transaction as its lines", async () => {
        // A failed Redis write keeps the markers (a successful job deletes them, see import.markers.test.ts).
        const importId = await queueImport([[GOR, FO, "1", "FALSE"], [MYS, BTL, "2", "TRUE"]], "replace");
        const restore = failFirstGroupsWrite();
        try {
            await expect(runWorker(importId)).rejects.toThrow("redis unavailable");
        } finally {
            restore();
        }

        const markers = await prisma.productionRecipeImportGroup.findMany({ where: { import_id: importId }, orderBy: { fg_item_id: "asc" } });
        expect(markers.map((marker) => marker.fg_item_id).sort()).toEqual([gor, mys].sort());
        expect(await linesOf(mys)).toEqual([2]);
    });

    test("a marker of another import does not skip the group", async () => {
        await prisma.productionRecipeImportGroup.create({ data: { import_id: crypto.randomUUID(), fg_item_id: gor } });
        const importId = await queueImport([[GOR, FO, "1", "FALSE"]], "append");

        await runWorker(importId);

        expect(await linesOf(gor)).toEqual([1]);
    });
});
