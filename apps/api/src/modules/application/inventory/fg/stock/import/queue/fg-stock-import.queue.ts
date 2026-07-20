import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../../config/queue.js";
import type { FGStockImportJobPayload } from "../import.schema.js";

export const fgStockImportQueue = new Queue<FGStockImportJobPayload>(
  QUEUES.FG_STOCK_IMPORT,
  {
    connection: bullConnection,
  },
);

export const enqueueFGStockImport = async (
  importId: string,
  actorEmail: string,
  periodMonth: string,
): Promise<void> => {
  await fgStockImportQueue.add(
    "fg-stock-import",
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
