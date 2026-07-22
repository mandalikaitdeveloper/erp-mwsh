import { afterEach, describe, expect, test } from "bun:test";
import { processFGIssuanceImportJob } from "../../../../../modules/application/inventory/fg/issuance/import/queue/issuance-import.worker.js";
import prisma from "../../../../../config/prisma.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";

const ACTOR = "issuance-worker@test.local";
const PREFIX = "fg:issuance:import";
const importIds = new Set<string>();

afterEach(async () => {
    await prisma.fGIssuance.deleteMany({ where: { created_by: ACTOR } });
    await prisma.finishGood.deleteMany({ where: { code: "ISS-WORKER-FG" } });
    await prisma.fGIssuanceChannel.deleteMany({ where: { code: "ISS_WORKER_CHANNEL" } });
    for (const importId of importIds) await ImportCacheService.remove(PREFIX, importId);
    importIds.clear();
});

describe("FG issuance import worker", () => {
    test("rejects invalid job payload before processing", async () => {
        const job = { data: { import_id: "not-a-uuid" }, updateProgress: async () => undefined };
        await expect(processFGIssuanceImportJob(job)).rejects.toThrow();
    });

    test("processes cached valid rows and returns applied result", async () => {
        const importId = crypto.randomUUID();
        importIds.add(importId);
        await prisma.finishGood.create({
            data: { code: "ISS-WORKER-FG", slug: "iss-worker-fg", name: "Worker FG", updated_by: ACTOR },
        });
        await prisma.fGIssuanceChannel.create({
            data: { code: "ISS_WORKER_CHANNEL", name: "Worker Channel", created_by: ACTOR },
        });
        await ImportCacheService.save(PREFIX, importId, {
            import_id: importId,
            total: 1,
            valid: 1,
            invalid: 0,
            created_at: Date.now(),
            rows: [{ code: "ISS-WORKER-FG", qty: 21, errors: [] }],
        }, ACTOR);
        const progress: number[] = [];

        const result = await processFGIssuanceImportJob({
            data: {
                import_id: importId,
                actorEmail: ACTOR,
                year: 2026,
                month: 7,
                channel_code: "ISS_WORKER_CHANNEL",
            },
            updateProgress: async (value) => { progress.push(Number(value)); },
        });

        expect(result).toMatchObject({ applied: 1, skipped: 0, total: 1 });
        expect(progress).toEqual([10, 50, 100]);
    });
});
