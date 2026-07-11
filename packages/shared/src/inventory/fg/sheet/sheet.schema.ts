import { z } from "zod";

export type FGSheetResyncState = "queued" | "active" | "completed" | "failed" | "delayed" | "waiting-children" | "prioritized" | "unknown";

export type ResyncAllProgress = { synced: number; total: number; percent: number };

export type ResponseResyncAllFGSheetDTO = { jobId: string; state: "queued" };

export type ResponseFGSheetResyncAllStatusDTO = {
  jobId: string;
  state: FGSheetResyncState;
  synced: number;
  total: number;
  percent: number;
};

export const ParamResyncFGSheetSchema = z.object({
  slug: z.string().min(1),
});
export type ParamResyncFGSheetDTO = z.input<typeof ParamResyncFGSheetSchema>;

export type ResponseEnqueueFGSheetSyncDTO = {
  fgId: string;
  jobId: string;
  state: "queued";
};

export type ResponseResyncFailedFGSheetDTO = {
  enqueued: number;
  total: number;
};
