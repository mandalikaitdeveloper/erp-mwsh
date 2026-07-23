import { afterEach, describe, expect, test } from "bun:test";
import { Worker, type Job } from "bullmq";
import prisma from "../../../../../config/prisma.js";
import { redisClient } from "../../../../../config/redis.js";
import { bullConnection, QUEUES } from "../../../../../config/queue.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import * as importService from "../../../../../modules/application/inventory/fg/issuance/import/import.service.js";
import type {
    FGIssuanceImportJobPayload,
    ResponseFGIssuanceImportPreviewDTO,
} from "../../../../../modules/application/inventory/fg/issuance/import/import.schema.js";
import { fgIssuanceImportQueue } from "../../../../../modules/application/inventory/fg/issuance/import/queue/issuance-import.queue.js";

const ACTOR = "fg-issuance-import.test@test.local";
const PREFIX = "fg:issuance:import";
const importIds = new Set<string>();

const createFailedJob = async (
    importId: string,
    channelCode: string,
    reason: string,
): Promise<Job<FGIssuanceImportJobPayload>> => {
    const worker = new Worker(
        QUEUES.FG_ISSUANCE_IMPORT,
        async () => { throw new Error(reason); },
        { connection: bullConnection, concurrency: 1 },
    );
    await worker.waitUntilReady();
    const job = await fgIssuanceImportQueue.add(
        "fg-issuance-import",
        { import_id: importId, actorEmail: ACTOR, year: 2026, month: 7, channel_code: channelCode },
        { jobId: importId, attempts: 1, removeOnFail: false },
    );
    for (let attempt = 0; attempt < 100 && await job.getState() !== "failed"; attempt++) {
        await Bun.sleep(10);
    }
    await worker.close();
    return job;
};

afterEach(async () => {
    await prisma.fGIssuance.deleteMany({ where: { created_by: ACTOR } });
    await prisma.fGIssuanceChannel.deleteMany({ where: { code: { startsWith: "ISS_IMPORT_" } } });
    for (const importId of importIds) {
        await redisClient.del(`${PREFIX}:lock:${importId}`);
        await ImportCacheService.remove(PREFIX, importId);
        await (await fgIssuanceImportQueue.getJob(importId))?.remove();
    }
    importIds.clear();
});

describe("FG issuance import service", () => {
    test("preview validates CODE,QTY and marks unknown FG codes invalid", async () => {
        const result = await importService.preview(
            Buffer.from("CODE,QTY\nUNKNOWN-FG,12\n"),
            ACTOR,
        );

        expect(result.total).toBe(1);
        expect(result.valid).toBe(0);
        expect(result.invalid).toBe(1);
        expect(result.rows[0]?.errors.length).toBeGreaterThan(0);
    });

    test("preview rejects files over MAX_ROWS", async () => {
        const rows = Array.from({ length: 5001 }, (_, index) => `FG-${index},1`).join("\n");
        await expect(importService.preview(Buffer.from(`CODE,QTY\n${rows}`), ACTOR))
            .rejects.toMatchObject({ statusCode: 413 });
    });

    test("preview marks duplicate CODE rows invalid", async () => {
        await prisma.finishGood.create({
            data: { code: "ISS-IMPORT-DUP", slug: "iss-import-dup", name: "Import Dup", updated_by: ACTOR },
        });
        const result = await importService.preview(
            Buffer.from("CODE,QTY\nISS-IMPORT-DUP,1\nISS-IMPORT-DUP,2\n"), ACTOR,
        );
        importIds.add(result.import_id);
        expect(result.valid).toBe(0);
        expect(result.invalid).toBe(2);
        expect(result.rows.every((row) => row.errors.some((error) => error.includes("duplikat")))).toBe(true);
        await prisma.finishGood.delete({ where: { code: "ISS-IMPORT-DUP" } });
    });

    test("preview maps malformed CSV to a stable bad request", async () => {
        await expect(importService.preview(Buffer.from('CODE,QTY\n"unterminated,1\n'), ACTOR))
            .rejects.toMatchObject({
                statusCode: 400,
                code: "INVALID_CSV_FORMAT",
                message: "Format CSV tidak valid",
            });
    });

    test("execute rejects missing cache", async () => {
        await expect(importService.execute(crypto.randomUUID(), ACTOR, 2026, 7))
            .rejects.toMatchObject({ statusCode: 400 });
    });

    test("execute rejects periods later than next month before acquiring lock", async () => {
        const future = new Date(new Date().getFullYear(), new Date().getMonth() + 2, 1);
        await expect(importService.execute(
            crypto.randomUUID(), ACTOR, future.getFullYear(), future.getMonth() + 1,
        )).rejects.toMatchObject({ statusCode: 400, code: "PERIOD_TOO_FAR_FUTURE" });
    });

    test("execute acquires idempotent lock and returns queued job", async () => {
        const importId = crypto.randomUUID();
        importIds.add(importId);
        await prisma.fGIssuanceChannel.create({
            data: { code: "ISS_IMPORT_ALL", name: "All", created_by: ACTOR },
        });
        const payload: ResponseFGIssuanceImportPreviewDTO = {
            import_id: importId,
            total: 1,
            valid: 1,
            invalid: 0,
            created_at: Date.now(),
            rows: [{ code: "FG-001", qty: 10, errors: [] }],
        };
        await ImportCacheService.save(PREFIX, importId, payload, ACTOR);

        const result = await importService.execute(importId, ACTOR, 2026, 7, "ISS_IMPORT_ALL");

        expect(result).toMatchObject({ import_id: importId, jobId: importId, state: "queued" });
    });

    test("execute returns 409 while the import lock exists", async () => {
        const importId = crypto.randomUUID();
        importIds.add(importId);
        await redisClient.set(`${PREFIX}:lock:${importId}`, "1", "EX", 60);
        await expect(importService.execute(importId, ACTOR, 2026, 7, "ISS_IMPORT_ALL"))
            .rejects.toMatchObject({ statusCode: 409 });
    });

    test("preview cache is owner-scoped", async () => {
        const result = await importService.preview(Buffer.from("CODE,QTY\nUNKNOWN,1\n"), ACTOR);
        importIds.add(result.import_id);
        await expect(importService.getPreview(result.import_id, "other@test.local"))
            .rejects.toMatchObject({ statusCode: 404 });
    });

    test("getPreview and getStatus return 404 for missing records", async () => {
        await expect(importService.getPreview(crypto.randomUUID(), ACTOR))
            .rejects.toMatchObject({ statusCode: 404 });
        await expect(importService.getStatus(crypto.randomUUID(), ACTOR))
            .rejects.toMatchObject({ statusCode: 404 });
    });

    test("execute replaces a terminal failed job with a fresh queued attempt", async () => {
        const importId = crypto.randomUUID();
        importIds.add(importId);
        await prisma.fGIssuanceChannel.create({
            data: { code: "ISS_IMPORT_RETRY", name: "Retry", created_by: ACTOR },
        });
        const payload: ResponseFGIssuanceImportPreviewDTO = {
            import_id: importId,
            total: 1,
            valid: 1,
            invalid: 0,
            created_at: Date.now(),
            rows: [{ code: "FG-001", qty: 10, errors: [] }],
        };
        await ImportCacheService.save(PREFIX, importId, payload, ACTOR);
        const staleJob = await createFailedJob(importId, "ISS_IMPORT_RETRY", "prisma internal failure");
        expect(await staleJob.getState()).toBe("failed");

        await importService.execute(importId, ACTOR, 2026, 7, "ISS_IMPORT_RETRY");

        const freshJob = await fgIssuanceImportQueue.getJob(importId);
        expect(freshJob?.id).toBe(importId);
        expect(freshJob).toBeDefined();
        expect(["waiting", "active", "delayed"]).toContain(await freshJob!.getState());
    });

    test("getStatus returns a stable code instead of the raw failed reason", async () => {
        const importId = crypto.randomUUID();
        importIds.add(importId);
        await createFailedJob(importId, "ALL", "postgres password=secret relation missing");

        const result = await importService.getStatus(importId, ACTOR);

        expect(result.state).toBe("failed");
        expect(result.failedReason).toBe("IMPORT_FAILED");
    });
});
