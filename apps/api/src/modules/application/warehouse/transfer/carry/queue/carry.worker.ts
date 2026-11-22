import { randomUUID } from "node:crypto";
import { Worker, type Job } from "bullmq";
import { z } from "zod";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import * as carryService from "../carry.service.js";
import { acquireTransferCarryLock, releaseTransferCarryLock, renewTransferCarryLock, type TransferCarryJobData } from "./carry.queue.js";

// The repeatable job carries no data; reject anything else before work starts (J06, BSEC005).
const TransferCarryPayloadSchema = z.strictObject({});

type CarryJob = Pick<Job<TransferCarryJobData>, "id" | "data">;
export type TransferCarryJobResult = { rm: number; fg: number; skipped: boolean };

export async function processTransferCarryJob(job: CarryJob): Promise<TransferCarryJobResult> {
    TransferCarryPayloadSchema.parse(job.data);
    const token = `${job.id ?? "carry"}:${randomUUID()}`;
    if (!(await acquireTransferCarryLock(token))) return { rm: 0, fg: 0, skipped: true };
    // After each chunk the run renews its lock; a failed renewal means another run may hold the lock, so this one stops.
    const afterChunk = async (): Promise<void> => {
        if (!(await renewTransferCarryLock(token))) throw new Error("Kunci carry transfer hilang, run dihentikan");
    };
    try {
        return { ...(await carryService.runMonthCarry({ afterChunk })), skipped: false };
    } finally {
        await releaseTransferCarryLock(token);
    }
}

export function createTransferCarryWorker(): Worker<TransferCarryJobData> {
    return new Worker<TransferCarryJobData>(QUEUES.WAREHOUSE_TRANSFER_CARRY, processTransferCarryJob, {
        connection: bullConnection,
        concurrency: 1,
        lockDuration: 600_000,
    });
}
