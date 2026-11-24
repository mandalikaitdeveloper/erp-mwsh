import { describe, test, expect, beforeAll, afterAll, afterEach, spyOn } from "bun:test";
import { Queue } from "bullmq";
import { env } from "../../config/env.js";
import { QUEUES } from "../../config/queue.js";
import { logger } from "../../lib/logger.js";
import { enqueueRMSheetSync } from "../../modules/application/inventory/rm/sheet/sheet.queue.js";
import { enqueueFGSheetSync } from "../../queues/fg-sheet.queue.js";

// G06: callers write `void enqueue…SheetSync(...)` after the commit, so the enqueue function must catch
// its own error. An uncaught rejection there ends the API process (Bun exits 1 on an unhandled rejection).
type SyncFlags = { RM_SHEET_SYNC_ENABLED: boolean; FG_SHEET_SYNC_ENABLED: boolean };
const flags = env as SyncFlags;
const saved = { rm: flags.RM_SHEET_SYNC_ENABLED, fg: flags.FG_SHEET_SYNC_ENABLED };

const addSpy = spyOn(Queue.prototype, "add");
const errorSpy = spyOn(logger, "error");

beforeAll(() => {
    flags.RM_SHEET_SYNC_ENABLED = true;
    flags.FG_SHEET_SYNC_ENABLED = true;
    addSpy.mockImplementation(async () => { throw new Error("OOM command not allowed"); });
    errorSpy.mockImplementation(() => logger);
});

afterEach(() => {
    addSpy.mockClear();
    errorSpy.mockClear();
});

afterAll(() => {
    flags.RM_SHEET_SYNC_ENABLED = saved.rm;
    flags.FG_SHEET_SYNC_ENABLED = saved.fg;
    addSpy.mockRestore();
    errorSpy.mockRestore();
});

describe("best-effort sheet enqueue (G06)", () => {
    test("enqueueRMSheetSync resolves and logs the job identity when queue.add rejects", async () => {
        await expect(enqueueRMSheetSync({ action: "upsert", rawMaterialId: "rm-1" })).resolves.toBeUndefined();
        expect(addSpy).toHaveBeenCalledTimes(1);
        expect(errorSpy).toHaveBeenCalledTimes(1);
        const [, meta] = errorSpy.mock.calls[0] as unknown as [string, Record<string, unknown>];
        expect(meta).toMatchObject({
            queue:   QUEUES.RM_SHEET_SYNC,
            jobId:   "upsert-rm-1",
            payload: { action: "upsert", rawMaterialId: "rm-1" },
            error:   "OOM command not allowed",
        });
    });

    test("enqueueFGSheetSync resolves and logs the job identity when queue.add rejects", async () => {
        await expect(enqueueFGSheetSync({ action: "delete", fgId: "fg-1" })).resolves.toBeUndefined();
        expect(addSpy).toHaveBeenCalledTimes(1);
        expect(errorSpy).toHaveBeenCalledTimes(1);
        const [, meta] = errorSpy.mock.calls[0] as unknown as [string, Record<string, unknown>];
        expect(meta).toMatchObject({
            queue:   QUEUES.FG_SHEET_SYNC,
            jobId:   "delete-fg-1",
            payload: { action: "delete", fgId: "fg-1" },
            error:   "OOM command not allowed",
        });
    });
});
