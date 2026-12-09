import { Job, Worker } from "bullmq";
import type { ResponseProductionRecipeImportResultDTO } from "@erp/shared/production/recipe/import/import.schema";
import { bullConnection, QUEUES } from "../../../../../../config/queue.js";
import { logger } from "../../../../../../lib/logger.js";
import { applyProductionRecipeChunk, chunkRecipeGroups, isWritableGroup, settledWithoutWrite } from "../bulk/bulk.upsert.js";
import { extendImportSnapshot, getImportSnapshot } from "../import-cache.shared.js";
import { deleteImportMarkers } from "../../../../../../lib/recipe-import-marker.js";
import {
    ProductionRecipeImportJobPayloadSchema,
    type ProductionRecipeImportJobPayloadDTO,
} from "../import.schema.js";
import { getImportGroups, getImportResult, saveImportGroups, saveImportResult } from "../import-result.service.js";
import { progressOf } from "../import-status.shared.js";

// The worker of the recipe import (docs/modules/production/recipe/flow.md → Import, step 3). The job payload holds ids
// and counts only (J04). The groups come from the Redis snapshot of the preview, and each chunk commits on its own.
const SNAPSHOT_TTL_SECONDS = 3_600;
const PRODUCTION_RECIPE_IMPORT_CONCURRENCY = 1;
const PRODUCTION_RECIPE_IMPORT_LOCK_MS = 60_000;

type ProcessorJob = Pick<Job<ProductionRecipeImportJobPayloadDTO>, "data" | "updateProgress">;

/**
 * Processes one import job. A retry skips the groups in the stored result (AB3, J03). A failed chunk rolls back,
 * and BullMQ retries the job. The return value is the result that the status endpoint reads (J10).
 */
export const processProductionRecipeImportJob = async (job: ProcessorJob): Promise<ResponseProductionRecipeImportResultDTO> => {
    // J06: the payload is checked before any use.
    const payload = ProductionRecipeImportJobPayloadSchema.parse(job.data);
    const snapshot = await getImportSnapshot(payload.import_id, payload.actor_email);
    if (!snapshot) throw new Error("Preview import kedaluwarsa; hasil parsial tetap tersimpan");
    if (snapshot.payload_hash !== payload.payload_hash) throw new Error("Snapshot preview tidak sesuai dengan job import");
    if (snapshot.total_fg !== payload.total_fg || snapshot.total_rows !== payload.total_rows) {
        throw new Error("Ringkasan preview tidak sesuai dengan job import");
    }

    let groups = await getImportGroups(payload);
    const doneSkus = new Set(groups.map((group) => group.fg_sku));
    const pending = snapshot.groups.filter((group) => !doneSkus.has(group.fg_sku));

    const settled = pending.filter((group) => !isWritableGroup(group)).map(settledWithoutWrite);
    if (settled.length > 0) {
        groups = [...groups, ...settled];
        await saveImportGroups(payload, groups);
    }
    await job.updateProgress(progressOf("active", groups.length, payload.total_fg));

    const writable = pending.filter(isWritableGroup);
    for (const chunk of chunkRecipeGroups(writable)) {
        await extendImportSnapshot(payload.import_id, SNAPSHOT_TTL_SECONDS);
        const applied = await applyProductionRecipeChunk(payload, chunk);
        // The store write follows the commit: a rolled-back chunk is never counted as done.
        groups = [...groups, ...applied];
        await saveImportGroups(payload, groups);
        await job.updateProgress(progressOf("active", groups.length, payload.total_fg));
    }

    if (groups.length !== payload.total_fg) throw new Error("Import belum menyelesaikan seluruh grup FG");
    const result = await getImportResult(payload, snapshot.orphan_errors);
    await saveImportResult(payload, result);
    await deleteMarkersBestEffort(payload.import_id);
    await job.updateProgress(100);
    return result;
};

// The result is stored, so the markers are not needed for a retry. A failed delete is logged; the daily purge removes them.
const deleteMarkersBestEffort = async (importId: string): Promise<void> => {
    try {
        await deleteImportMarkers(importId);
    } catch (error) {
        logger.warn("Recipe import: gagal menghapus penanda grup setelah sukses", {
            importId,
            error: error instanceof Error ? error.message : String(error),
        });
    }
};

export const createProductionRecipeImportWorker = (): Worker<ProductionRecipeImportJobPayloadDTO, ResponseProductionRecipeImportResultDTO> =>
    new Worker<ProductionRecipeImportJobPayloadDTO, ResponseProductionRecipeImportResultDTO>(
        QUEUES.PRODUCTION_RECIPE_IMPORT,
        processProductionRecipeImportJob,
        {
            connection: bullConnection,
            concurrency: PRODUCTION_RECIPE_IMPORT_CONCURRENCY,
            lockDuration: PRODUCTION_RECIPE_IMPORT_LOCK_MS,
        },
    );
