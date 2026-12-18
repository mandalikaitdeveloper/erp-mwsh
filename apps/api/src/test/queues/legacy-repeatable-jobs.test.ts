import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../config/queue.js";
import { logger } from "../../lib/logger.js";
import { LEGACY_QUEUE_NAMES, removeLegacyRepeatableJobs } from "../../queues/legacy-repeatable-jobs.cleanup.js";
import { flushRedis } from "../setup.js";

// S12b BR14, ADR 0031: the queues of the removed legacy features have no worker. Their stored repeatable jobs
// (month carry, attachment purge, FG and RM sheet sync) survive a deploy, so the worker bootstrap removes them.
const prefix = QUEUES.FX_RATE.replace("fx-rate-refresh", "");
const EXPECTED = ["fg-sheet-sync", "rm-sheet-sync", "stock-attachment-purge", "warehouse-transfer-carry"].map((name) => `${prefix}${name}`);

const queues = new Map<string, Queue>();
const queueOf = (name: string): Queue => {
    const existing = queues.get(name);
    if (existing) return existing;
    const created = new Queue(name, { connection: bullConnection });
    queues.set(name, created);
    return created;
};

beforeEach(async () => {
    await flushRedis();
});

afterAll(async () => {
    await Promise.all([...queues.values()].map((queue) => queue.close()));
});

describe("removeLegacyRepeatableJobs (BR14)", () => {
    test("lists the four removed queues", () => {
        expect([...(LEGACY_QUEUE_NAMES as readonly string[])].sort()).toEqual([...EXPECTED].sort());
    });

    test("removes a stored repeatable job of every removed queue", async () => {
        for (const name of EXPECTED) {
            await queueOf(name).add("legacy", {}, { repeat: { pattern: "30 2 * * *", tz: "Asia/Jakarta" }, jobId: `${name}-cron` });
            expect((await queueOf(name).getRepeatableJobs()).length).toBe(1);
        }

        const removed = await removeLegacyRepeatableJobs();

        expect(removed).toBe(EXPECTED.length);
        for (const name of EXPECTED) expect(await queueOf(name).getRepeatableJobs()).toEqual([]);
    });

    test("one queue that throws is logged by name and does not stop the other queues (J01)", async () => {
        for (const name of EXPECTED) await queueOf(name).add("legacy", {}, { repeat: { pattern: "30 2 * * *", tz: "Asia/Jakarta" }, jobId: `${name}-cron` });
        const failing = `${prefix}fg-sheet-sync`;
        const original = Queue.prototype.getRepeatableJobs;
        const read = spyOn(Queue.prototype, "getRepeatableJobs").mockImplementation(function (this: Queue, ...args: Parameters<Queue["getRepeatableJobs"]>) {
            if (this.name === failing) return Promise.reject(new Error("redis down"));
            return original.apply(this, args);
        });
        const logged = spyOn(logger, "error").mockImplementation(() => logger);
        logged.mockClear();
        try {
            const removed = await removeLegacyRepeatableJobs();

            expect(removed).toBe(EXPECTED.length - 1);
            const calls: unknown[][] = logged.mock.calls;
            const call = calls.find(([, meta]) => (meta as { queue?: string } | undefined)?.queue === failing);
            expect(call).toBeDefined();
            expect(JSON.stringify(call)).toContain("redis down");
        } finally {
            read.mockRestore();
            logged.mockRestore();
        }
        for (const name of EXPECTED.slice(1)) expect(await queueOf(name).getRepeatableJobs()).toEqual([]);
        expect((await queueOf(failing).getRepeatableJobs()).length).toBe(1);
    });

    test("leaves a repeatable job of a live queue alone and answers 0 when nothing is stored", async () => {
        expect(await removeLegacyRepeatableJobs()).toBe(0);
        const live = queueOf(QUEUES.SHEET_FAILURE_CLEANUP);
        await live.add("supplier", {}, { repeat: { pattern: "30 3 * * *", tz: "Asia/Jakarta" }, jobId: "keep" });

        expect(await removeLegacyRepeatableJobs()).toBe(0);
        expect((await live.getRepeatableJobs()).length).toBe(1);
    });
});
