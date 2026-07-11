import { z } from "zod";

// Full union including resync_all — BullMQ job payload
export const SupplierSheetSyncJobSchema = z.discriminatedUnion("action", [
    z.object({
        action:     z.literal("upsert"),
        supplierId: z.number().int().positive(),
        slug:       z.string().min(1),
    }),
    z.object({
        action:     z.literal("delete"),
        supplierId: z.number().int().positive(),
        slug:       z.string().min(1),
    }),
    z.object({
        action: z.literal("resync_all"),
    }),
]);
export type SupplierSheetSyncJobDTO = z.infer<typeof SupplierSheetSyncJobSchema>;

// Narrowed union for handle() — excludes resync_all (no supplierId on that variant)
export const SupplierSheetRecordSyncJobSchema = z.discriminatedUnion("action", [
    z.object({
        action:     z.literal("upsert"),
        supplierId: z.number().int().positive(),
        slug:       z.string().min(1),
    }),
    z.object({
        action:     z.literal("delete"),
        supplierId: z.number().int().positive(),
        slug:       z.string().min(1),
    }),
]);
export type SupplierSheetRecordSyncJobDTO = z.infer<typeof SupplierSheetRecordSyncJobSchema>;

export const ParamSupplierSheetSchema = z.object({
    slug: z.string().trim().min(1, "Slug supplier tidak valid"),
});
export type ParamSupplierSheetDTO = z.input<typeof ParamSupplierSheetSchema>;

export type SupplierResyncAllProgress = {
    synced:  number;
    total:   number;
    percent: number;
};

export type ResponseEnqueueSupplierSheetSyncDTO = {
    slug:  string;
    jobId: string;
    state: "queued";
};

export type ResponseResyncFailedSupplierSheetDTO = {
    enqueued: number;
    total:    number;
};

export const ResponseResyncAllSupplierSheetSchema = z.object({
    jobId: z.string(),
    state: z.string(),
});
export type ResponseResyncAllSupplierSheetDTO = z.infer<typeof ResponseResyncAllSupplierSheetSchema>;

export const ResponseSupplierSheetResyncAllStatusSchema = z.object({
    jobId:   z.string(),
    state:   z.string(),
    synced:  z.number(),
    total:   z.number(),
    percent: z.number(),
});
export type ResponseSupplierSheetResyncAllStatusDTO = z.infer<typeof ResponseSupplierSheetResyncAllStatusSchema>;
