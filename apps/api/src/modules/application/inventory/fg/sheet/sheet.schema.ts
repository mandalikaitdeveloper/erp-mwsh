export * from "@erp/shared/inventory/fg/sheet/sheet.schema";
import { z } from "zod";

// ── BE-internal: worker job schemas ────────────────────────────────────────────
export const FGSheetSyncJobSchema = z.discriminatedUnion("action", [
    z.object({ action: z.literal("upsert"), fgId: z.string().guid() }),
    z.object({ action: z.literal("delete"), fgId: z.string().guid() }),
    z.object({ action: z.literal("resync_all") }),
]);
export type FGSheetSyncJobDTO = z.infer<typeof FGSheetSyncJobSchema>;
export type FGSheetRecordSyncJobDTO = Exclude<
    FGSheetSyncJobDTO,
    { action: "resync_all" }
>;
