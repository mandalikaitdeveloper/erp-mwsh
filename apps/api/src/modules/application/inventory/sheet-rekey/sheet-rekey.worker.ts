import { Worker, type Job } from "bullmq";
import { bullConnection, QUEUES } from "../../../../config/queue.js";
import { processItemSheetRekey } from "./sheet-rekey.service.js";
import { ItemSheetRekeyJobSchema, type ItemSheetRekeyJobDTO, type ItemSheetRekeyResult } from "./sheet-rekey.schema.js";

/** Parses the payload first (J06), then enqueues both resync-all jobs. */
export const processItemSheetRekeyJob = async (job: Job<ItemSheetRekeyJobDTO>): Promise<ItemSheetRekeyResult> => {
    ItemSheetRekeyJobSchema.parse(job.data);
    return processItemSheetRekey();
};

export const createItemSheetRekeyWorker = () =>
    new Worker<ItemSheetRekeyJobDTO, ItemSheetRekeyResult>(
        QUEUES.ITEM_SHEET_REKEY,
        processItemSheetRekeyJob,
        { connection: bullConnection, concurrency: 1, lockDuration: 60_000 },
    );
