import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { UnrecoverableError, type Job } from "bullmq";
import prisma from "../../../../config/prisma.js";
import { redisClient } from "../../../../config/redis.js";
import { ImportCacheService } from "../../../../lib/utils/import.cache.js";
import {
    createIssuanceImportStatus,
    ISSUANCE_IMPORT_PREVIEW_PREFIX,
    ISSUANCE_IMPORT_STATUS_PREFIX,
    readIssuanceImportStatus,
    writeIssuanceImportStatus,
} from "../../../../modules/application/item/issuance/import/import-status.shared.js";
import {
    ItemIssuanceImportJobPayloadSchema,
    type ItemIssuanceImportCache,
    type ItemIssuanceImportCachedEntry,
    type ItemIssuanceImportJobPayload,
    type ResponseItemIssuanceImportStatusDTO,
} from "../../../../modules/application/item/issuance/import/import.schema.js";
import { enqueueItemIssuanceImport, itemIssuanceImportQueue } from "../../../../modules/application/item/issuance/import/queue/issuance-import.queue.js";
import {
    createItemIssuanceImportWorker,
    processItemIssuanceImportJob,
    recordItemIssuanceImportFailure,
} from "../../../../modules/application/item/issuance/import/queue/issuance-import.worker.js";
import { createItem } from "../../../../modules/application/item/shared/item.shared.js";
import { restoreForecastSetting, snapshotForecastSetting, type ForecastSettingSnapshot } from "../../../forecast/rm/forecast-setting.snapshot.js";
import { hold, lockWaiters, setFgForecastActive, waitUntil } from "../issuance-mode.fixture.js";

// T9: the item issuance import worker (BR3, AC9, AB2; flow.md → RM import worker; N3, J01, J02, J03, D14, E04).
// An RM job runs every batch in ONE transaction behind the mode gate: all entries or none. An FG job keeps
// one transaction per batch of 500. A mode rejection is final at the first attempt and carries `failed_code`.

const PREFIX = "IIW-";
const ACTOR = "item-iss-worker@test.local";
const UNIT = `${PREFIX}PCS`;
const CATEGORY = `${PREFIX}Cat`;
const SIZE = 9972;
const PERIOD = { year: 2026, month: 10 };
const CHANNEL = `${PREFIX}CH`;
// numeric(18,2) holds at most 16 integer digits: this quantity makes the INSERT of its batch fail.
const OVERFLOW_QTY = 1e17;
const MODE_REASON = "Import dibatalkan: RM Issuance nonaktif karena FG Forecast aktif.";
const GENERIC_REASON = "Import gagal diproses. Hubungi admin jika masalah berlanjut.";

type Type = "FG" | "RM";
const importIds = new Set<string>();

const jobOf = (importId: string, type: Type) => ({ data: { import_id: importId, type, actorEmail: ACTOR } });

async function cleanup(): Promise<void> {
    await prisma.itemIssuance.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    // S8 BR6: the forecast parameter row of an FG item holds a Restrict key, so it goes before its item.
    await prisma.finishGoodForecastParam.deleteMany({ where: { item: { sku: { startsWith: PREFIX } } } });
    await prisma.item.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.itemCategory.deleteMany({ where: { name: { startsWith: PREFIX } } });
    await prisma.unit.deleteMany({ where: { name: UNIT } });
    await prisma.finishGoodSize.deleteMany({ where: { size: SIZE } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: PREFIX } } });
    for (const importId of importIds) {
        await ImportCacheService.remove(ISSUANCE_IMPORT_PREVIEW_PREFIX, importId);
        await redisClient.del(`item-issuance-import:status:${importId}`, `item-issuance-import:${importId}`);
        await (await itemIssuanceImportQueue.getJob(importId))?.remove();
    }
    importIds.clear();
}

// The settings row is a singleton: save it, restore it after (L361).
let settingBefore: ForecastSettingSnapshot | undefined;
beforeAll(async () => { settingBefore = await snapshotForecastSetting(); });
beforeEach(async () => {
    await cleanup();
    await setFgForecastActive(false);
    await prisma.issuanceChannel.create({ data: { code: CHANNEL, name: CHANNEL, created_by: ACTOR } });
});
afterEach(cleanup);
afterAll(async () => {
    await cleanup();
    if (settingBefore !== undefined) await restoreForecastSetting(settingBefore);
});

// `count` items of the type with SKUs `${PREFIX}${type}-0000` and up; one createItem makes the category, unit, and size.
async function seedItems(type: Type, count: number): Promise<string[]> {
    const first = type === "FG"
        ? await createItem({ type: "FG", data: { sku: `${PREFIX}${type}-0000`, name: `${PREFIX}Parfum`, category: CATEGORY, unit: UNIT, size: SIZE, gender: "UNISEX" } }, "seed@test.local")
        : await createItem({ type: "RM", data: { sku: `${PREFIX}${type}-0000`, name: `${PREFIX}Botol`, category: CATEGORY, unit: UNIT, is_others: false } }, "seed@test.local");
    const row = await prisma.item.findUniqueOrThrow({ where: { id: first.id } });
    await prisma.item.createMany({
        data: Array.from({ length: count - 1 }, (_, index) => ({
            sku: `${PREFIX}${type}-${String(index + 1).padStart(4, "0")}`, type, name: `${PREFIX}Bulk`,
            category_id: row.category_id, unit_id: row.unit_id, size_id: row.size_id, gender: row.gender,
        })),
    });
    const items = await prisma.item.findMany({ where: { sku: { startsWith: `${PREFIX}${type}-` } }, select: { id: true, sku: true }, orderBy: { sku: "asc" } });
    return items.map((item) => item.id);
}

// The preview cache and a queued status, as execute leaves them. `qtys[index]` is the quantity of item `index`.
async function queueImport(type: Type, itemIds: string[], qtys: number[]): Promise<ItemIssuanceImportJobPayload> {
    const importId = crypto.randomUUID();
    importIds.add(importId);
    const entries: ItemIssuanceImportCachedEntry[] = itemIds.map((itemId, index) => ({
        source_row: index + 2, sku: `${PREFIX}${type}-${String(index).padStart(4, "0")}`, item_id: itemId,
        channel_code: CHANNEL, qty: qtys[index]!, result: "write", errors: [],
    }));
    const cache: ItemIssuanceImportCache = {
        type, import_id: importId, mode: "single", ...PERIOD, channel_code: CHANNEL, channels: [{ code: CHANNEL, name: CHANNEL }],
        source_rows: entries.length, empty_cells: 0, entries,
    };
    await ImportCacheService.save(ISSUANCE_IMPORT_PREVIEW_PREFIX, importId, cache, ACTOR, 3_600);
    const status: ResponseItemIssuanceImportStatusDTO = {
        import_id: importId, state: "queued", total: entries.length, processed: 0, written: 0, unchanged: 0,
        skipped_locked: 0, failed: 0, warnings: [], failed_reason: null,
    };
    await createIssuanceImportStatus(importId, ACTOR, { type, status });
    return ItemIssuanceImportJobPayloadSchema.parse({ import_id: importId, type, actorEmail: ACTOR });
}

const rowCount = () => prisma.itemIssuance.count({ where: { item: { sku: { startsWith: PREFIX } } } });
const statusOf = async (importId: string) => (await readIssuanceImportStatus(importId, ACTOR))!.status;
const failureOf = (run: Promise<unknown>): Promise<unknown> => run.then(() => null, (error: unknown) => error);

describe("AC9: an RM job queued while inactive, active before the worker runs (BR3)", () => {
    test("the process function fails with an UnrecoverableError and writes no row", async () => {
        const payload = await queueImport("RM", await seedItems("RM", 3), [1, 2, 3]);
        await setFgForecastActive(true);

        const error = await failureOf(processItemIssuanceImportJob(jobOf(payload.import_id, "RM")));

        expect(error).toBeInstanceOf(UnrecoverableError);
        expect((error as Error).message).toBe("RM_ISSUANCE_DISABLED");
        expect(await rowCount()).toBe(0);
    });

    test("the mode reason wins over a missing preview cache", async () => {
        const payload = await queueImport("RM", await seedItems("RM", 1), [1]);
        await ImportCacheService.remove(ISSUANCE_IMPORT_PREVIEW_PREFIX, payload.import_id);
        await setFgForecastActive(true);

        const error = await failureOf(processItemIssuanceImportJob(jobOf(payload.import_id, "RM")));

        expect(error).toBeInstanceOf(UnrecoverableError);
        expect((error as Error).message).toBe("RM_ISSUANCE_DISABLED");
    });

    test("a real worker runs the job once: failed with failed_code and the mode reason, no retry, no row", async () => {
        const payload = await queueImport("RM", await seedItems("RM", 3), [1, 2, 3]);
        await setFgForecastActive(true);
        const worker = createItemIssuanceImportWorker();
        try {
            await enqueueItemIssuanceImport(payload);
            await waitUntil(async () => (await statusOf(payload.import_id)).state === "failed", 500);
            const job = (await itemIssuanceImportQueue.getJob(payload.import_id))!;

            expect(await statusOf(payload.import_id)).toMatchObject({ state: "failed", failed_code: "RM_ISSUANCE_DISABLED", failed_reason: MODE_REASON });
            expect(job.attemptsMade).toBe(1);
            expect(await job.isFailed()).toBe(true);
            expect(await rowCount()).toBe(0);
        } finally {
            await worker.close();
        }
    });

    test("an FG job is not affected by the mode", async () => {
        const payload = await queueImport("FG", await seedItems("FG", 3), [1, 2, 3]);
        await setFgForecastActive(true);

        const status = await processItemIssuanceImportJob(jobOf(payload.import_id, "FG"));

        expect(status).toMatchObject({ state: "completed", written: 3, failed: 0 });
        expect(await rowCount()).toBe(3);
    });
});

describe.each(["RM", "FG"] as const)("%s job: batches of 500 with a failing second batch", (type) => {
    // 501 entries: batch 1 has 500 good entries, batch 2 has one entry that overflows numeric(18,2).
    const setup = async () => {
        const ids = await seedItems(type, 501);
        return queueImport(type, ids, ids.map((_, index) => (index === 500 ? OVERFLOW_QTY : index + 1)));
    };

    if (type === "RM") {
        test("all or nothing: the failed second batch leaves no row of the first batch", async () => {
            const payload = await setup();

            const error = await failureOf(processItemIssuanceImportJob(jobOf(payload.import_id, type)));

            expect(error).toBeInstanceOf(Error);
            expect(error).not.toBeInstanceOf(UnrecoverableError);
            expect(await rowCount()).toBe(0);
        });

        test("a retry of the failed job starts from zero and writes everything once the cause is gone", async () => {
            const payload = await setup();
            await failureOf(processItemIssuanceImportJob(jobOf(payload.import_id, type)));
            const cache = (await ImportCacheService.get<ItemIssuanceImportCache>(ISSUANCE_IMPORT_PREVIEW_PREFIX, payload.import_id, ACTOR))!;
            cache.entries[500]!.qty = 7;
            await ImportCacheService.save(ISSUANCE_IMPORT_PREVIEW_PREFIX, payload.import_id, cache, ACTOR, 3_600);

            const status = await processItemIssuanceImportJob(jobOf(payload.import_id, type));

            expect(status).toMatchObject({ state: "completed", total: 501, processed: 501, written: 501, failed: 0 });
            expect(await rowCount()).toBe(501);
        });
    } else {
        test("per-batch commits: the first batch stays, the failed batch is counted, the job completes", async () => {
            const payload = await setup();

            const status = await processItemIssuanceImportJob(jobOf(payload.import_id, type));

            expect(status).toMatchObject({ state: "completed", total: 501, processed: 501, written: 500, failed: 1 });
            expect(status.warnings).toHaveLength(1);
            expect(await rowCount()).toBe(500);
        });
    }
});

describe("RM job: counts and status during the run", () => {
    test("a completed RM job writes the counts after the commit and keeps failed_code null", async () => {
        const ids = await seedItems("RM", 3);
        const payload = await queueImport("RM", ids, [1, 2, 0]);

        const status = await processItemIssuanceImportJob(jobOf(payload.import_id, "RM"));

        expect(status).toMatchObject({ state: "completed", total: 3, processed: 3, written: 2, unchanged: 1, failed: 0, failed_code: null });
        expect(await statusOf(payload.import_id)).toMatchObject({ state: "completed", written: 2, unchanged: 1, failed_code: null });
    });

    test("the status shows only `processed` while the transaction runs, never a written count", async () => {
        const ids = await seedItems("RM", 501);
        const payload = await queueImport("RM", ids, ids.map((_, index) => index + 1));
        // Chunk 2 waits on the item of entry 500; chunk 1 is done in the open transaction by then.
        const holder = await hold((tx) => tx.$queryRaw`SELECT id FROM items WHERE id = ${ids[500]!} FOR UPDATE`);
        const run = processItemIssuanceImportJob(jobOf(payload.import_id, "RM"));
        let during: ResponseItemIssuanceImportStatusDTO | undefined;
        try {
            await waitUntil(async () => (await lockWaiters()) >= 1);
            await waitUntil(async () => (await statusOf(payload.import_id)).processed >= 500);
            during = await statusOf(payload.import_id);
        } finally {
            await holder.release();
        }
        await run;

        expect(during).toMatchObject({ state: "running", processed: 500, written: 0, unchanged: 0, skipped_locked: 0, failed: 0 });
        expect(await statusOf(payload.import_id)).toMatchObject({ state: "completed", processed: 501, written: 501 });
    });
});

describe("RM job: progress writes inside the transaction (L1, D14)", () => {
    // Counts the `running` status writes with progress: the writes of the open transaction. The first write (processed 0)
    // and the `completed` write are outside it. 10,001 entries = 21 batches of 500.
    const progressWrites = async (type: Type, count: number) => {
        const ids = await seedItems(type, count);
        const payload = await queueImport(type, ids, ids.map((_, index) => index + 1));
        const saved = ImportCacheService.save;
        // The FG worker mutates one status object: copy it at call time.
        const written: ResponseItemIssuanceImportStatusDTO[] = [];
        const spy = spyOn(ImportCacheService, "save").mockImplementation((...args: Parameters<typeof saved>) => {
            if (args[0] === ISSUANCE_IMPORT_STATUS_PREFIX) {
                written.push(structuredClone((args[2] as { status: ResponseItemIssuanceImportStatusDTO }).status));
            }
            return saved.apply(ImportCacheService, args);
        });
        try {
            const result = await processItemIssuanceImportJob(jobOf(payload.import_id, type));
            const writes = written.filter((status) => status.state === "running" && status.processed > 0);
            return { result, writes, payload };
        } finally {
            spy.mockRestore();
        }
    };

    test("an RM job of 21 batches writes the running status at most ceil(21 / 10) times, never for the last batch, and ends with the right counts", async () => {
        const { result, writes, payload } = await progressWrites("RM", 10_001);

        expect(writes.length).toBeGreaterThan(0);
        expect(writes.length).toBeLessThanOrEqual(Math.ceil(21 / 10));
        expect(writes.every((status) => status.processed < 10_001)).toBe(true);
        expect(result).toMatchObject({ state: "completed", total: 10_001, processed: 10_001, written: 10_001, failed: 0 });
        expect(await statusOf(payload.import_id)).toMatchObject({ state: "completed", processed: 10_001, written: 10_001, failed: 0 });
        expect(await rowCount()).toBe(10_001);
    });

    test("an FG job keeps its status write on every batch", async () => {
        const { writes } = await progressWrites("FG", 1_501);

        expect(writes.map((status) => status.processed)).toEqual([500, 1_000, 1_500, 1_501]);
    });
});

describe("AB2: a settings save during an RM job waits for the commit (D12, L356)", () => {
    test("the save waits until the import commits, and then every row is written", async () => {
        const ids = await seedItems("RM", 501);
        const payload = await queueImport("RM", ids, ids.map((_, index) => index + 1));
        // The job runs batch 1 in its transaction, then waits on the item of entry 500, so the gate lock is held.
        const holder = await hold((tx) => tx.$queryRaw`SELECT id FROM items WHERE id = ${ids[500]!} FOR UPDATE`);
        const run = processItemIssuanceImportJob(jobOf(payload.import_id, "RM"));
        const setting = { done: false };
        let settingWrite: Promise<unknown> | undefined;
        try {
            await waitUntil(async () => (await lockWaiters()) >= 1);
            settingWrite = setFgForecastActive(true).then(() => { setting.done = true; });
            await waitUntil(async () => (await lockWaiters()) >= 2);
            expect(setting.done).toBe(false);
        } finally {
            await holder.release();
        }

        const status = await run;
        await settingWrite;

        expect(status).toMatchObject({ state: "completed", written: 501 });
        expect(setting.done).toBe(true);
        expect(await rowCount()).toBe(501);
        expect((await prisma.forecastSetting.findUniqueOrThrow({ where: { id: 1 } })).fg_forecast_active).toBe(true);
    });

    test("a save that commits first: the job sees active at its gate, writes nothing, and fails once", async () => {
        const ids = await seedItems("RM", 501);
        const payload = await queueImport("RM", ids, ids.map((_, index) => index + 1));
        // An open transaction holds the settings row; the job's plain pre-check still reads the old value, then the gate waits.
        const holder = await hold((tx) => tx.$executeRaw`UPDATE forecast_settings SET fg_forecast_active = true WHERE id = 1`);
        const run = failureOf(processItemIssuanceImportJob(jobOf(payload.import_id, "RM")));
        try {
            await waitUntil(async () => (await lockWaiters()) >= 1);
        } finally {
            await holder.release();
        }

        const error = await run;

        expect(error).toBeInstanceOf(UnrecoverableError);
        expect((error as Error).message).toBe("RM_ISSUANCE_DISABLED");
        expect(await rowCount()).toBe(0);
    });
});

describe("the final failure writes failed_code (BR3, J05, E04)", () => {
    const failedJob = (payload: ItemIssuanceImportJobPayload, attemptsMade: number) =>
        ({ data: payload, attemptsMade, opts: { attempts: 3 }, failedReason: "" }) as Pick<Job<ItemIssuanceImportJobPayload>, "data" | "attemptsMade" | "opts" | "failedReason">;

    test("a mode rejection is final at the first attempt: state failed, failed_code, the mode reason", async () => {
        const payload = await queueImport("RM", await seedItems("RM", 1), [1]);

        await recordItemIssuanceImportFailure(failedJob(payload, 1), new UnrecoverableError("RM_ISSUANCE_DISABLED"));

        expect(await statusOf(payload.import_id)).toMatchObject({ state: "failed", failed_code: "RM_ISSUANCE_DISABLED", failed_reason: MODE_REASON });
    });

    test("a failure that is not a mode rejection writes failed_code null and the generic reason after the last attempt", async () => {
        const payload = await queueImport("RM", await seedItems("RM", 1), [1]);

        await recordItemIssuanceImportFailure(failedJob(payload, 3), new Error("numeric field overflow: raw detail"));

        const status = await statusOf(payload.import_id);
        expect(status).toMatchObject({ state: "failed", failed_code: null, failed_reason: GENERIC_REASON });
        expect(JSON.stringify(status)).not.toContain("overflow");
    });

    test("a failed RM job shows no partial counts: processed and the counters are 0", async () => {
        const payload = await queueImport("RM", await seedItems("RM", 1), [1]);
        const stored = (await readIssuanceImportStatus(payload.import_id, ACTOR))!;
        await writeIssuanceImportStatus(payload.import_id, ACTOR, { ...stored, status: { ...stored.status, state: "running", processed: 500 } });

        await recordItemIssuanceImportFailure(failedJob(payload, 3), new Error("batch 2 failed"));

        expect(await statusOf(payload.import_id)).toMatchObject({ state: "failed", processed: 0, written: 0, unchanged: 0, skipped_locked: 0, failed: 0, failed_code: null });
    });

    test("a failure before the last attempt changes nothing: BullMQ retries", async () => {
        const payload = await queueImport("RM", await seedItems("RM", 1), [1]);

        await recordItemIssuanceImportFailure(failedJob(payload, 1), new Error("transient"));

        expect(await statusOf(payload.import_id)).toMatchObject({ state: "queued", failed_reason: null, failed_code: null });
    });

    test("a FG job failure writes failed_code null", async () => {
        const payload = await queueImport("FG", await seedItems("FG", 1), [1]);

        await recordItemIssuanceImportFailure(failedJob(payload, 3), new Error("boom"));

        expect(await statusOf(payload.import_id)).toMatchObject({ state: "failed", failed_code: null, failed_reason: GENERIC_REASON });
    });
});

describe("the status read (BR3, api.md → Import status)", () => {
    test("a status stored before the release has no failed_code and reads as null", async () => {
        const payload = await queueImport("RM", await seedItems("RM", 1), [1]);
        const key = `item-issuance-import:status:${payload.import_id}`;
        const envelope = JSON.parse((await redisClient.get(key))!) as { owner: string; data: { type: string; status: Record<string, unknown> } };
        delete envelope.data.status.failed_code;
        await redisClient.set(key, JSON.stringify(envelope), "EX", 3_600);

        expect(await statusOf(payload.import_id)).toMatchObject({ state: "queued", failed_code: null });
    });
});
