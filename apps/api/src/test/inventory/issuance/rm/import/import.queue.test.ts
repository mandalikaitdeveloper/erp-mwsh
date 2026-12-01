import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../../config/prisma.js";
import { redisClient } from "../../../../../config/redis.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import * as importService from "../../../../../modules/application/inventory/issuance/rm/import/import.service.js";
import { rmIssuanceImportQueue } from "../../../../../modules/application/inventory/issuance/rm/import/queue/issuance-import.queue.js";
import { createRMIssuanceImportWorker } from "../../../../../modules/application/inventory/issuance/rm/import/queue/issuance-import.worker.js";
import { period, seedRegularRms, setFgForecastActive, waitUntil } from "../rm-issuance.fixture.js";

// Real BullMQ queue and worker on the test Redis (no queue mock in this file).
const ACTOR = "rm-issuance-import-queue@test.local";
const PREFIX = "rm:issuance:import";
const ROWS = 1200;
const CHUNK_THREE_ROW = 1100;
const target = period(-1);
const importIds: string[] = [];

const lockKey = (importId: string) => `${PREFIX}:lock:${importId}`;

async function cleanup() {
    await rmIssuanceImportQueue.obliterate({ force: true });
    for (const importId of importIds.splice(0)) await ImportCacheService.remove(PREFIX, importId);
    await prisma.rMIssuance.deleteMany({ where: { created_by: ACTOR } });
    await prisma.rawMaterial.deleteMany({ where: { slug: { startsWith: "rm-iss-queue-" } } });
    await prisma.unit.deleteMany({ where: { slug: { startsWith: "rm-iss-queue-uom-" } } });
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: "RM_ISS_QUEUE_" } } });
}

beforeEach(async () => {
    await cleanup();
    // Default for this file: FG Forecast inactive, so the queued import is accepted (BR2).
    await setFgForecastActive(false);
});

afterEach(async () => {
    await cleanup();
    await setFgForecastActive(true);
});

async function waitForState(importId: string, state: string, timeoutMs: number): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
        const job = await rmIssuanceImportQueue.getJob(importId);
        if (job && (await job.getState()) === state) return;
        await Bun.sleep(50);
    }
    throw new Error(`job ${importId} did not reach ${state}`);
}

const lockReleased = async (importId: string) => (await redisClient.exists(lockKey(importId))) === 0;

describe("RM issuance import queue: FG Forecast turns active before the worker runs (BR3)", () => {
    test("a queued import fails once with RM_ISSUANCE_DISABLED, releases the lock, and writes no row (AC36)", async () => {
        const rmIds = await seedRegularRms({
            slugPrefix: "rm-iss-queue-eligible", barcodePrefix: "RM-ISS-QUEUE-ELIG", unitSlug: "rm-iss-queue-uom-eligible",
            actorEmail: ACTOR, count: ROWS,
        });
        expect(rmIds).toHaveLength(ROWS);
        const channel = await prisma.issuanceChannel.create({ data: { code: "RM_ISS_QUEUE_A", name: "RM Iss Queue A", created_by: ACTOR } });
        const csv = ["BARCODE,QTY", ...Array.from({ length: ROWS }, (_, index) => `RM-ISS-QUEUE-ELIG-${index},1`)].join("\n");
        const preview = await importService.preview(Buffer.from(csv, "utf8"), ACTOR);
        importIds.push(preview.import_id);
        await importService.execute(preview.import_id, ACTOR, target.year, target.month, channel.code);

        await setFgForecastActive(true);
        const worker = createRMIssuanceImportWorker();
        try {
            await waitForState(preview.import_id, "failed", 15_000);
            const status = await importService.getStatus(preview.import_id, ACTOR);
            expect(status).toMatchObject({ state: "failed", failedReason: "RM_ISSUANCE_DISABLED", attemptsMade: 1 });
            await waitUntil(() => lockReleased(preview.import_id));
            expect(await prisma.rMIssuance.count({ where: { created_by: ACTOR } })).toBe(0);
        } finally {
            await worker.close();
        }
    });
});

describe("RM issuance import queue: a chunk fails on every attempt (AC37, AB3)", () => {
    test("after the final attempt, the import has no row and the lock is released", async () => {
        const rmIds = await seedRegularRms({
            slugPrefix: "rm-iss-queue-chunk", barcodePrefix: "RM-ISS-QUEUE-CHUNK", unitSlug: "rm-iss-queue-uom-chunk",
            actorEmail: ACTOR, count: ROWS,
        });
        expect(rmIds).toHaveLength(ROWS);
        const channel = await prisma.issuanceChannel.create({ data: { code: "RM_ISS_QUEUE_B", name: "RM Iss Queue B", created_by: ACTOR } });
        const importId = crypto.randomUUID();
        importIds.push(importId);
        // A qty above NUMERIC(18,2) fails the INSERT of chunk 3 on every attempt.
        await ImportCacheService.save(PREFIX, importId, {
            import_id: importId, total: ROWS, valid: ROWS, invalid: 0, created_at: Date.now(),
            rows: Array.from({ length: ROWS }, (_, index) => ({
                barcode: `RM-ISS-QUEUE-CHUNK-${index}`, qty: index === CHUNK_THREE_ROW ? 1e17 : 1, errors: [],
            })),
        }, ACTOR);
        await importService.execute(importId, ACTOR, target.year, target.month, channel.code);

        const worker = createRMIssuanceImportWorker();
        try {
            await waitForState(importId, "failed", 50_000);
            const status = await importService.getStatus(importId, ACTOR);
            expect(status).toMatchObject({ state: "failed", failedReason: "IMPORT_FAILED", attemptsMade: 3 });
            await waitUntil(() => lockReleased(importId));
            expect(await prisma.rMIssuance.count({ where: { created_by: ACTOR } })).toBe(0);
        } finally {
            await worker.close();
        }
    }, 60_000);
});
