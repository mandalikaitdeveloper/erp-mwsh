import { z } from "zod";

export const ParamSupplierSheetSchema = z.object({
  slug: z.string().trim().min(1, "Slug supplier tidak valid"),
});
export type ParamSupplierSheetDTO = z.input<typeof ParamSupplierSheetSchema>;

export type SupplierResyncAllProgress = {
  synced: number;
  total: number;
  percent: number;
};

export type ResponseEnqueueSupplierSheetSyncDTO = {
  slug: string;
  jobId: string;
  state: "queued";
};

export type ResponseResyncFailedSupplierSheetDTO = {
  enqueued: number;
  total: number;
};

export const ResponseResyncAllSupplierSheetSchema = z.object({
  jobId: z.string(),
  state: z.string(),
});
export type ResponseResyncAllSupplierSheetDTO = z.infer<typeof ResponseResyncAllSupplierSheetSchema>;

export const ResponseSupplierSheetResyncAllStatusSchema = z.object({
  jobId: z.string(),
  state: z.string(),
  synced: z.number(),
  total: z.number(),
  percent: z.number(),
});
export type ResponseSupplierSheetResyncAllStatusDTO = z.infer<typeof ResponseSupplierSheetResyncAllStatusSchema>;
