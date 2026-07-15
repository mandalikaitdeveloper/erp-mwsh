export * from "@erp/shared/inventory/rm/sheet/sheet.schema";
import { z } from "zod";

// ── BE-internal: worker job schemas ────────────────────────────────────────────
export const RMSheetSyncJobSchema = z.discriminatedUnion("action", [
    z.object({ action: z.literal("upsert"), rawMaterialId: z.string().guid() }),
    z.object({
        action: z.literal("delete"),
        rawMaterialId: z.string().guid(),
        slug: z.string().min(1),
    }),
    z.object({ action: z.literal("resync_all") }),
]);
export type RMSheetSyncJobDTO = z.infer<typeof RMSheetSyncJobSchema>;
export type RMSheetRecordSyncJobDTO = Exclude<
    RMSheetSyncJobDTO,
    { action: "resync_all" }
>;
