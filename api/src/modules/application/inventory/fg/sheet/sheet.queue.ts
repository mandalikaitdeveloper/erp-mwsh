import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../config/queue.js";
import { env } from "../../../../../config/env.js";
import type { FGSheetSyncJobDTO, FGSheetRecordSyncJobDTO } from "./sheet.schema.js";

export const RESYNC_ALL_JOB_ID = "fg-sheet-resync-all";

let _queue: Queue<FGSheetSyncJobDTO> | undefined;

export function getQueue(): Queue<FGSheetSyncJobDTO> {
    if (!_queue)
        _queue = new Queue<FGSheetSyncJobDTO>(QUEUES.FG_SHEET_SYNC, { connection: bullConnection });
    return _queue;
}

export async function enqueueFGSheetSync(payload: FGSheetRecordSyncJobDTO): Promise<void> {
    if (!env.FG_SHEET_SYNC_ENABLED) return;
    const jobId = `${payload.action}-${payload.fgId}`;
    await getQueue().add("sync", payload, {
        jobId,
        attempts:  3,
        backoff: { type: "exponential", delay: 5000 },
        removeOnComplete: true,
        removeOnFail:     true,
    });
}

export async function enqueueFGSheetResyncAll(): Promise<"queued" | "already_running" | "disabled"> {
    if (!env.FG_SHEET_SYNC_ENABLED) return "disabled";
    const q = getQueue();
    const existing = await q.getJob(RESYNC_ALL_JOB_ID);
    if (existing) {
        const state = await existing.getState();
        if (state === "completed" || state === "failed") {
            await existing.remove(); // BullMQ menolak jobId duplikat — bersihkan dulu
        } else {
            return "already_running";
        }
    }
    await q.add("resync-all", { action: "resync_all" }, {
        jobId:    RESYNC_ALL_JOB_ID,
        attempts: 3,
        backoff:  { type: "exponential", delay: 5000 },
        removeOnComplete: { age: 3600 }, // job bertahan 1 jam agar status endpoint bisa baca 100%
        removeOnFail:     { age: 3600 },
    });
    return "queued";
}

