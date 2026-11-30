import { Queue } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import type { ProductionRecipeImportJobPayloadDTO } from "../import.schema.js";

// The job payload holds ids and counts only (J04). The rows stay in the Redis snapshot. The job id is the import id,
// so a repeat of the same session adds no second job (J02, J03).
export const productionRecipeImportQueue = new Queue<ProductionRecipeImportJobPayloadDTO>(QUEUES.PRODUCTION_RECIPE_IMPORT, {
    connection: bullConnection,
});

export const enqueueProductionRecipeImport = async (payload: ProductionRecipeImportJobPayloadDTO): Promise<void> => {
    await productionRecipeImportQueue.add("production-recipe-import", payload, {
        jobId: payload.import_id,
        attempts: 3,
        backoff: { type: "exponential", delay: 5_000 },
        removeOnComplete: { age: 3_600, count: 100 },
        removeOnFail: false,
    });
};
