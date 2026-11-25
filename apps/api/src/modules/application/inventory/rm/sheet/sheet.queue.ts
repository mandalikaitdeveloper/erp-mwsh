import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../config/queue.js";
import { env } from "../../../../../config/env.js";
import { runBestEffort } from "../../../../../lib/best-effort.js";
import type { RMSheetSyncJobDTO, RMSheetRecordSyncJobDTO } from "./sheet.schema.js";

export const RESYNC_ALL_JOB_ID = "rm-sheet-resync-all";

let _queue: Queue<RMSheetSyncJobDTO> | undefined;

export function getQueue(): Queue<RMSheetSyncJobDTO> {
    if (!_queue)
        _queue = new Queue<RMSheetSyncJobDTO>(QUEUES.RM_SHEET_SYNC, { connection: bullConnection });
    return _queue;
}

export async function enqueueRMSheetSync(payload: RMSheetRecordSyncJobDTO): Promise<void> {
    if (!env.RM_SHEET_SYNC_ENABLED) return;
    const jobId = `${payload.action}-${payload.rawMaterialId}`;
    await runBestEffort(
        "RM sheet sync enqueue failed",
        { queue: QUEUES.RM_SHEET_SYNC, jobId, payload },
        () => getQueue().add("sync", payload, {
            jobId,
            attempts:         3,
            backoff:          { type: "exponential", delay: 5000 },
            removeOnComplete: true,
            removeOnFail:     true,
        }),
    );
}

export async function enqueueRMSheetResyncAll(): Promise<"queued" | "already_running" | "disabled"> {
    if (!env.RM_SHEET_SYNC_ENABLED) return "disabled";
    const q        = getQueue();
    const existing = await q.getJob(RESYNC_ALL_JOB_ID);
    if (existing) {
        const state = await existing.getState();
        if (state === "completed" || state === "failed") {
            await existing.remove();
        } else {
            return "already_running";
        }
    }
    await q.add("resync-all", { action: "resync_all" }, {
        jobId:            RESYNC_ALL_JOB_ID,
        attempts:         3,
        backoff:          { type: "exponential", delay: 5000 },
        removeOnComplete: { age: 3600 },
        removeOnFail:     { age: 3600 },
    });
    return "queued";
}
