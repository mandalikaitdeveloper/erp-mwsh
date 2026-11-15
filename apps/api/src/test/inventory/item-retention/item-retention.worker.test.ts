import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../config/prisma.js";
import { redisClient } from "../../../config/redis.js";
import { QUEUES } from "../../../config/queue.js";
import {
    ITEM_RETENTION_JOB_ID,
    ITEM_RETENTION_LOCK_KEY,
    acquireItemRetentionLock,
    releaseItemRetentionLock,
} from "../../../modules/application/inventory/item-retention/item-retention.queue.js";
import { processItemRetentionJob } from "../../../modules/application/inventory/item-retention/item-retention.worker.js";
import { ARCHIVE_AFTER_DAYS, PURGE_AFTER_DAYS } from "../../../modules/application/inventory/item-retention/item-retention.service.js";
import { deleteItemLeftovers, deleteItems, seedItem } from "../fg/fg-item.fixture.js";

const PREFIX = "IRETW-";
const DAY_MS = 24 * 60 * 60 * 1000;
const SYSTEM = "system@system.local";
const DESCRIPTION = "Retensi item:";

async function cleanup() {
    await deleteItems({ sku: { startsWith: PREFIX } });
    await deleteItemLeftovers(PREFIX);
    await prisma.itemArchive.deleteMany({ where: { sku: { startsWith: PREFIX } } });
    await prisma.loggingActivity.deleteMany({ where: { email: SYSTEM, description: { startsWith: DESCRIPTION } } });
    await redisClient.del(ITEM_RETENTION_LOCK_KEY);
}

beforeAll(cleanup);
beforeEach(cleanup);
afterEach(async () => { await redisClient.del(ITEM_RETENTION_LOCK_KEY); });
afterAll(cleanup);

const job = (overrides: { name?: string; data?: unknown } = {}) =>
    ({ id: "test-retention-job", name: overrides.name ?? "retention", data: overrides.data ?? {} }) as Parameters<typeof processItemRetentionJob>[0];

const trashed = (suffix: string, days: number) =>
    seedItem({ sku: `${PREFIX}${suffix}`, slug: `${PREFIX}${suffix}`.toLowerCase(), roles: ["FG"], deleted_at: new Date(Date.now() - days * DAY_MS) });

describe("item retention worker", () => {
    test("queue name and the repeatable job id are fixed", () => {
        expect(QUEUES.ITEM_RETENTION).toMatch(/item-retention$/);
        expect(ITEM_RETENTION_JOB_ID).toBe("item-retention-cron");
    });

    test("archives and purges in one run, then writes one system activity log entry", async () => {
        const item = await trashed("RUN", ARCHIVE_AFTER_DAYS + 2);
        await prisma.itemArchive.create({
            data: {
                id: `${PREFIX}old-archive`, sku: `${PREFIX}OLDARCH`, slug: `${PREFIX}oldarch`, name: "old", status: "ACTIVE", is_others: false,
                created_at: new Date("2024-01-01"), updated_at: new Date("2024-02-01"), deleted_at: new Date("2024-03-01"),
                snapshot: { fg_detail: null, rm_detail: null, legacy_refs: [] },
                archived_at: new Date(Date.now() - (PURGE_AFTER_DAYS + 5) * DAY_MS),
            },
        });

        const result = await processItemRetentionJob(job());

        expect(result).toEqual({ archived: 1, purged: 1, skipped: 0, locked: false });
        expect(await prisma.item.count({ where: { id: item.id } })).toBe(0);
        expect(await prisma.itemArchive.count({ where: { id: item.id } })).toBe(1);
        expect(await prisma.itemArchive.count({ where: { id: `${PREFIX}old-archive` } })).toBe(0);
        const logs = await prisma.loggingActivity.findMany({ where: { email: SYSTEM, description: { startsWith: DESCRIPTION } } });
        expect(logs).toHaveLength(1);
        expect(logs[0]?.activity).toBe("CLEAN");
    });

    test("a run with nothing to move writes no activity log entry", async () => {
        const result = await processItemRetentionJob(job());

        expect(result).toEqual({ archived: 0, purged: 0, skipped: 0, locked: false });
        expect(await prisma.loggingActivity.count({ where: { email: SYSTEM, description: { startsWith: DESCRIPTION } } })).toBe(0);
    });

    test("loops over batches until a batch comes back short", async () => {
        for (let index = 0; index < 3; index += 1) await trashed(`LOOP${index}`, ARCHIVE_AFTER_DAYS + 1 + index);

        const result = await processItemRetentionJob(job(), { batch: 2 });

        expect(result.archived).toBe(3);
        expect(await prisma.itemArchive.count({ where: { sku: { startsWith: `${PREFIX}LOOP` } } })).toBe(3);
    });

    test("a referenced item counts as skipped and the run ends", async () => {
        const item = await trashed("SKIP", ARCHIVE_AFTER_DAYS + 1);
        await prisma.itemStock.create({
            data: { item_id: item.id, location_id: "IRETW-LOC", stock_condition: "GOOD", period_month: new Date("2026-10-01"), qty: 1 },
        });

        const result = await processItemRetentionJob(job());

        expect(result.archived).toBe(0);
        expect(await prisma.item.count({ where: { id: item.id } })).toBe(1);
    });

    test("a run that finds the Redis lock held does nothing (single runner)", async () => {
        const item = await trashed("LOCKED", ARCHIVE_AFTER_DAYS + 1);
        expect(await acquireItemRetentionLock("other-run")).toBe(true);

        const result = await processItemRetentionJob(job());

        expect(result).toEqual({ archived: 0, purged: 0, skipped: 0, locked: true });
        expect(await prisma.item.count({ where: { id: item.id } })).toBe(1);
    });

    test("releases its lock after the run, and a foreign token cannot release it", async () => {
        await processItemRetentionJob(job());
        expect(await redisClient.get(ITEM_RETENTION_LOCK_KEY)).toBeNull();

        expect(await acquireItemRetentionLock("owner")).toBe(true);
        await releaseItemRetentionLock("intruder");
        expect(await redisClient.get(ITEM_RETENTION_LOCK_KEY)).toBe("owner");
    });

    test("rejects an unknown job name and a payload with data", async () => {
        await expect(processItemRetentionJob(job({ name: "other" }))).rejects.toThrow("Unknown item retention job");
        await expect(processItemRetentionJob(job({ data: { days: 1 } }))).rejects.toThrow();
        expect(await redisClient.get(ITEM_RETENTION_LOCK_KEY)).toBeNull();
    });
});
