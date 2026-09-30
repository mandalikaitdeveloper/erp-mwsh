import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import type { FGRecipeImportJobPayloadDTO } from "../import.schema.js";

export const recipeImportQueue = new Queue<FGRecipeImportJobPayloadDTO>(QUEUES.RECIPE_IMPORT, {
  connection: bullConnection,
});

export const enqueueFGRecipeImport = async (payload: FGRecipeImportJobPayloadDTO): Promise<void> => {
  await recipeImportQueue.add("recipe-import", payload, {
    jobId: payload.import_id,
    attempts: 3,
    backoff: { type: "exponential", delay: 5_000 },
    removeOnComplete: { age: 3_600, count: 100 },
    removeOnFail: false,
  });
};
