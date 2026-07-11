import { z } from "zod";
export * from "@erp/shared/suppliers/sheet/sheet.schema";

// ── BE-internal: worker job schemas ────────────────────────────────────────────
export const SupplierSheetSyncJobSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("upsert"),
    supplierId: z.number().int().positive(),
    slug: z.string().min(1),
  }),
  z.object({
    action: z.literal("delete"),
    supplierId: z.number().int().positive(),
    slug: z.string().min(1),
  }),
  z.object({
    action: z.literal("resync_all"),
  }),
]);
export type SupplierSheetSyncJobDTO = z.infer<typeof SupplierSheetSyncJobSchema>;

export const SupplierSheetRecordSyncJobSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("upsert"),
    supplierId: z.number().int().positive(),
    slug: z.string().min(1),
  }),
  z.object({
    action: z.literal("delete"),
    supplierId: z.number().int().positive(),
    slug: z.string().min(1),
  }),
]);
export type SupplierSheetRecordSyncJobDTO = z.infer<typeof SupplierSheetRecordSyncJobSchema>;
