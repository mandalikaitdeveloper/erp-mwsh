import { z } from "zod";

// Mirror of api-erp-mandalika inventory/rm/sheet/sheet.schema.ts (origin/staging
// 64fc25d). DB → Google Sheet sync runs in the background on raw-material
// create/update/softDelete/restore/forceDelete; the FE only surfaces the admin
// resync endpoints. The BullMQ job payload (rawMaterialId) never leaves the API.
//
//  - POST /inventory/rm/sheet/resync/:slug      → { rawMaterialId, jobId, state: "queued" } (single, 202)
//  - POST /inventory/rm/sheet/resync-failed     → { enqueued, total }                       (batch retry, 202)
//  - POST /inventory/rm/sheet/resync-all        → { jobId, state: "queued" }                (full resync, 202; 409 = already running)
//  - GET  /inventory/rm/sheet/resync-all/status → { jobId, state, synced, total, percent }  (poll ±2s, 200; 404 = expired/never)
//
// resync-all + resync-failed + resync/:slug are gated `inventory:rm:write`;
// resync-all/status is gated `inventory:rm:read`.

export const ParamResyncRMSheetSchema = z.object({
    slug: z.string().min(1),
});
export type ParamResyncRMSheetDTO = z.infer<typeof ParamResyncRMSheetSchema>;

// BE responds with the rawMaterialId (not slug) alongside the queued job.
export const ResponseEnqueueRMSheetSyncSchema = z.object({
    rawMaterialId: z.string(),
    jobId: z.string(),
    state: z.literal("queued"),
});
export type ResponseEnqueueRMSheetSyncDTO = z.infer<
    typeof ResponseEnqueueRMSheetSyncSchema
>;

export const ResponseResyncFailedRMSheetSchema = z.object({
    enqueued: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
});
export type ResponseResyncFailedRMSheetDTO = z.infer<
    typeof ResponseResyncFailedRMSheetSchema
>;

export const ResponseResyncAllRMSheetSchema = z.object({
    jobId: z.string(),
    state: z.literal("queued"),
});
export type ResponseResyncAllRMSheetDTO = z.infer<
    typeof ResponseResyncAllRMSheetSchema
>;

// BE types `state` as a plain string (BullMQ job state), not a strict enum.
export const ResponseResyncAllStatusRMSheetSchema = z.object({
    jobId: z.string(),
    state: z.string(),
    synced: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
    percent: z.number(),
});
export type ResponseResyncAllStatusRMSheetDTO = z.infer<
    typeof ResponseResyncAllStatusRMSheetSchema
>;
