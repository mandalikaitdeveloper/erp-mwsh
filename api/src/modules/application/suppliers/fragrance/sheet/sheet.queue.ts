import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../config/queue.js";
import { env } from "../../../../../config/env.js";
import { logger } from "../../../../../lib/logger.js";
import type { SupplierFragranceSheetSyncJobDTO, SupplierFragranceSheetRecordSyncJobDTO } from "./sheet.schema.js";

export const RESYNC_ALL_JOB_ID = "supplier-fragrance-sheet-resync-all";

let _queue: Queue<SupplierFragranceSheetSyncJobDTO> | undefined;

export function getQueue(): Queue<SupplierFragranceSheetSyncJobDTO> {
    if (!_queue)
        _queue = new Queue<SupplierFragranceSheetSyncJobDTO>(QUEUES.SUPPLIER_FRAGRANCE_SHEET_SYNC, { connection: bullConnection });
    return _queue;
}

export async function enqueueSupplierFragranceSheetSync(payload: SupplierFragranceSheetRecordSyncJobDTO): Promise<void> {
    if (!env.SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED) return;
    try {
        await getQueue().add("sync", payload, {
            jobId:            `${payload.action}-${payload.slug}`,
            attempts:         3,
            backoff:          { type: "exponential", delay: 5000 },
            removeOnComplete: true,
            removeOnFail:     true,
        });
    } catch (err) {
        logger.error("Supplier fragrance sheet: enqueue failed", {
            error:   err instanceof Error ? err.message : String(err),
            payload,
        });
    }
}

export async function enqueueSupplierFragranceSheetResyncAll(): Promise<"queued" | "already_running" | "disabled"> {
    if (!env.SUPPLIER_FRAGRANCE_SHEET_SYNC_ENABLED) return "disabled";
    try {
        const queue    = getQueue();
        const existing = await queue.getJob(RESYNC_ALL_JOB_ID);
        if (existing) {
            const state = await existing.getState();
            if (state === "waiting" || state === "active" || state === "delayed") return "already_running";
            await existing.remove();
        }
        await queue.add("sync", { action: "resync_all" }, {
            jobId:            RESYNC_ALL_JOB_ID,
            attempts:         3,
            backoff:          { type: "exponential", delay: 5000 },
            removeOnComplete: { age: 3600 },
            removeOnFail:     { age: 3600 },
        });
        return "queued";
    } catch (err) {
        logger.error("Supplier fragrance sheet: resync-all enqueue failed", {
            error: err instanceof Error ? err.message : String(err),
        });
        return "disabled";
    }
}
