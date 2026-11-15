import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { latestClosedPeriod } from "@erp/shared/lib/period-month";
import prisma from "../../../../../config/prisma.js";
import { cleanupIssuanceFixtures, createRmItem } from "../../issuance-item.fixture.js";
import { ImportCacheService } from "../../../../../lib/utils/import.cache.js";
import { processRMIssuanceImportJob } from "../../../../../modules/application/inventory/issuance/rm/import/queue/issuance-import.worker.js";

const ACTOR = "rm-issuance-worker@test.local";
const PREFIX = "rm:issuance:import";
const importIds = new Set<string>();

const cleanup = async () => {
    await prisma.itemIssuance.deleteMany({ where: { created_by: ACTOR } });
    await cleanupIssuanceFixtures("RM-ISS-WORKER-", "RM_ISS_WORKER_");
    for (const importId of importIds) await ImportCacheService.remove(PREFIX, importId);
    importIds.clear();
};

beforeEach(cleanup);
afterEach(cleanup);

describe("RM issuance import worker period rule", () => {
    test("fails a job for the current month before any write", async () => {
        const importId = crypto.randomUUID();
        importIds.add(importId);
        await createRmItem("RM-ISS-WORKER-OPEN", { name: "RM Iss Worker Open" });
        await prisma.issuanceChannel.create({ data: { code: "RM_ISS_WORKER_OPEN", name: "RM Iss Worker Open", created_by: ACTOR } });
        await ImportCacheService.save(PREFIX, importId, {
            import_id: importId, total: 1, valid: 1, invalid: 0, created_at: Date.now(),
            rows: [{ rm_slug: "rm-iss-worker-open", sku: "RM-ISS-WORKER-OPEN", qty: 5, errors: [] }],
        }, ACTOR);
        const latest = latestClosedPeriod();
        const current = latest.month === 12 ? { year: latest.year + 1, month: 1 } : { year: latest.year, month: latest.month + 1 };

        await expect(processRMIssuanceImportJob({
            data: { import_id: importId, actorEmail: ACTOR, ...current, channel_code: "RM_ISS_WORKER_OPEN" },
            updateProgress: async () => undefined,
        })).rejects.toMatchObject({ statusCode: 400, code: "PERIOD_NOT_CLOSED" });

        expect(await prisma.itemIssuance.count({ where: { created_by: ACTOR } })).toBe(0);
    });
});
