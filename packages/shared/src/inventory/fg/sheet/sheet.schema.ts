import { z } from "zod";

export const ResponseResyncOneFGSheetSchema = z.object({
  fgId: z.string(),
  jobId: z.string(),
  state: z.literal("queued"),
});
export type ResponseResyncOneFGSheetDTO = z.infer<typeof ResponseResyncOneFGSheetSchema>;

export type FGSheetResyncState = "queued" | "active" | "completed" | "failed" | "delayed" | "waiting-children" | "prioritized" | "unknown";
export type ResyncAllProgress = { synced: number; total: number; percent: number };

export const ParamResyncFGSheetSchema = z.object({
  slug: z.string().min(1),
});
export type ParamResyncFGSheetDTO = z.input<typeof ParamResyncFGSheetSchema>;

export const ResponseEnqueueFGSheetSyncSchema = z.object({
  fgId: z.string(),
  jobId: z.string(),
  state: z.literal("queued"),
});
export type ResponseEnqueueFGSheetSyncDTO = z.infer<typeof ResponseEnqueueFGSheetSyncSchema>;

export const ResponseResyncFailedFGSheetSchema = z.object({
  enqueued: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
});
export type ResponseResyncFailedFGSheetDTO = z.infer<typeof ResponseResyncFailedFGSheetSchema>;

export const ResponseResyncAllFGSheetSchema = z.object({
  jobId: z.string(),
  state: z.literal("queued"),
});
export type ResponseResyncAllFGSheetDTO = z.infer<typeof ResponseResyncAllFGSheetSchema>;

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

export const ResponseResyncAllStatusFGSheetSchema = z.object({
  jobId: z.string(),
  state: z.enum(FG_SHEET_RESYNC_STATES),
  synced: z.number().int().nonnegative(),
  total: z.number().int().nonnegative(),
  percent: z.number(),
});
export type ResponseResyncAllStatusFGSheetDTO = z.infer<typeof ResponseResyncAllStatusFGSheetSchema>;
