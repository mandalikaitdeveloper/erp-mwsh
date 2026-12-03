import { z } from "zod";
import { zQueryNumber, withListWindow } from "../../lib/boundary.js";
import { createReportRequestSchema, ResponseTableReportSchema } from "../../report/report.schema.js";
import { ResponsePurchaseRmCandidateCorrectionSchema } from "../../purchase/po/candidates/candidates.schema.js";

export const QueryFgRecommendationFieldsSchema = z.object({
  search: z.string().trim().max(100).transform((value) => value || undefined).optional(),
  start_month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  start_year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
  horizon: zQueryNumber.pipe(z.number().int().min(1).max(12)).default(4),
  po_months: zQueryNumber.pipe(z.number().int().min(1).max(12)).default(3),
  page: zQueryNumber.pipe(z.number().int().positive()).optional(),
  take: zQueryNumber.pipe(z.number().int().positive().max(100)).default(20).optional(),
});
export type QueryFgRecommendationFieldsDTO = z.infer<typeof QueryFgRecommendationFieldsSchema>;
export const QueryFgRecommendationSchema = withListWindow(QueryFgRecommendationFieldsSchema, { defaultTake: 20 });
export type QueryFgRecommendationDTO = z.infer<typeof QueryFgRecommendationSchema>;

export const FgRecommendationReportColumnSchema = z.enum([
  "fg_code", "fg_name", "rm_code", "rm_name", "need_months", "fg_need", "shared_bom_total",
  "other_fgs", "net_stock", "physical_stock", "open_po", "recommendation", "work_order_status",
]);
export type FgRecommendationReportColumnDTO = z.infer<typeof FgRecommendationReportColumnSchema>;

export const FgRecommendationReportQuerySchema = QueryFgRecommendationFieldsSchema.omit({ page: true, take: true }).strict();
export type FgRecommendationReportQueryDTO = z.infer<typeof FgRecommendationReportQuerySchema>;
const BaseFgRecommendationReportSchema = createReportRequestSchema(
  z.string().min(1).max(500), FgRecommendationReportQuerySchema, FgRecommendationReportColumnSchema,
);
export const RequestFgRecommendationReportSchema = z.preprocess((value) => {
  if (typeof value !== "object" || value === null || !("scope" in value) || !((value as { scope: unknown }).scope === "SELECTED") || !("selected_ids" in value)) return value;
  const selected = (value as { selected_ids: unknown }).selected_ids;
  return Array.isArray(selected) ? { ...value, selected_ids: [...new Set(selected)] } : value;
}, BaseFgRecommendationReportSchema);
type FgRecommendationReportQueryInput = { search?: string; start_month?: number; start_year?: number; horizon?: number; po_months?: number };
type FgRecommendationReportColumnsDTO = z.infer<typeof FgRecommendationReportColumnSchema>[];
export type RequestFgRecommendationReportDTO =
  | { scope: "ALL"; query?: FgRecommendationReportQueryInput; columns?: FgRecommendationReportColumnsDTO }
  | { scope: "SELECTED"; query?: FgRecommendationReportQueryInput; selected_ids: string[]; columns?: FgRecommendationReportColumnsDTO };

export const ResponseFgRecommendationMonthSchema = z.object({
  month: z.number().int().min(1).max(12), year: z.number().int().min(2000).max(2100),
  amount: z.number().finite().nullable(), forecast_missing: z.boolean(),
});
export type ResponseFgRecommendationMonthDTO = z.infer<typeof ResponseFgRecommendationMonthSchema>;
export const ResponseFgRecommendationRowSchema = z.object({
  row_id: z.string().min(1).max(500),
  fg_slug: z.string(), fg_code: z.string().nullable(), fg_name: z.string(),
  rm_slug: z.string().nullable(), rm_code: z.string().nullable(), rm_name: z.string().nullable(), rm_unit: z.string().nullable(),
  placeholder: z.boolean(), monthly: z.array(ResponseFgRecommendationMonthSchema).max(12),
  fg_need: z.number().finite().nullable(), fg_forecast_missing: z.boolean(),
  shared_bom_total: z.number().finite().nullable(), shared_total_incomplete: z.boolean(),
  other_fgs: z.array(z.object({ code: z.string().nullable(), name: z.string() })).max(10000),
  net_stock: z.number().finite().nullable(), physical_stock: z.number().finite().nullable(), open_po: z.number().finite().nullable(),
  recommendation: z.number().finite().nullable(), work_order_status: z.enum(["DRAFT", "APPROVED"]).nullable(),
  work_order_id: z.number().int().positive().nullable(), work_order_version: z.number().int().positive().nullable(), work_order_quantity: z.number().nullable(),
  correction: ResponsePurchaseRmCandidateCorrectionSchema.nullable(),
  purchase_category: z.enum(["FRAGRANCE", "IMPORT", "LOCAL"]).nullable(),
});
export const ResponseFgRecommendationSchema = z.object({
  items: ResponseFgRecommendationRowSchema.array(), total: z.number().int().nonnegative(),
  page: z.number().int().positive(), take: z.number().int().positive(), query: QueryFgRecommendationSchema,
});
export type ResponseFgRecommendationDTO = z.infer<typeof ResponseFgRecommendationSchema>;
export type ResponseFgRecommendationRowDTO = z.infer<typeof ResponseFgRecommendationRowSchema>;
export const ResponseFgRecommendationReportSchema = ResponseTableReportSchema;
export type ResponseFgRecommendationReportDTO = z.infer<typeof ResponseFgRecommendationReportSchema>;
