import { createReportRequestSchema, ResponseTableReportSchema } from "../../../report/report.schema.js";
import { z } from "zod";
import { zDate, zQueryNumber } from "../../../lib/boundary.js";
import { PurchaseExchangeRateSchema, PurchaseQuantitySchema } from "../po.schema.js";
import { SupplierCurrency, SupplierSource } from "../../../enums.js";

export const QueryPurchaseRmCandidateSchema = z.object({
  month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
});
export type QueryPurchaseRmCandidateDTO = z.infer<typeof QueryPurchaseRmCandidateSchema>;
export const ParamPurchaseRmCandidateSchema = z.object({ rm_slug: z.string().trim().min(1).max(255) });
export type ParamPurchaseRmCandidateDTO = z.infer<typeof ParamPurchaseRmCandidateSchema>;
export const ResponsePurchaseRmCandidateSchema = z.object({
  rm_slug: z.string(), rm_code: z.string().nullable(), rm_name: z.string(), uom: z.string().nullable(),
  month: z.number().int(), year: z.number().int(), approved_qty: z.number(),
});
export type ResponsePurchaseRmCandidateDTO = z.infer<typeof ResponsePurchaseRmCandidateSchema>;
export const ResponsePurchaseRmCandidateBucketSchema = z.object({
  rm_slug: z.string(), rm_code: z.string().nullable(), rm_name: z.string(), uom: z.string().nullable(),
  month: z.number().int(), year: z.number().int(), approved_qty: z.number(),
  supplier_slug: z.string(), supplier_name: z.string(), source: z.enum(SupplierSource),
});
export type ResponsePurchaseRmCandidateBucketDTO = z.infer<typeof ResponsePurchaseRmCandidateBucketSchema>;
export const ResponsePurchaseRmSupplierCompareSchema = z.object({
  rm_slug: z.string(), rm_code: z.string().nullable(), rm_name: z.string(), uom: z.string().nullable(),
  suppliers: z.array(z.object({
    supplier_slug: z.string(), supplier_code: z.string(), supplier_name: z.string(), currency: z.enum(SupplierCurrency),
    unit_price: z.number(), min_buy: z.number().nullable(), lead_time: z.number().nullable(), is_preferred: z.boolean(),
  })),
});
export type ResponsePurchaseRmSupplierCompareDTO = z.infer<typeof ResponsePurchaseRmSupplierCompareSchema>;
const CandidateDraftBase = {
  supplier_slug: z.string().trim().min(1).max(255), qty: PurchaseQuantitySchema,
  unit_price: z.number().finite().min(0).max(1_000_000_000)
    .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8, "Maksimal 2 angka desimal"),
};
export const RequestPurchaseRmCandidateDraftActionSchema = z.discriminatedUnion("currency", [
  z.object({ ...CandidateDraftBase, currency: z.literal("IDR") }).strict(),
  ...(["USD", "CNY", "EUR", "JPY"] as const).map((currency) => z.object({
    ...CandidateDraftBase, currency: z.literal(currency), exchange_rate: PurchaseExchangeRateSchema, exchange_rate_date: zDate,
  }).strict()),
]);
export type RequestPurchaseRmCandidateDraftActionDTO = z.input<typeof RequestPurchaseRmCandidateDraftActionSchema>;

const purchaseRmCandidateReportQuery = z.object({
  month: z.number().and(QueryPurchaseRmCandidateSchema.shape.month).optional(),
  year: z.number().and(QueryPurchaseRmCandidateSchema.shape.year).optional(),
}).strict();

export const PURCHASE_RM_CANDIDATE_REPORT_COLUMN_KEYS = ["rm_slug", "rm_code", "rm_name", "uom", "month", "year", "approved_qty", "supplier_slug", "supplier_name", "source"] as const;
const purchaseRmCandidateReportColumns = z.enum(PURCHASE_RM_CANDIDATE_REPORT_COLUMN_KEYS);
export const RequestPurchaseRmCandidateReportSchema = createReportRequestSchema(z.string().trim().min(1).max(255), purchaseRmCandidateReportQuery, purchaseRmCandidateReportColumns);
export type RequestPurchaseRmCandidateReportDTO = z.input<typeof RequestPurchaseRmCandidateReportSchema>;
export const ResponsePurchaseRmCandidateReportSchema = ResponseTableReportSchema.safeExtend({
  columns: z.array(z.object({ key: purchaseRmCandidateReportColumns, label: z.string().min(1).max(150) }).strict()).min(1),
});
export type ResponsePurchaseRmCandidateReportDTO = z.infer<typeof ResponsePurchaseRmCandidateReportSchema>;
