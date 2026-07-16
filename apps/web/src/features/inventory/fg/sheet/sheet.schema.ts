import { z } from "zod";

// Mirror of api-erp-flamboyan fg/sheet (origin/staging def2018). Sheet column A
// is now the FG `slug` (SLUG-header alignment); resync endpoints are keyed by
// slug and gated on `inventory:fg:write` (status read on `inventory:fg:read`).
//
//  - POST /sheet/resync/:slug     → { fgId, jobId, state: "queued" }   (single job, 202)
//  - POST /sheet/resync-failed    → { enqueued, total }                (batch retry, 202)
//  - POST /sheet/resync-all       → { jobId, state: "queued" }         (full resync, 202; 409 = already running)
//  - GET  /sheet/resync-all/status → { jobId, state, synced, total, percent } (poll ±2s, 200; 404 = expired/never)

export const ParamResyncFGSheetSchema = z.object({
    slug: z.string().min(1),
});
export type ParamResyncFGSheetDTO = z.infer<typeof ParamResyncFGSheetSchema>;

// fgId is a UUID string in def2018 (was a number pre-slug-alignment).
export const ResponseResyncOneSchema = z.object({
    fgId: z.string(),
    jobId: z.string(),
    state: z.literal("queued"),
});
export type ResponseResyncOneDTO = z.infer<typeof ResponseResyncOneSchema>;

export const ResponseResyncFailedSchema = z.object({
    enqueued: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
});
export type ResponseResyncFailedDTO = z.infer<typeof ResponseResyncFailedSchema>;

export const ResponseResyncAllSchema = z.object({
    jobId: z.string(),
    state: z.literal("queued"),
});
export type ResponseResyncAllDTO = z.infer<typeof ResponseResyncAllSchema>;

// BullMQ job states surfaced by the resync-all status endpoint.
export const FG_SHEET_RESYNC_STATES = [
    "queued",
    "active",
    "completed",
    "failed",
    "delayed",
    "waiting-children",
    "prioritized",
    "unknown",
] as const;

export const ResponseResyncAllStatusSchema = z.object({
    jobId: z.string(),
    state: z.enum(FG_SHEET_RESYNC_STATES),
    synced: z.number().int().nonnegative(),
    total: z.number().int().nonnegative(),
    percent: z.number(),
});
export type ResponseResyncAllStatusDTO = z.infer<typeof ResponseResyncAllStatusSchema>;
