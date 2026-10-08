import { createReportRequestSchema, ResponseTableReportSchema } from "../../../report/report.schema.js";
import { isForecastPeriodRangeValid, FORECAST_PERIOD_RANGE_ERROR } from "../../forecast-period.js";
import { z } from "zod";
import { SupplierCurrency } from "../../../enums.js";
import {
  QueryFGRecipeBOMSchema,
  ResponseFGRecipeBOMSchema,
} from "../recipe.schema.js";

export const QueryRecipeMaterialSchema = QueryFGRecipeBOMSchema;
export type QueryRecipeMaterialDTO = z.infer<typeof QueryRecipeMaterialSchema>;

export const ParamRecipeMaterialSchema = z.object({
  rm_slug: z.string().trim().min(1).max(255),
});
export type ParamRecipeMaterialDTO = z.infer<typeof ParamRecipeMaterialSchema>;

const commercialSchema = z.object({
  supplier: z.string().nullable(),
  category: z.string().nullable(),
  source: z.string().nullable(),
  price: z.number().finite().nullable(),
  currency: z.enum(SupplierCurrency).nullable(),
});

const totalsEntrySchema = z.object({
  month: z.number().int().min(1).max(12),
  year: z.number().int(),
  value: z.number().finite(),
  complete: z.boolean(),
});

const allocationSchema = z.object({
  fg_slug: z.string(),
  fg_code: z.string(),
  fg_name: z.string(),
  history: ResponseFGRecipeBOMSchema.shape.history,
  monthly: ResponseFGRecipeBOMSchema.shape.forecast,
  safety_stock: ResponseFGRecipeBOMSchema.shape.safety_stock,
});

const materialFields = {
  material: z.object({
    slug: z.string(),
    barcode: z.string().nullable(),
    name: z.string(),
    unit: z.string().nullable(),
  }),
  period: QueryFGRecipeBOMSchema,
  stock: z.number().finite(),
  total_requirement: z.number().finite(),
  stock_gap: z.number().finite(),
  complete: z.boolean(),
  affected_fg_count: z.number().int().nonnegative(),
  allocations: z.array(allocationSchema),
  totals: z.object({
    history: z.array(totalsEntrySchema),
    monthly: z.array(totalsEntrySchema),
    safety_stock: z.object({ value: z.number().finite(), complete: z.boolean() }),
  }),
};

export const ResponseRecipeMaterialSchema = z.discriminatedUnion("commercial_access", [
  z.object({ ...materialFields, commercial_access: z.literal(false) }).strict(),
  z.object({ ...materialFields, commercial_access: z.literal(true), commercial: commercialSchema }).strict(),
]);
export type ResponseRecipeMaterialDTO = z.infer<typeof ResponseRecipeMaterialSchema>;

export const RECIPE_MATERIAL_REPORT_COLUMN_KEYS = ["fg_code", "fg_name", "safety_stock", "supplier", "category", "source", "price", "currency"] as const;
const materialReportColumn = z.union([
  z.enum(RECIPE_MATERIAL_REPORT_COLUMN_KEYS),
  z.templateLiteral([z.enum(["history", "forecast"]), ":", z.number(), ":", z.number()])
    .refine(key => /^(history:(1999|20[0-9]{2}|2100)|forecast:(20[0-9]{2}|2100)):([1-9]|1[0-2])$/.test(key), "Invalid material period column"),
]);
const materialReportQuery = z.object({
  start_month: z.number().int().min(1).max(12),
  start_year: z.number().int().min(2000).max(2100),
  horizon: z.number().int().min(1).max(12).transform(value => Math.max(4, value)),
}).strict().refine(query => isForecastPeriodRangeValid(query.start_year, query.start_month, query.horizon), { message: FORECAST_PERIOD_RANGE_ERROR });
export const RequestRecipeMaterialReportSchema = createReportRequestSchema(z.string().trim().min(1).max(150), materialReportQuery, materialReportColumn)
  .superRefine((request, context) => {
    if (!request.query) context.addIssue({ code: "custom", path: ["query"], message: "Material reports require an explicit BOM period" });
  });
export type RequestRecipeMaterialReportDTO = z.input<typeof RequestRecipeMaterialReportSchema>;

const materialTableReportFields = {
  columns: z.array(z.object({ key: materialReportColumn, label: z.string().min(1).max(150) }).strict()).min(1),
  material: materialFields.material,
  period: materialReportQuery,
  stock: materialFields.stock,
  total_requirement: materialFields.total_requirement,
  stock_gap: materialFields.stock_gap,
  complete: materialFields.complete,
  affected_fg_count: materialFields.affected_fg_count,
  totals: materialFields.totals,
};
export const ResponseRecipeMaterialReportSchema = z.discriminatedUnion("commercial_access", [
  ResponseTableReportSchema.safeExtend({ ...materialTableReportFields, commercial_access: z.literal(false) }),
  ResponseTableReportSchema.safeExtend({ ...materialTableReportFields, commercial_access: z.literal(true), commercial: commercialSchema }),
]).superRefine((report, context) => {
  const restricted = new Set(["supplier", "category", "source", "price", "currency"]);
  const dynamic = new Set([
    ...report.totals.history.map(period => `history:${period.year}:${period.month}`),
    ...report.totals.monthly.map(period => `forecast:${period.year}:${period.month}`),
  ]);
  report.columns.forEach((column, index) => {
    if ((!report.commercial_access && restricted.has(column.key)) || (column.key.includes(":") && !dynamic.has(column.key))) context.addIssue({ code: "custom", path: ["columns", index, "key"], message: "Unavailable material report column" });
  });
  for (const [field, periods] of [["history", report.totals.history], ["monthly", report.totals.monthly]] as const) {
    if (new Set(periods.map(period => `${period.year}:${period.month}`)).size !== periods.length) context.addIssue({ code: "custom", path: ["totals", field], message: "Periods must be unique" });
  }
  if (report.affected_fg_count !== report.total) context.addIssue({ code: "custom", path: ["affected_fg_count"], message: "Allocation count must match report rows" });
});
export type ResponseRecipeMaterialReportDTO = z.infer<typeof ResponseRecipeMaterialReportSchema>;
