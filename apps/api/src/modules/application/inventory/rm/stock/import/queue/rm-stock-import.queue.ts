import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../../config/queue.js";
import type { RMStockImportJobPayload } from "../import.schema.js";

export const rmStockImportQueue = new Queue<RMStockImportJobPayload>(
  QUEUES.RM_STOCK_IMPORT,
  {
    connection: bullConnection,
  },
);

export const enqueueRMStockImport = async (
  importId: string,
  actorEmail: string,
  periodMonth: string,
): Promise<void> => {
  await rmStockImportQueue.add(
    "rm-stock-import",
    { import_id: importId, actorEmail, period_month: periodMonth },
    {
      jobId: importId,
      attempts: 3,
      backoff: { type: "exponential", delay: 5000 },
      removeOnComplete: { age: 3600, count: 100 },
      removeOnFail: false,
    },
  );
};
