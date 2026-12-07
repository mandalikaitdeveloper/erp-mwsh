import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import pg from "pg";
import prisma from "../../../../config/prisma.js";
import { PRODUCTION_RECIPE_GRAPH, takeDomainLock } from "../../../../lib/locks.js";
import { execute, preview } from "../../../../modules/application/production/recipe/import/import.service.js";
import { saveImportGroups } from "../../../../modules/application/production/recipe/import/import-result.service.js";
import { productionRecipeImportQueue } from "../../../../modules/application/production/recipe/import/queue/recipe-import.queue.js";
import { processProductionRecipeImportJob } from "../../../../modules/application/production/recipe/import/queue/recipe-import.worker.js";
import { holdLock, waitForLockWaiters } from "../../../fixtures/race.js";
import {
    PREFIX,
    WRITE_PERMS,
    cleanup,
    lineOf,
    mint,
    saveBody,
    saveRecipe,
    seedConvertedRm,
    seedFg,
    seedRecipe,
    seedRm,
    seedUnitConversion,
    setItem,
    storedLines,
} from "../recipe.fixture.js";

// The import worker (docs/modules/production/recipe/flow.md → Import, steps 2 to 4). Real Postgres and
// Redis. The test runs the service for the preview and the execute, then runs the processor on the
// stored job, as the worker does. Covers AC24, AC27, AC29, AC30, AC33–AC35, AC47, AC68, AB3, AB16, D09.

const ACTOR = "prd-import-worker@test.local";
const HEADERS = ["FG SKU", "RM SKU", "QUANTITY", "USE SIZE CALC"];
const GOR = `${PREFIX}GOR-30`;
const MYS = `${PREFIX}MYS-50`;
const TOK = `${PREFIX}TOK-10`;
const FO = `${PREFIX}FO-AAA`;
const BTL = `${PREFIX}BTL-30`;
const ATM = `${PREFIX}ATM-20`;

type Row = [string, string, string, string];
// The item ids of the base fixture. The keys name the SKUs above (GOR-30, MYS-50, TOK-10, FO-AAA, BTL-30, ATM-20).
type Ids = { gor: string; mys: string; tok: string; fo: string; btl: string; atm: string };

const csv = (rows: Row[]): Buffer => Buffer.from([HEADERS.join(","), ...rows.map((row) => row.join(","))].join("\r\n"));

// Preview and execute through the service. Returns the import id of the queued job.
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

// The processor the worker process runs. A second call is a retry of the same job.
async function runWorker(importId: string) {
    return processProductionRecipeImportJob({ data: await jobDataOf(importId), updateProgress: async () => undefined });
}

// Three FG items and three RM items of the recipe tests. Returns the item id by SKU.
async function seedBase(): Promise<Ids> {
    return {
        gor: (await seedFg(GOR)).id,
        mys: (await seedFg(MYS)).id,
        tok: (await seedFg(TOK)).id,
        fo: (await seedRm(FO)).id,
        btl: (await seedRm(BTL)).id,
        atm: (await seedRm(ATM)).id,
    };
}

const linesOf = async (itemId: string) =>
    (await storedLines(itemId)).map((line) => ({
        component_item_id: line.component_item_id,
        quantity: Number(line.quantity),
        use_size_calc: line.use_size_calc,
    }));

const describeRecipe = (itemId: string, description: string) =>
    prisma.productionRecipe.update({ where: { item_id: itemId }, data: { description } });

let writer: string;

beforeEach(async () => {
    await cleanup();
    await productionRecipeImportQueue.drain(true);
    writer = await mint(WRITE_PERMS);
});

afterEach(async () => {
    await productionRecipeImportQueue.drain(true);
    await cleanup();
});

describe("AC24, AC33: each valid group becomes one recipe, keyed by SKU", () => {
    test("AC24: a file of 3 valid groups creates 3 recipes and reports 3 created groups", async () => {
        const ids = await seedBase();
        const importId = await queueImport([
            [GOR, FO, "1", "FALSE"],
            [GOR, BTL, "2", "TRUE"],
            [MYS, ATM, "3", "TRUE"],
            [TOK, FO, "4", "FALSE"],
        ], "replace");

        const result = await runWorker(importId);

        expect(result.created).toBe(3);
        expect(result.rows_applied).toBe(4);
        const recipes = await prisma.productionRecipe.count({ where: { item_id: { in: [ids.gor, ids.mys, ids.tok] } } });
        expect(recipes).toBe(3);
    });

    test("AC33: each recipe holds the lines, quantities, and flags of its SKU in file order", async () => {
        const ids = await seedBase();
        const importId = await queueImport([
            [GOR, FO, "1", "FALSE"],
            [GOR, BTL, "2", "TRUE"],
            [MYS, ATM, "3", "TRUE"],
        ], "replace");

        await runWorker(importId);

        expect(await linesOf(ids.gor)).toEqual([
            { component_item_id: ids.fo, quantity: 1, use_size_calc: false },
            { component_item_id: ids.btl, quantity: 2, use_size_calc: true },
        ]);
        expect(await linesOf(ids.mys)).toEqual([{ component_item_id: ids.atm, quantity: 3, use_size_calc: true }]);
    });
});

describe("AC27, AC34: a bad group is skipped as a whole and the other groups apply", () => {
    test("AC27: a group with a bad quantity is skipped; the valid group MYS-50 is applied", async () => {
        const ids = await seedBase();
        const importId = await queueImport([
            [GOR, FO, "1", "FALSE"],
            [GOR, BTL, "1.5.5", "FALSE"],
            [MYS, ATM, "1", "FALSE"],
        ], "replace");

        const result = await runWorker(importId);

        expect(result.created).toBe(1);
        expect(result.skipped_fg).toBe(1);
        const gor = result.groups.find((group) => group.fg_sku === GOR);
        expect(gor?.outcome).toBe("skipped");
        expect(gor?.reasons.length).toBeGreaterThan(0);
        expect(await linesOf(ids.gor)).toEqual([]);
        expect(await linesOf(ids.mys)).toHaveLength(1);
    });

    test("AC34: an unknown component skips its group with a row error that names the SKU; no item is created", async () => {
        const ids = await seedBase();
        const missing = `${PREFIX}X-99`;
        const importId = await queueImport([
            [GOR, FO, "1", "FALSE"],
            [MYS, missing, "1", "FALSE"],
        ], "replace");

        const result = await runWorker(importId);

        expect(result.created).toBe(1);
        const mys = result.groups.find((group) => group.fg_sku === MYS);
        expect(mys?.outcome).toBe("skipped");
        expect(mys?.reasons.map((reason) => reason.message).join(" ")).toContain(missing);
        expect(await linesOf(ids.gor)).toHaveLength(1);
        expect(await linesOf(ids.mys)).toEqual([]);
        expect(await prisma.item.findFirst({ where: { sku: missing } })).toBeNull();
    });
});

describe("AC29, AC30, AC68: Replace and Append keep the description and bump the version", () => {
    test("AC29: Replace removes the old lines, keeps the description, and reports 'replaced'; an FG without lines reports 'created'", async () => {
        const ids = await seedBase();
        await seedRecipe(ids.gor, [{ component_item_id: ids.fo, quantity: 1 }, { component_item_id: ids.btl, quantity: 2 }]);
        await describeRecipe(ids.gor, "Lama");
        const importId = await queueImport([
            [GOR, ATM, "1", "TRUE"],
            [TOK, ATM, "2", "FALSE"],
        ], "replace");

        const result = await runWorker(importId);

        expect(result.replaced).toBe(1);
        expect(result.created).toBe(1);
        expect(await linesOf(ids.gor)).toEqual([{ component_item_id: ids.atm, quantity: 1, use_size_calc: true }]);
        expect((await prisma.productionRecipe.findUniqueOrThrow({ where: { item_id: ids.gor } })).description).toBe("Lama");
    });

    test("AC30: Append keeps the old lines in order, adds the file line last, and keeps the description", async () => {
        const ids = await seedBase();
        await seedRecipe(ids.gor, [{ component_item_id: ids.fo, quantity: 1 }, { component_item_id: ids.btl, quantity: 2 }]);
        await describeRecipe(ids.gor, "Lama");
        const importId = await queueImport([[GOR, ATM, "1", "TRUE"]], "append");

        const result = await runWorker(importId);

        expect(result.appended).toBe(1);
        expect((await linesOf(ids.gor)).map((line) => line.component_item_id)).toEqual([ids.fo, ids.btl, ids.atm]);
        expect((await prisma.productionRecipe.findUniqueOrThrow({ where: { item_id: ids.gor } })).description).toBe("Lama");
    });

    test("AC68: an import bumps the FG version without a check; a sheet with the old version answers 409 and changes nothing", async () => {
        const ids = await seedBase();
        await seedRecipe(ids.gor, [{ component_item_id: ids.fo, quantity: 1 }]);
        const before = (await prisma.item.findUniqueOrThrow({ where: { id: ids.gor } })).version;
        const importId = await queueImport([[GOR, BTL, "2", "FALSE"]], "replace");

        await runWorker(importId);

        const after = await prisma.item.findUniqueOrThrow({ where: { id: ids.gor } });
        expect(after.version).toBe(before + 1);
        const stale = await saveRecipe(writer, ids.gor, saveBody(before, [lineOf(ids.atm, 5)]));
        expect(stale.status).toBe(409);
        expect(((await stale.json()) as { code: string }).code).toBe("STALE_VERSION");
        expect((await linesOf(ids.gor)).map((line) => line.component_item_id)).toEqual([ids.btl]);
    });
});

describe("AC35, AC47: the own-item line of a bought FG", () => {
    test("AC35: the pair line is a warning; the other line applies, and KTB-GOR gets one line with the quantity and flag", async () => {
        const ktb = `${PREFIX}KTB-GOR`;
        const ka = `${PREFIX}KA-0.4MM`;
        const ktbId = (await seedFg(ktb)).id;
        await setItem(ktbId, { plan_purchase: true });
        const kaId = (await seedRm(ka)).id;
        const importId = await queueImport([
            [ktb, ktb, "1", "FALSE"],
            [ktb, ka, "0.006944", "TRUE"],
        ], "replace");

        const result = await runWorker(importId);

        expect(result.created).toBe(1);
        expect(await linesOf(ktbId)).toEqual([{ component_item_id: kaId, quantity: 0.006944, use_size_calc: true }]);
    });

    test("AC47: a group with only the pair line creates no recipe and counts as not created", async () => {
        const kem = `${PREFIX}KEM-GIF`;
        const kemId = (await seedFg(kem)).id;
        await setItem(kemId, { plan_purchase: true });
        const importId = await queueImport([[kem, kem, "1", "FALSE"]], "replace");

        const result = await runWorker(importId);

        expect(result.not_created_pair_only).toBe(1);
        expect(result.created).toBe(0);
        expect(await prisma.productionRecipe.count({ where: { item_id: kemId } })).toBe(0);
    });
});

describe("AB3: a retry skips the groups that are already done", () => {
    test("AB3: a second run of the same job writes nothing again, in Append mode too", async () => {
        const ids = await seedBase();
        await seedRecipe(ids.gor, [{ component_item_id: ids.btl, quantity: 2 }]);
        const version = (await prisma.item.findUniqueOrThrow({ where: { id: ids.gor } })).version;
        const importId = await queueImport([[GOR, FO, "1", "FALSE"], [MYS, ATM, "3", "TRUE"]], "append");

        const first = await runWorker(importId);
        const second = await runWorker(importId);

        expect(second).toEqual(first);
        expect(await linesOf(ids.gor)).toHaveLength(2);
        expect((await prisma.item.findUniqueOrThrow({ where: { id: ids.gor } })).version).toBe(version + 1);
    });

    test("AB3: a group in the stored result is skipped, the next group is applied", async () => {
        const ids = await seedBase();
        const importId = await queueImport([[GOR, FO, "1", "FALSE"], [MYS, ATM, "3", "TRUE"]], "replace");
        const data = await jobDataOf(importId);
        await saveImportGroups(data, [{ fg_sku: GOR, outcome: "created", row_count: 1, reasons: [], warnings: [] }]);

        const result = await runWorker(importId);

        expect(await linesOf(ids.gor)).toEqual([]);
        expect(await linesOf(ids.mys)).toHaveLength(1);
        expect(result.groups.filter((group) => group.fg_sku === GOR)).toHaveLength(1);
    });
});

describe("AB16: the worker checks the loop again at execute", () => {
    test("AB16: a save that closes the loop after the preview makes the worker skip the group, with the chain", async () => {
        const a = await seedFg(`${PREFIX}LOOP-A`);
        const b = await seedFg(`${PREFIX}LOOP-B`);
        await setItem(a.id, { plan_purchase: true });
        await setItem(b.id, { plan_purchase: true });
        const importId = await queueImport([[`${PREFIX}LOOP-A`, `${PREFIX}LOOP-B`, "1", "FALSE"]], "replace");
        // B now holds A; the file holds A → B, so the loop closes after the preview.
        const closing = await saveRecipe(writer, b.id, saveBody(b.version, [lineOf(a.id, 1)]));
        expect(closing.status).toBe(200);

        const result = await runWorker(importId);

        expect(result.skipped_fg).toBe(1);
        const reason = result.groups[0]?.reasons[0]?.message ?? "";
        expect(reason).toContain(`Resep berputar: ${PREFIX}LOOP-A → ${PREFIX}LOOP-B → ${PREFIX}LOOP-A`);
        expect(await linesOf(a.id)).toEqual([]);
    });

    // Both orders of the advisory lock: the worker waits first, or the save waits first. One of the two
    // checks must refuse the loop in either order, so the stored graph never holds both edges.
    const raceOf = async (order: "worker-first" | "save-first"): Promise<void> => {
        const a = await seedFg(`${PREFIX}LOOP-A`);
        const b = await seedFg(`${PREFIX}LOOP-B`);
        await setItem(a.id, { plan_purchase: true });
        await setItem(b.id, { plan_purchase: true });
        const importId = await queueImport([[`${PREFIX}LOOP-A`, `${PREFIX}LOOP-B`, "1", "FALSE"]], "replace");
        const held = await holdLock(async (tx) => {
            await takeDomainLock(tx, PRODUCTION_RECIPE_GRAPH);
        });

        const startSave = () => saveRecipe(writer, b.id, saveBody(b.version, [lineOf(a.id, 1)]));
        let workerRun!: ReturnType<typeof runWorker>;
        let save!: ReturnType<typeof startSave>;
        if (order === "worker-first") {
            workerRun = runWorker(importId);
            await waitForLockWaiters(1);
            save = startSave();
        } else {
            save = startSave();
            await waitForLockWaiters(1);
            workerRun = runWorker(importId);
        }
        await waitForLockWaiters(2);
        await held.release();
        const result = await workerRun;
        const response = await save;

        const aToB = await prisma.productionRecipeLine.count({ where: { recipe_item_id: a.id, component_item_id: b.id } });
        const bToA = await prisma.productionRecipeLine.count({ where: { recipe_item_id: b.id, component_item_id: a.id } });
        expect(aToB > 0 && bToA > 0).toBe(false);
        if (response.status === 200) {
            expect(result.skipped_fg).toBe(1);
            expect(aToB).toBe(0);
        } else {
            expect(response.status).toBe(400);
            expect(((await response.json()) as { code: string }).code).toBe("RECIPE_LOOP");
            expect(result.created).toBe(1);
            expect(aToB).toBe(1);
        }
    };

    test("AB16: the worker takes the lock first; the save is refused and no loop is stored", async () => {
        await raceOf("worker-first");
    });

    test("AB16: the save takes the lock first; the worker re-checks and skips the group, no loop is stored", async () => {
        await raceOf("save-first");
    });
});

describe("D09: one chunk sends the same number of SQL statements for 2 groups and for 150 groups", () => {
    test("D09: the processor sends the same statements for a small and a large chunk", async () => {
        await seedBase();
        const small = [`${PREFIX}D09-S1`, `${PREFIX}D09-S2`];
        const large = Array.from({ length: 150 }, (_, index) => `${PREFIX}D09-L${index}`);
        for (const sku of [...small, ...large]) await seedFg(sku);
        const smallId = await queueImport(small.flatMap((sku) => [[sku, FO, "1", "FALSE"], [sku, BTL, "2", "TRUE"]] as Row[]), "replace");
        const largeId = await queueImport(large.flatMap((sku) => [[sku, FO, "1", "FALSE"], [sku, BTL, "2", "TRUE"]] as Row[]), "replace");

        // Every statement of the adapter goes through the driver's Client.query (the pool calls it too).
        const statements = spyOn(pg.Client.prototype, "query");
        try {
            await runWorker(smallId);
            const smallCount = statements.mock.calls.length;
            statements.mockClear();

            await runWorker(largeId);
            const largeCount = statements.mock.calls.length;

            expect(smallCount).toBeGreaterThan(0);
            expect(largeCount).toBe(smallCount);
        } finally {
            statements.mockRestore();
        }
    });
});

describe("AC100, AC102, BR45: the worker writes the unit and checks it again under the locks", () => {
    const KTP_GOR = `${PREFIX}KTP-GOR`;
    const KA = `${PREFIX}KA-0.6MM`;
    const KTP_NAME = `${PREFIX}PCS KTP`;

    type UnitRow = [string, string, string, string, string];
    const unitCsv = (rows: UnitRow[]): Buffer =>
        Buffer.from([[...HEADERS, "UNIT"].join(","), ...rows.map((row) => row.join(","))].join("\r\n"));

    async function queueUnitImport(rows: UnitRow[], mode: "replace" | "append"): Promise<string> {
        const saved = await preview(unitCsv(rows), ACTOR);
        await execute(saved.import_id, ACTOR, mode);
        return saved.import_id;
    }

    async function seedUnitFixture() {
        const conversion = await seedUnitConversion();
        const ka = await seedConvertedRm(KA, conversion);
        const ktpGor = await seedFg(KTP_GOR);
        const gor = await seedFg(GOR);
        const fo = await seedRm(FO);
        return { conversion, ka, ktpGor, gor, fo };
    }

    const unitsOf = async (itemId: string) => (await storedLines(itemId)).map((line) => line.unit_id);

    test("AC100: the worker writes the resolved unit_id; an empty cell and the item unit store null", async () => {
        const { conversion, ka, ktpGor, gor } = await seedUnitFixture();
        const importId = await queueUnitImport([
            [KTP_GOR, KA, "1", "FALSE", KTP_NAME.toLowerCase()],
            [KTP_GOR, KA, "2", "FALSE", ""],
            [KTP_GOR, KA, "3", "FALSE", `${PREFIX}KG`],
            [GOR, FO, "4", "TRUE", ""],
        ], "replace");

        const result = await runWorker(importId);

        expect(result.created).toBe(2);
        expect(await unitsOf(ktpGor.id)).toEqual([conversion.ktp, null, null]);
        expect((await linesOf(ktpGor.id)).map((line) => [line.component_item_id, line.quantity])).toEqual([[ka.id, 1], [ka.id, 2], [ka.id, 3]]);
        expect(await unitsOf(gor.id)).toEqual([null]);
    });

    test("AC102: the conversion is cleared after the preview, so the worker skips the group with a row error and writes nothing", async () => {
        const { ka, ktpGor, gor } = await seedUnitFixture();
        const importId = await queueUnitImport([
            [KTP_GOR, KA, "1", "FALSE", KTP_NAME],
            [GOR, FO, "1", "FALSE", ""],
        ], "replace");
        await prisma.item.update({ where: { id: ka.id }, data: { unit_conversion_id: null } });

        const result = await runWorker(importId);

        const skipped = result.groups.find((group) => group.fg_sku === KTP_GOR);
        expect(skipped?.outcome).toBe("skipped");
        expect(skipped?.reasons).toEqual([{ row_number: 2, message: `Satuan tidak ada di konversi ${KA}` }]);
        expect(result.created).toBe(1);
        expect(await storedLines(ktpGor.id)).toEqual([]);
        expect(await linesOf(gor.id)).toHaveLength(1);
    });

    test("AC102: a unit removed from the conversion levels after the preview skips the group", async () => {
        const { conversion, ktpGor } = await seedUnitFixture();
        const importId = await queueUnitImport([[KTP_GOR, KA, "1", "FALSE", KTP_NAME]], "replace");
        await prisma.unitConversionLevel.deleteMany({ where: { conversion_id: conversion.conversion_id, child_unit_id: conversion.ktp } });

        const result = await runWorker(importId);

        expect(result.skipped_fg).toBe(1);
        expect(result.groups[0]?.reasons[0]?.message).toBe(`Satuan tidak ada di konversi ${KA}`);
        expect(await storedLines(ktpGor.id)).toEqual([]);
    });

    test("D14: the worker waits for a conversion row held by an editor, then reads the committed levels and writes", async () => {
        const { conversion, ktpGor } = await seedUnitFixture();
        const importId = await queueUnitImport([[KTP_GOR, KA, "1", "FALSE", KTP_NAME]], "replace");
        const held = await holdLock(async (tx) => {
            await tx.$queryRaw`SELECT id FROM unit_conversions WHERE id = ${conversion.conversion_id} FOR UPDATE`;
        });

        const run = runWorker(importId);
        await waitForLockWaiters(1);
        await held.release();
        const result = await run;

        expect(result.created).toBe(1);
        expect(await unitsOf(ktpGor.id)).toEqual([conversion.ktp]);
    });
});
