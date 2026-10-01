import { Job, Worker } from "bullmq";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import { logger } from "../../../../../../lib/logger.js";
import { ImportCacheService } from "../../../../../../lib/utils/import.cache.js";
import {
  type ResponseFGRecipeImportResultDTO,
} from "@erp/shared/forecast/recipe/import/import.schema";
import { chunkRecipeGroups, applyRecipeImportChunk } from "../bulk/bulk.upsert.js";
import { getImportResult, saveImportResult } from "../import-result.service.js";
import { FGRecipeImportJobPayloadSchema, type FGRecipeImportJobPayloadDTO } from "../import.schema.js";

import { RECIPE_IMPORT_CACHE_PREFIX as PREFIX, getRecipeImportSnapshot } from "../import-cache.shared.js";

export const processFGRecipeImportJob = async (
  job: Pick<Job<FGRecipeImportJobPayloadDTO>, "data" | "updateProgress">,
): Promise<ResponseFGRecipeImportResultDTO> => {
  const payload = FGRecipeImportJobPayloadSchema.parse(job.data);
  const preview = await getRecipeImportSnapshot(payload.import_id, payload.actor_email);
  if (preview && preview.payload_hash !== payload.payload_hash) {
    throw new Error("Snapshot preview tidak sesuai dengan job import");
  }
  if (preview && (preview.total_fg !== payload.total_fg || preview.total_rows !== payload.total_rows)) {
    throw new Error("Ringkasan preview tidak sesuai dengan job import");
  }

  const initial = await getImportResult(payload);
  if (initial.groups.length === payload.total_fg) {
    await job.updateProgress(100);
    return initial;
  }
  if (!preview) throw new Error("Preview import kedaluwarsa; hasil parsial tetap tersimpan");

  const completedCodes = new Set(initial.groups.map(group => group.fg_code));
  const chunks = chunkRecipeGroups(preview.groups.filter(group => !completedCodes.has(group.fg_code)));
  let completedGroups = initial.groups.length;
  for (const chunk of chunks) {
    await ImportCacheService.extendTTL(PREFIX, payload.import_id, 3_600);
    const applied = await applyRecipeImportChunk(payload.import_id, chunk, payload.mode, payload.actor_email);
    await saveImportResult(payload, [...initial.groups, ...applied]);
    initial.groups.push(...applied);
    completedGroups += chunk.length;
    await job.updateProgress(Math.min(99, Math.floor((completedGroups / Math.max(payload.total_fg, 1)) * 99)));
  }

  const result = await getImportResult(payload);
  if (result.groups.length !== payload.total_fg) {
    throw new Error("Import belum menyelesaikan seluruh grup FG");
  }
  await job.updateProgress(100);
  return result;
};

const removePreviewBestEffort = async (importId: string, action: string): Promise<void> => {
  await ImportCacheService.remove(PREFIX, importId).catch(() => {
    logger.warn(`Recipe import: gagal membersihkan cache setelah ${action}`, { importId });
  });
};

export const createFGRecipeImportWorker = (): Worker<FGRecipeImportJobPayloadDTO, ResponseFGRecipeImportResultDTO> => {
  const worker = new Worker<FGRecipeImportJobPayloadDTO, ResponseFGRecipeImportResultDTO>(
    QUEUES.RECIPE_IMPORT,
    processFGRecipeImportJob,
    { connection: bullConnection, concurrency: 1, lockDuration: 60_000 },
  );
  worker.on("error", (error: Error) => {
    logger.error(`Worker error on queue '${QUEUES.RECIPE_IMPORT}'`, { error: error.message });
  });
  worker.on("completed", (job) => {
    void removePreviewBestEffort(job.data.import_id, "success");
  });
  worker.on("failed", (job) => {
    if (!job) return;
    const attempts = job.opts.attempts ?? 1;
    if (job.attemptsMade >= attempts) void removePreviewBestEffort(job.data.import_id, "terminal failure");
  });
  return worker;
};
