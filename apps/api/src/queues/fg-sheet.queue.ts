import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../config/queue.js";
import { env } from "../config/env.js";
import { runBestEffort } from "../lib/best-effort.js";

export type FGSheetRecordSyncJobDTO =
    | { action: "upsert"; fgId: string }
    | { action: "delete"; fgId: string };

let _queue: Queue<FGSheetRecordSyncJobDTO> | undefined;

// Lazy: building the Queue opens a Redis connection, so defer it until a caller needs it.
function getRecordQueue(): Queue<FGSheetRecordSyncJobDTO> {
    if (!_queue)
        _queue = new Queue<FGSheetRecordSyncJobDTO>(QUEUES.FG_SHEET_SYNC, { connection: bullConnection });
    return _queue;
}

export async function enqueueFGSheetSync(payload: FGSheetRecordSyncJobDTO): Promise<void> {
    if (!env.FG_SHEET_SYNC_ENABLED) return;
    const jobId = `${payload.action}-${payload.fgId}`;
    await runBestEffort(
        "FG sheet sync enqueue failed",
        { queue: QUEUES.FG_SHEET_SYNC, jobId, payload },
        () => getRecordQueue().add("sync", payload, {
            jobId,
            attempts:  3,
            backoff: { type: "exponential", delay: 5000 },
            removeOnComplete: true,
            removeOnFail:     true,
        }),
    );
}
