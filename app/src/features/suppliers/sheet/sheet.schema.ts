import { z } from "zod";

// Mirror of api-erp-mandalika suppliers/sheet/sheet.schema.ts (origin/staging
// a9f2ea2). DB → Google Sheet sync runs in the background on supplier
// create/update/softDelete/restore; the FE only surfaces the admin resync
// endpoints. The BullMQ job payload (int id) never leaves the API — responses
// key on `slug`. All endpoints are gated `supplier:update`.
//
//  - POST /suppliers/sheet/resync/:slug      → { slug, jobId, state: "queued" }  (single, 202)
//  - POST /suppliers/sheet/resync-failed     → { enqueued, total }               (batch retry, 202)
//  - POST /suppliers/sheet/resync-all        → { jobId, state: "queued" }        (full resync, 202; 409 = already running)
//  - GET  /suppliers/sheet/resync-all/status → { jobId, state, synced, total, percent } (poll ±2s, 200; 404 = expired/never)

export const ParamResyncSupplierSheetSchema = z.object({
    slug: z.string().min(1),
});
export type ParamResyncSupplierSheetDTO = z.infer<typeof ParamResyncSupplierSheetSchema>;

export const ResponseEnqueueSupplierSheetSyncSchema = z.object({
    slug: z.string(),
    jobId: z.string(),
    state: z.literal("queued"),
});
export type ResponseEnqueueSupplierSheetSyncDTO = z.infer<
    typeof ResponseEnqueueSupplierSheetSyncSchema
>;

export const ResponseResyncFailedSupplierSheetSchema = z.object({
    enqueued: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
});
export type ResponseResyncFailedSupplierSheetDTO = z.infer<
    typeof ResponseResyncFailedSupplierSheetSchema
>;

export const ResponseResyncAllSupplierSheetSchema = z.object({
    jobId: z.string(),
    state: z.literal("queued"),
});
export type ResponseResyncAllSupplierSheetDTO = z.infer<
    typeof ResponseResyncAllSupplierSheetSchema
>;

// BE types `state` as a plain string here (BullMQ job state), not a strict enum.
export const ResponseResyncAllStatusSupplierSheetSchema = z.object({
    jobId: z.string(),
    state: z.string(),
    synced: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
    percent: z.number(),
});
export type ResponseResyncAllStatusSupplierSheetDTO = z.infer<
    typeof ResponseResyncAllStatusSupplierSheetSchema
>;
