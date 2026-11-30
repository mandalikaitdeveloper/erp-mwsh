import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { UnrecoverableError } from "bullmq";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import prisma from "../../../../../config/prisma.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import { processRMIssuanceImportJob } from "../../../../../modules/application/inventory/issuance/rm/import/queue/issuance-import.worker.js";
import { hold, lockWaiters, period, seedRegularRms, setFgForecastActive, waitUntil } from "../rm-issuance.fixture.js";

const ACTOR = "rm-issuance-worker@test.local";
const PREFIX = "rm:issuance:import";
const BULK_ROWS = 1200;
const importIds = new Set<string>();

const cleanup = async () => {
    await prisma.rMIssuance.deleteMany({ where: { created_by: ACTOR } });
    await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: "rm-iss-worker-" } } });
    await prisma.unit.deleteMany({ where: { slug: { startsWith: "rm-iss-worker-uom-" } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: "RM_ISS_WORKER_" } } });
    for (const importId of importIds) await ImportCacheService.remove(PREFIX, importId);
    importIds.clear();
};

beforeEach(async () => {
    await cleanup();
    // Default for this file: FG Forecast inactive, so the worker accepts writes (BR2).
    await setFgForecastActive(false);
});

afterEach(async () => {
    await cleanup();
    await setFgForecastActive(true);
});

const target = period(-1);

const newImportId = () => {
    const importId = crypto.randomUUID();
    importIds.add(importId);
    return importId;
};

const createChannel = (code: string) =>
    prisma.issuanceChannel.create({ data: { code, name: code, created_by: ACTOR } });

const createRm = (suffix: string, isOthers: boolean) =>
    prisma.rawMaterial.create({
        data: {
            slug: `rm-iss-worker-${suffix}`, barcode: `RM-ISS-WORKER-${suffix.toUpperCase()}`, name: `RM Iss Worker ${suffix}`,
            is_others: isOthers, unit: { create: { slug: `rm-iss-worker-uom-${suffix}`, name: "KG" } }, updated_by: ACTOR,
        },
    });

async function saveCache(importId: string, rows: Array<{ barcode: string; qty: number }>) {
    await ImportCacheService.save(PREFIX, importId, {
        import_id: importId, total: rows.length, valid: rows.length, invalid: 0, created_at: Date.now(),
        rows: rows.map((row) => ({ ...row, errors: [] as string[] })),
    }, ACTOR);
}

const jobFor = (importId: string, channelCode: string, year: number, month: number) => ({
    data: { import_id: importId, actorEmail: ACTOR, year, month, channel_code: channelCode },
    updateProgress: async () => undefined,
});

const failureOf = (run: Promise<unknown>): Promise<unknown> => run.then(() => null, (error: unknown) => error);

describe("RM issuance import worker period rule", () => {
    test("fails a job for the current month before any write", async () => {
        const importId = crypto.randomUUID();
        importIds.add(importId);
        await prisma.rawMaterial.create({
            data: {
                slug: "rm-iss-worker-open", barcode: "RM-ISS-WORKER-OPEN", name: "RM Iss Worker Open", is_others: true,
                unit: { create: { slug: "rm-iss-worker-uom-open", name: "KG" } }, updated_by: ACTOR,
            },
        });
        await prisma.issuanceChannel.create({ data: { code: "RM_ISS_WORKER_OPEN", name: "RM Iss Worker Open", created_by: ACTOR } });
        await ImportCacheService.save(PREFIX, importId, {
            import_id: importId, total: 1, valid: 1, invalid: 0, created_at: Date.now(),
            rows: [{ barcode: "RM-ISS-WORKER-OPEN", qty: 5, errors: [] }],
        }, ACTOR);
        const latest = latestClosedPeriod();
        const current = latest.month === 12 ? { year: latest.year + 1, month: 1 } : { year: latest.year, month: latest.month + 1 };

        await expect(processRMIssuanceImportJob({
            data: { import_id: importId, actorEmail: ACTOR, ...current, channel_code: "RM_ISS_WORKER_OPEN" },
            updateProgress: async () => undefined,
        })).rejects.toMatchObject({ statusCode: 400, code: "PERIOD_NOT_CLOSED" });

        expect(await prisma.rMIssuance.count({ where: { created_by: ACTOR } })).toBe(0);
    });
});

describe("RM issuance import worker mode gate (BR2, BR3, N3)", () => {
    test("writes a regular RM with is_others false while FG Forecast is inactive (AC4)", async () => {
        await createRm("reg", false);
        await createChannel("RM_ISS_WORKER_REG");
        const importId = newImportId();
        await saveCache(importId, [{ barcode: "RM-ISS-WORKER-REG", qty: 50 }]);

        const result = await processRMIssuanceImportJob(jobFor(importId, "RM_ISS_WORKER_REG", target.year, target.month));

        expect(result.applied).toBe(1);
        const row = await prisma.rMIssuance.findFirstOrThrow({ where: { created_by: ACTOR, year: target.year, month: target.month } });
        expect(Number(row.qty)).toBe(50);
    });

    test("fails with RM_ISSUANCE_DISABLED and writes no row when FG Forecast turns active before the worker runs (AC10)", async () => {
        await createRm("ten", false);
        await createChannel("RM_ISS_WORKER_TEN");
        const importId = newImportId();
        await saveCache(importId, [{ barcode: "RM-ISS-WORKER-TEN", qty: 5 }]);
        await setFgForecastActive(true);

        const error = await failureOf(processRMIssuanceImportJob(jobFor(importId, "RM_ISS_WORKER_TEN", target.year, target.month)));

        expect(error).toBeInstanceOf(UnrecoverableError);
        expect((error as Error).message).toBe("RM_ISSUANCE_DISABLED");
        expect(await prisma.rMIssuance.count({ where: { created_by: ACTOR } })).toBe(0);
    });

    test("a missing cache still fails with RM_ISSUANCE_DISABLED while FG Forecast is active (mode reason wins)", async () => {
        await createChannel("RM_ISS_WORKER_NOCACHE");
        await setFgForecastActive(true);

        const error = await failureOf(processRMIssuanceImportJob(jobFor(newImportId(), "RM_ISS_WORKER_NOCACHE", target.year, target.month)));

        expect(error).toBeInstanceOf(UnrecoverableError);
        expect((error as Error).message).toBe("RM_ISSUANCE_DISABLED");
    });

    test("fails with RM_ISSUANCE_DISABLED, not an empty success, when every preview row was deleted and the mode is active", async () => {
        const rm = await createRm("gone", false);
        await createChannel("RM_ISS_WORKER_GONE");
        const importId = newImportId();
        await saveCache(importId, [{ barcode: "RM-ISS-WORKER-GONE", qty: 5 }]);
        await prisma.rawMaterial.update({ where: { id: rm.id }, data: { deleted_at: new Date() } });
        await setFgForecastActive(true);

        const error = await failureOf(processRMIssuanceImportJob(jobFor(importId, "RM_ISS_WORKER_GONE", target.year, target.month)));

        expect(error).toBeInstanceOf(UnrecoverableError);
        expect((error as Error).message).toBe("RM_ISSUANCE_DISABLED");
        expect(await prisma.rMIssuance.count({ where: { created_by: ACTOR } })).toBe(0);
    });

    test("a settings save waits until a running import commits, and then 2026-09 has every row (AC37, AB3)", async () => {
        const rmIds = await seedRegularRms({
            slugPrefix: "rm-iss-worker-bulk", barcodePrefix: "RM-ISS-WORKER-BULK", unitSlug: "rm-iss-worker-uom-bulk",
            actorEmail: ACTOR, count: BULK_ROWS,
        });
        const channel = await createChannel("RM_ISS_WORKER_HELD");
        const importId = newImportId();
        await saveCache(importId, rmIds.map((_, index) => ({ barcode: `RM-ISS-WORKER-BULK-${index}`, qty: 1 })));
        // The import writes chunk 1 (rows 0-499), then waits on the RM of row 500, which starts chunk 2.
        const holder = await hold((tx) => tx.$queryRaw`SELECT id FROM raw_materials WHERE id = ${rmIds[500]!} FOR UPDATE`);
        const run = processRMIssuanceImportJob(jobFor(importId, channel.code, target.year, target.month));
        const setting = { done: false };
        let settingWrite: Promise<unknown> | undefined;
        try {
            await waitUntil(async () => (await lockWaiters()) >= 1);
            settingWrite = setFgForecastActive(true).then(() => { setting.done = true; });
            await waitUntil(async () => (await lockWaiters()) >= 2);
        } finally {
            await holder.release();
        }

        const result = await run;
        await settingWrite;
        expect(result.applied).toBe(BULK_ROWS);
        expect(setting.done).toBe(true);
        expect(await prisma.rMIssuance.count({ where: { created_by: ACTOR, year: target.year, month: target.month } })).toBe(BULK_ROWS);
        expect((await prisma.forecastSetting.findUniqueOrThrow({ where: { id: 1 } })).fg_forecast_active).toBe(true);
    });
});
