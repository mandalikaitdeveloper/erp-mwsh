import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import { Worker, type Job } from "bullmq";
import prisma from "../../../../../config/prisma.js";
import { redisClient } from "../../../../../config/redis.js";
import { bullConnection, QUEUES } from "../../../../../config/queue.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import * as importService from "../../../../../modules/application/inventory/issuance/fg/import/import.service.js";
import type {
    FGIssuanceImportJobPayload,
    ResponseFGIssuanceImportPreviewDTO,
} from "../../../../../modules/application/inventory/issuance/fg/import/import.schema.js";
import * as queueModule from "../../../../../modules/application/inventory/issuance/fg/import/queue/issuance-import.queue.js";
import { fgIssuanceImportQueue } from "../../../../../modules/application/inventory/issuance/fg/import/queue/issuance-import.queue.js";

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
    await prisma.issuanceChannel.deleteMany({ where: { code: { startsWith: "ISS_IMPORT_" } } });
    for (const importId of importIds) {
        await redisClient.del(`${PREFIX}:lock:${importId}`);
        await ImportCacheService.remove(PREFIX, importId);
        await (await fgIssuanceImportQueue.getJob(importId))?.remove();
    }
    await prisma.finishGood.deleteMany({ where: { code: { in: ["ISS-IMPORT-EXEC"] } } });
    await prisma.finishGood.deleteMany({ where: { code: { startsWith: "ISS-MULTI-" } } });
    importIds.clear();
});

describe("FG issuance import service", () => {
    test.each(["\n", "\r\n"])("preview retains physical CSV row numbers after blank and multiline records with %j", async (newline) => {
        const result = await importService.preview(
            Buffer.from('CODE,QTY\n\n"UNKNOWN\nFG",12\nUNKNOWN-FG,0\n'.replaceAll("\n", newline)),
            ACTOR,
        );
        importIds.add(result.import_id);

        expect(result.source_rows).toBe(2);
        expect(result.rows.map((row) => row.source_row)).toEqual([3, 5]);
    });

    test("multi preview retains physical CSV row numbers and blank/zero semantics", async () => {
        await prisma.issuanceChannel.create({ data: { code: "ISS_IMPORT_SOURCE", name: "Source", created_by: ACTOR } });
        const result = await importService.preview(
            Buffer.from("SKU,ISS_IMPORT_SOURCE\r\n\r\nUNKNOWN-A,0\r\nUNKNOWN-B,\r\n\r\nUNKNOWN-C,5\r\n"), ACTOR,
        );
        importIds.add(result.import_id);

        expect(result).toMatchObject({ source_rows: 3, total: 2, empty_cells: 1 });
        expect(result.rows.map((row) => ({ sourceRow: row.source_row, qty: row.qty })))
            .toEqual([{ sourceRow: 3, qty: 0 }, { sourceRow: 6, qty: 5 }]);
    });

    test("single preview skips rows whose QTY cell is empty", async () => {
        const result = await importService.preview(Buffer.from("CODE,QTY\nUNKNOWN-A,\nUNKNOWN-B,1\n"), ACTOR);
        importIds.add(result.import_id);

        expect(result).toMatchObject({ mode: "single", source_rows: 2, total: 1, empty_cells: 1 });
        expect(result.rows[0]).toMatchObject({ code: "UNKNOWN-B", qty: 1 });
    });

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

    test("execute rejects the current month and later before acquiring lock", async () => {
        const latest = latestClosedPeriod();
        for (const offset of [1, 2]) {
            const index = latest.year * 12 + latest.month - 1 + offset;
            const importId = crypto.randomUUID();
            await expect(importService.execute(
                importId, ACTOR, Math.floor(index / 12), (index % 12) + 1,
            )).rejects.toMatchObject({ statusCode: 400, code: "PERIOD_NOT_CLOSED" });
            expect(await redisClient.exists(`fg:issuance:import:lock:${importId}`)).toBe(0);
        }
    });

    test("execute acquires idempotent lock and returns queued job", async () => {
        const importId = crypto.randomUUID();
        importIds.add(importId);
        await prisma.issuanceChannel.create({
            data: { code: "ISS_IMPORT_ALL", name: "All", created_by: ACTOR },
        });
        await prisma.finishGood.create({ data: { code: "ISS-IMPORT-EXEC", slug: "iss-import-exec", name: "Execute", updated_by: ACTOR } });
        const payload: ResponseFGIssuanceImportPreviewDTO = {
            import_id: importId,
            total: 1,
            valid: 1,
            invalid: 0,
            created_at: Date.now(),
            rows: [{ code: "ISS-IMPORT-EXEC", qty: 10, errors: [] }],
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
        await prisma.issuanceChannel.create({
            data: { code: "ISS_IMPORT_RETRY", name: "Retry", created_by: ACTOR },
        });
        await prisma.finishGood.create({ data: { code: "ISS-IMPORT-EXEC", slug: "iss-import-exec", name: "Execute", updated_by: ACTOR } });
        const payload: ResponseFGIssuanceImportPreviewDTO = {
            import_id: importId,
            total: 1,
            valid: 1,
            invalid: 0,
            created_at: Date.now(),
            rows: [{ code: "ISS-IMPORT-EXEC", qty: 10, errors: [] }],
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

describe("FG multi-channel preview and execute", () => {
    const setup = async () => {
        await prisma.finishGood.createMany({ data: ["A", "B"].map((suffix) => ({ code: `ISS-MULTI-${suffix}`, slug: `iss-multi-${suffix.toLowerCase()}`, name: suffix, updated_by: ACTOR })) });
        await prisma.issuanceChannel.createMany({ data: ["A", "B"].map((suffix) => ({ code: `ISS_IMPORT_${suffix}`, name: suffix, created_by: ACTOR })) });
    };
    test("expands normalized channel headers, preserves zero and omits blank cells", async () => {
        await setup();
        const result = await importService.preview(Buffer.from(" sku , iss_import_a ,ISS_IMPORT_B\nISS-MULTI-A,0, \nISS-MULTI-B,7,9\n"), ACTOR);
        importIds.add(result.import_id);
        expect(result).toMatchObject({ mode: "multi", source_rows: 2, total: 3, valid: 3, empty_cells: 1 });
        expect(result.rows).toEqual([
            { code: "ISS-MULTI-A", qty: 0, errors: [], channel_code: "ISS_IMPORT_A", source_row: 2 },
            { code: "ISS-MULTI-B", qty: 7, errors: [], channel_code: "ISS_IMPORT_A", source_row: 3 },
            { code: "ISS-MULTI-B", qty: 9, errors: [], channel_code: "ISS_IMPORT_B", source_row: 3 },
        ]);
        await importService.execute(result.import_id, ACTOR, 2026, 7);
        expect((await fgIssuanceImportQueue.getJob(result.import_id))?.data).toMatchObject({ mode: "multi" });
        expect((await fgIssuanceImportQueue.getJob(result.import_id))?.data.channel_code).toBeUndefined();
    });
    test("duplicate SKU rows invalidate every nonblank entry while other SKU remains valid", async () => {
        await setup();
        const result = await importService.preview(Buffer.from("SKU,ISS_IMPORT_A,ISS_IMPORT_B\nISS-MULTI-A,1,\nISS-MULTI-A,,2\nISS-MULTI-B,3,4"), ACTOR);
        importIds.add(result.import_id);
        expect(result).toMatchObject({ total: 4, invalid: 2, valid: 2, empty_cells: 2 });
        expect(result.rows.slice(0, 2).every((row) => row.errors.some((error) => error.includes("duplikat")))).toBe(true);
    });
    test("rejects structural headers, inactive/ambiguous channels, and wrong widths", async () => {
        await setup();
        for (const header of ["SKU,ALL", "SKU,UNKNOWN", "SKU,ISS_IMPORT_A, iss_import_a ", "SKU,CODE,QTY", "SKU,", "SKU"]) {
            await expect(importService.preview(Buffer.from(`${header}\nISS-MULTI-A,1`), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
        }
        await expect(importService.preview(Buffer.from("SKU,ISS_IMPORT_A,ISS_IMPORT_B\nISS-MULTI-A,1"), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
        await prisma.issuanceChannel.update({ where: { code: "ISS_IMPORT_B" }, data: { is_active: false } });
        await expect(importService.preview(Buffer.from("SKU,ISS_IMPORT_B\nISS-MULTI-A,1"), ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "CHANNEL_INACTIVE" });
        await prisma.issuanceChannel.create({ data: { code: "iss_import_a", name: "Ambiguous", created_by: ACTOR } });
        await expect(importService.preview(Buffer.from("SKU,ISS_IMPORT_A\nISS-MULTI-A,1"), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
        await prisma.issuanceChannel.delete({ where: { code: "iss_import_a" } });
    });
    test("qty bounds and FG eligibility produce partial-valid entry errors", async () => {
        await setup();
        const csv = "SKU,ISS_IMPORT_A,ISS_IMPORT_B\nISS-MULTI-A,-1,2147483648\nISS-MULTI-B,1.5,NaN\nUNKNOWN,1,2";
        const result = await importService.preview(Buffer.from(csv), ACTOR);
        importIds.add(result.import_id);
        expect(result).toMatchObject({ valid: 0, invalid: 6 });
        expect(result.rows.every((row) => row.errors.length > 0)).toBe(true);
    });
    test("multi execute rejects override and rechecks channel state, releasing locks", async () => {
        await setup();
        const result = await importService.preview(Buffer.from("SKU,ISS_IMPORT_A,ISS_IMPORT_B\nISS-MULTI-A,1,"), ACTOR);
        importIds.add(result.import_id);
        await expect(importService.execute(result.import_id, ACTOR, 2026, 7, "ALL")).rejects.toMatchObject({ statusCode: 400 });
        expect(await redisClient.get(`${PREFIX}:lock:${result.import_id}`)).toBeNull();
        await prisma.issuanceChannel.update({ where: { code: "ISS_IMPORT_B" }, data: { is_active: false } });
        await expect(importService.execute(result.import_id, ACTOR, 2026, 7)).rejects.toMatchObject({ statusCode: 400, code: "CHANNEL_INACTIVE" });
    });
    test("corrupt cache fails schema validation rather than falling back to single", async () => {
        const id = crypto.randomUUID(); importIds.add(id);
        await ImportCacheService.save(PREFIX, id, { import_id: id, mode: "multi", valid: 1, rows: [] }, ACTOR);
        await expect(importService.getPreview(id, ACTOR)).rejects.toMatchObject({ statusCode: 400 });
        await expect(importService.execute(id, ACTOR, 2026, 7)).rejects.toMatchObject({ statusCode: 400 });
    });
    test("file and expanded-entry caps return 413 before allocating a preview cache", async () => {
        await expect(importService.preview(Buffer.alloc(10 * 1024 * 1024 + 1), ACTOR)).rejects.toMatchObject({ statusCode: 413 });
        await prisma.issuanceChannel.createMany({ data: Array.from({ length: 11 }, (_, i) => ({ code: `ISS_IMPORT_CAP${i}`, name: `Cap ${i}`, created_by: ACTOR })) });
        const header = "SKU," + Array.from({ length: 11 }, (_, i) => `ISS_IMPORT_CAP${i}`).join(",");
        const rows = Array.from({ length: 4546 }, (_, i) => `FG-${i},` + Array(11).fill("1").join(",")).join("\n");
        await expect(importService.preview(Buffer.from(`${header}\n${rows}`), ACTOR)).rejects.toMatchObject({ statusCode: 413 });
    });
});

describe("execute-time FG eligibility", () => {
    test("no eligible remaining FG fails before enqueue and releases lock", async () => {
        await prisma.finishGood.create({ data: { code: "ISS-MULTI-PENDING", slug: "iss-multi-pending", name: "Pending", updated_by: ACTOR } });
        await prisma.issuanceChannel.create({ data: { code: "ISS_IMPORT_PENDING", name: "Pending", created_by: ACTOR } });
        const result = await importService.preview(Buffer.from("SKU,ISS_IMPORT_PENDING\nISS-MULTI-PENDING,1"), ACTOR);
        importIds.add(result.import_id);
        await prisma.finishGood.update({ where: { code: "ISS-MULTI-PENDING" }, data: { status: "PENDING" } });
        await expect(importService.execute(result.import_id, ACTOR, 2026, 7)).rejects.toMatchObject({ statusCode: 400 });
        expect(await fgIssuanceImportQueue.getJob(result.import_id)).toBeUndefined();
        expect(await redisClient.get(`${PREFIX}:lock:${result.import_id}`)).toBeNull();
    });
});

describe("cache and queue defensive boundaries", () => {
    test("malformed JSON cache returns stable 400 for preview/execute", async () => {
        const id = crypto.randomUUID(); importIds.add(id);
        await redisClient.set(`${PREFIX}:${id}`, "{invalid-json");
        await expect(importService.getPreview(id, ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "INVALID_IMPORT_CACHE" });
        await expect(importService.execute(id, ACTOR, 2026, 7)).rejects.toMatchObject({ statusCode: 400, code: "INVALID_IMPORT_CACHE" });
        expect(await redisClient.get(`${PREFIX}:lock:${id}`)).toBeNull();
    });
    test("all-empty channel rows create zero writes and cannot execute, header-only file rejects", async () => {
        await prisma.issuanceChannel.create({ data: { code: "ISS_IMPORT_EMPTY", name: "Empty", created_by: ACTOR } });
        const result = await importService.preview(Buffer.from("SKU,ISS_IMPORT_EMPTY\nUNKNOWN, "), ACTOR); importIds.add(result.import_id);
        expect(result).toMatchObject({ total: 0, valid: 0, source_rows: 1, empty_cells: 1, rows: [] });
        await expect(importService.execute(result.import_id, ACTOR, 2026, 7)).rejects.toMatchObject({ statusCode: 400 });
        await expect(importService.preview(Buffer.from("SKU,ISS_IMPORT_EMPTY"), ACTOR)).rejects.toMatchObject({ statusCode: 400 });
    });
    test("queue rejection releases the execution lock", async () => {
        await prisma.finishGood.create({ data: { code: "ISS-MULTI-QUEUE", slug: "iss-multi-queue", name: "Queue", updated_by: ACTOR } });
        await prisma.issuanceChannel.create({ data: { code: "ISS_IMPORT_QUEUE", name: "Queue", created_by: ACTOR } });
        const result = await importService.preview(Buffer.from("SKU,ISS_IMPORT_QUEUE\nISS-MULTI-QUEUE,1"), ACTOR); importIds.add(result.import_id);
        const spy = spyOn(queueModule, "enqueueFGIssuanceImport").mockRejectedValueOnce(new Error("queue unavailable"));
        try { await expect(importService.execute(result.import_id, ACTOR, 2026, 7)).rejects.toThrow("queue unavailable"); }
        finally { spy.mockRestore(); }
        expect(await redisClient.get(`${PREFIX}:lock:${result.import_id}`)).toBeNull();
    });
});

describe("corrupt present job results", () => {
    test("present corrupt results including falsy values reject with a safe code after owner validation", async () => {
        const id = crypto.randomUUID(); importIds.add(id);
        await fgIssuanceImportQueue.add("fg-issuance-import", { import_id: id, actorEmail: ACTOR, year: 2026, month: 7, channel_code: "ALL" }, { jobId: id });
        const job = await fgIssuanceImportQueue.getJob(id);
        expect(job).toBeDefined();
        for (const corrupt of [0, "", false, { password: "private-content" }]) {
            await redisClient.hset(fgIssuanceImportQueue.toKey(id), "returnvalue", JSON.stringify(corrupt));
            await expect(importService.getStatus(id, ACTOR)).rejects.toMatchObject({ statusCode: 400, code: "INVALID_IMPORT_RESULT" });
            await expect(importService.getStatus(id, "foreign@test.local")).rejects.toMatchObject({ statusCode: 404 });
        }
        await redisClient.hset(fgIssuanceImportQueue.toKey(id), "returnvalue", "null");
        expect((await importService.getStatus(id, ACTOR)).result).toBeUndefined();
    });
});
