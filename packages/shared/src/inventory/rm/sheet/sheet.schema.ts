import { z } from "zod";

export const ParamResyncRMSheetSchema = z.object({
  slug: z.string().min(1),
});
export type ParamResyncRMSheetDTO = z.input<typeof ParamResyncRMSheetSchema>;

export type ResponseEnqueueRMSheetSyncDTO = {
  rawMaterialId: string;
  jobId: string;
  state: "queued";
};

export type ResponseResyncFailedRMSheetDTO = {
  enqueued: number;
  total: number;
};

export type ResponseResyncAllRMSheetDTO = {
  jobId: string;
  state: "queued";
};

export type RMSheetResyncState = "queued" | "active" | "completed" | "failed" | "delayed" | "waiting-children" | "prioritized" | "unknown";

export type ResyncAllProgress = { synced: number; total: number; percent: number };

export type ResponseRMSheetResyncAllStatusDTO = {
  jobId: string;
  state: RMSheetResyncState;
  synced: number;
  total: number;
  percent: number;
};
