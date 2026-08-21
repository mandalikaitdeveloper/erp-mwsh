import { z } from "zod";

export const ParamResyncRMSheetSchema = z.object({
  slug: z.string().min(1),
});
export type ParamResyncRMSheetDTO = z.infer<typeof ParamResyncRMSheetSchema>;

export const ResponseEnqueueRMSheetSyncSchema = z.object({
  rawMaterialId: z.string(),
  jobId: z.string(),
  state: z.literal("queued"),
});
export type ResponseEnqueueRMSheetSyncDTO = z.infer<typeof ResponseEnqueueRMSheetSyncSchema>;

export const ResponseResyncFailedRMSheetSchema = z.object({
  enqueued: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
});
export type ResponseResyncFailedRMSheetDTO = z.infer<typeof ResponseResyncFailedRMSheetSchema>;

export const ResponseResyncAllRMSheetSchema = z.object({
  jobId: z.string(),
  state: z.literal("queued"),
});
export type ResponseResyncAllRMSheetDTO = z.infer<typeof ResponseResyncAllRMSheetSchema>;

export type RMSheetResyncState = "queued" | "active" | "completed" | "failed" | "delayed" | "waiting-children" | "prioritized" | "unknown";
export type ResyncAllProgress = { synced: number; total: number; percent: number };

export const RM_SHEET_RESYNC_STATES = [
  "queued",
  "active",
  "completed",
  "failed",
  "delayed",
  "waiting-children",
  "prioritized",
  "unknown",
] as const;

export const ResponseResyncAllStatusRMSheetSchema = z.object({
  jobId: z.string(),
  state: z.enum(RM_SHEET_RESYNC_STATES),
  synced: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  percent: z.number(),
});
export type ResponseResyncAllStatusRMSheetDTO = z.infer<typeof ResponseResyncAllStatusRMSheetSchema>;
