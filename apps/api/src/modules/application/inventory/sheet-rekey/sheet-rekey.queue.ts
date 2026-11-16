import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../config/queue.js";
import { env } from "../../../../config/env.js";
import type { ItemSheetRekeyJobDTO } from "./sheet-rekey.schema.js";

/**
 * One job per release (flow.md "Refresh both views": at the release a one-time rekey job rewrites both
 * sheets from `items`). The fixed jobId and `removeOnComplete: false` keep the finished job in Redis, so a
 * later worker start adds nothing (J03). The rewrite itself is idempotent, so a run after a Redis loss is safe.
 */
export const ITEM_SHEET_REKEY_JOB_ID = "item-sheet-rekey-item-master";

let _queue: Queue<ItemSheetRekeyJobDTO> | undefined;

export function getItemSheetRekeyQueue(): Queue<ItemSheetRekeyJobDTO> {
    if (!_queue) _queue = new Queue<ItemSheetRekeyJobDTO>(QUEUES.ITEM_SHEET_REKEY, { connection: bullConnection });
    return _queue;
}

export async function enqueueItemSheetRekey(): Promise<"queued" | "disabled"> {
    if (!env.FG_SHEET_SYNC_ENABLED && !env.RM_SHEET_SYNC_ENABLED) return "disabled";
    await getItemSheetRekeyQueue().add("rekey", { reason: "item-master-release" }, {
        jobId:            ITEM_SHEET_REKEY_JOB_ID,
        attempts:         5,
        backoff:          { type: "exponential", delay: 10_000 },
        removeOnComplete: false,
        removeOnFail:     { age: 7 * 24 * 3600 },
    });
    return "queued";
}
