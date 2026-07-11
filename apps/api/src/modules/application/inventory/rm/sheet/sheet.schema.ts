import { z } from "zod";

// ── Job payload ────────────────────────────────────────────────────────────────
export const RMSheetSyncJobSchema = z.discriminatedUnion("action", [
    z.object({
        action:        z.literal("upsert"),
        rawMaterialId: z.string().uuid(),
    }),
    z.object({
        action:        z.literal("delete"),
        rawMaterialId: z.string().uuid(),
        slug:          z.string().min(1),
    }),
    z.object({ action: z.literal("resync_all") }),
]);
export type RMSheetSyncJobDTO      = z.infer<typeof RMSheetSyncJobSchema>;
export type RMSheetRecordSyncJobDTO = Exclude<RMSheetSyncJobDTO, { action: "resync_all" }>;

// ── Param ──────────────────────────────────────────────────────────────────────
export const ParamResyncRMSheetSchema = z.object({
    slug: z.string().min(1),
});
export type ParamResyncRMSheetDTO = z.input<typeof ParamResyncRMSheetSchema>;

// ── Response types (TS-only — consistent with FG reference pattern) ────────────
export type ResponseEnqueueRMSheetSyncDTO = {
    rawMaterialId: string;
    jobId:         string;
    state:         "queued";
};
export type ResponseResyncFailedRMSheetDTO = {
    enqueued: number;
    total:    number;
};
export type ResponseResyncAllRMSheetDTO = {
    jobId: string;
    state: "queued";
};
export type RMSheetResyncState =
    | "queued" | "active" | "completed" | "failed"
    | "delayed" | "waiting-children" | "prioritized" | "unknown";
export type ResyncAllProgress = { synced: number; total: number; percent: number };
export type ResponseRMSheetResyncAllStatusDTO = {
    jobId:   string;
    state:   RMSheetResyncState;
    synced:  number;
    total:   number;
    percent: number;
};
