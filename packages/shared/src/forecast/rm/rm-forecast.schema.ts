import { createReportRequestSchema, ResponseTableReportSchema } from "../../report/report.schema.js";
import { isForecastPeriodRangeValid, FORECAST_PERIOD_RANGE_ERROR } from "../forecast-period.js";
import { z } from "zod";
import { validateForecastModelProjection } from "../model-label.js";
import {
  ForecastModelEnumSchema,
  ForecastRunModelEnumSchema,
  ForecastStatusEnumSchema,
  ForecastTrendEnumSchema,
} from "../../enums.js";
import { zDate, zQueryBool, zQueryNumber, withListWindow } from "../../lib/boundary.js";
import { PeriodMonthSchema } from "../../lib/period-month.js";
import { Decimal18x2Schema } from "./rm-forecast.numeric.js";
import { RmPlanningQueryFields, ResponseRmPlanningSchema, RmPlanningColumnSchema } from "./rm-planning.schema.js";
import { ResponseRmNoteSchema } from "./note.schema.js";

export const RequestForecastRmSchema = z.object({
  rm_slug: z.string().trim().min(1).max(150).optional(),
  rm_slugs: z.array(z.string().trim().min(1).max(150)).min(1).max(500).optional(),
  start_month: z.number().int().min(1).max(12).optional(),
  start_year: z.number().int().min(2000).max(2100).optional(),
  horizon: z.number().int().min(1).max(12).optional(),
  model_used: ForecastRunModelEnumSchema.optional(),
  month: z.number().int().min(1).max(12).optional(),
  year: z.number().int().min(2000).max(2100).optional(),
  total_need_horizon: z.number().int().min(1).max(12).optional(),
  final_forecast: Decimal18x2Schema.optional(),
  additional_ratio: z.number().min(-100).max(999.99).optional(),
  add_ss_ratio: z.number().min(-100).max(999.99).optional(),
  work_order_quantity: Decimal18x2Schema.optional(),
  safety_percentage: z.number().min(0).max(999.99).optional(),
});
export type RequestForecastRmDTO = z.input<typeof RequestForecastRmSchema>;

// Unrefined fields: derive `.pick`, `.omit`, or `.partial` from this object (ADR 0013).
export const QueryForecastRmFieldsSchema = z.object({
  search: z.string().trim().max(100).transform((value) => value || undefined).optional(),
  status: ForecastStatusEnumSchema.optional(),
  sortBy: z.enum(["code", "need_produce"]).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
  page: zQueryNumber.pipe(z.number().int().positive()).optional(),
  take: zQueryNumber.pipe(z.number().int().positive().max(500)).optional(),
  horizon: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  // Reports and exports only: the Sales History months the screen shows (display filter of
  // Forecast FG). Absent → the months of Forecast Settings. Never changes a calculation.
  sales_history_view: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  start_month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  start_year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
  // `month`/`year` are supplied by RmPlanningQueryFields below (single source).
  // Jumlah kolom bulan Open PO yang dirender, inklusif bulan anchor. Murni state UI:
  // `QueryForecastRmSchema` juga dipakai sebagai `validateSearch` route FE, jadi field ini
  // hidup di URL. Backend sengaja MENGABAIKANNYA — window bulanan ditentukan cap 24 bulan
  // historis di SQL, bukan oleh nilai ini. Default 3 diterapkan di FE `normalizeForecastRmQuery`.
  po_months: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  is_others: zQueryBool.optional(),
  // Recommendation Sementara: FG needs without Safety Stock Toko and Gudang, with the Top 6 safety boost.
  temporary_view: zQueryBool.optional(),
  ...RmPlanningQueryFields,
});
export type QueryForecastRmFieldsDTO = z.infer<typeof QueryForecastRmFieldsSchema>;
export const QueryForecastRmSchema = withListWindow(QueryForecastRmFieldsSchema, { defaultTake: 25 });
export type QueryForecastRmDTO = z.infer<typeof QueryForecastRmSchema>;

export const ParamForecastRmSchema = z.object({
  rm_slug: z.string().trim().min(1).max(150),
});
export type ParamForecastRmDTO = z.infer<typeof ParamForecastRmSchema>;

const forecastRmSalesHistorySchema = z.object({
  month: z.number(),
  year: z.number(),
  actual_sales: z.number(),
  // Additive (issuance-mode BR10): actual_sales = rm_issuance + bom_usage. The API always fills both.
  rm_issuance: z.number().optional(),
  bom_usage: z.number().optional(),
});

const forecastRmMonthlyDataSchema = z.object({
  month: z.number(),
  year: z.number(),
  base_forecast: z.number(),
  final_forecast: z.number().nullable(),
  trend: ForecastTrendEnumSchema,
  status: ForecastStatusEnumSchema.nullable(),
  is_actionable: z.boolean(),
  additional_ratio: z.number(),
  safety_stock_ratio: z.number(),
  add_ss_ratio: z.number(),
  system_ratio: z.number(),
  model_used: ForecastModelEnumSchema.nullable(),
  actual_sales: z.number().nullable(),
  need_buy: z.boolean(),
  // Additive: buffer percentage applied to this month (null = none) and the quantity it added.
  buffer_percentage: z.number().nullable().optional(),
  buffer_quantity: z.number().optional(),
});

const forecastRmSafetyStockSummarySchema = z.object({
  safety_stock_quantity: z.number().nullable(),
  safety_stock_ratio: z.number().nullable(),
  mean_absolute_error: z.number().nullable(),
  last_updated: zDate.nullable(),
});

const forecastRmOpenPoMonthSchema = z.object({
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100),
  quantity: z.number().nonnegative(),
});

const forecastRmWorkOrderPoGapSchema = z.object({
  month: z.number().int().min(1).max(12),
  year: z.number().int().min(2000).max(2100),
  work_order_quantity: z.number().finite().nonnegative(),
  po_quantity: z.number().finite().nonnegative(),
});

export const ResponseForecastRmWorkOrderSchema = z.object({
  status: z.enum(["DRAFT", "APPROVED"]),
  quantity: z.number().min(0),
  id: z.number().int().positive().optional(), version: z.number().int().positive().optional(),
  approved_by: z.string().nullable().optional(), approved_at: zDate.nullable().optional(),
});
export type ResponseForecastRmWorkOrderDTO = z.infer<
  typeof ResponseForecastRmWorkOrderSchema
>;

export const ResponseForecastRmSchema = z.object({
  rm_slug: z.string().trim().min(1).max(150),
  rm_code: z.string().nullable(),
  rm_name: z.string(),
  // Additive: RM stock unit name (for example KG). Optional so existing responses still parse.
  uom: z.string().nullable().optional(),
  // Additive: HOLD + GOOD in QC warehouses for the read month ("Di QC"); it lowers the recommendation.
  in_qc_quantity: z.number().optional(),
  z_value: z.number(),
  lead_time: z.number().nullable(),
  moq: z.number(),
  current_stock: z.number(),
  // Additive (rm-stock BR9): the latest earlier operational GOOD balance, set only when the read
  // month has no operational stock row for this RM. Null on a Kertas Tester member row.
  stock_last_balance: z.object({ period_month: PeriodMonthSchema, qty: z.number() }).nullable().optional(),
  need_produce: z.number(),
  total_forecast: z.number(),
  safety_stock: z.number(),
  total_demand: z.number(),
  add_ss_ratio: z.number(),
  safety_percentage: z.number(),
  mape: z.number().nonnegative().nullable(),
  // The screen reads return 13 months (M−13 to M−1); the web shows the months of the Forecast FG display filter.
  sales_history: z.array(forecastRmSalesHistorySchema).min(1).max(13),
  monthly_data: z.array(forecastRmMonthlyDataSchema),
  safety_stock_summary: forecastRmSafetyStockSummarySchema.nullable(),
  recipe_safety_stock_avg: z.number(),
  effective_safety_stock: z.number(),
  total_need: z.number(),
  total_need_horizon_effective: z.number().int().min(1).max(12),
  net_stock: z.number(),
  open_po_quantity: z.number().nonnegative(),
  // Sparse: hanya bulan dengan quantity > 0, dibatasi 24 bulan historis + 12 horizon.
  open_po_monthly: z.array(forecastRmOpenPoMonthSchema).max(36),
  // Additive, sparse: only months where the approved Work Order quantity differs from the PO quantity.
  work_order_po_gaps: z.array(forecastRmWorkOrderPoGapSchema).max(36).optional(),
  available_stock: z.number(),
  recommendation_quantity: z.number().nonnegative(),
  total_need_horizon: z.number().int().min(1).max(12).nullable(),
  work_order_status: z.enum(["DRAFT", "APPROVED"]).nullable(),
  work_order_quantity: z.number().nullable(),
  work_order_id: z.number().int().positive().nullable().optional(),
  work_order_version: z.number().int().positive().nullable().optional(),
  work_order_approved_by: z.string().nullable().optional(),
  work_order_approved_at: zDate.nullable().optional(),
  recommendation_correction: z.object({
    quantity: z.number().nonnegative().nullable(), reason: z.string().nullable(),
    version: z.number().int().nonnegative(), updated_by: z.string().nullable(), updated_at: zDate.nullable(),
  }).nullable().optional(),
  planning: ResponseRmPlanningSchema.optional(),
  // Additive: the buffer applied to the monthly forecast of this row; null or absent = none.
  forecast_buffer: z.object({ name: z.string().nullable(), percentage: z.number() }).nullable().optional(),
  // Additive (BR8): "Cadangan Prodev", the part of the supply that open Prodev Work Orders hold. Shown only when above 0.
  prodev_reservation: z.number().finite().nonnegative().optional(),
  // Additive (rm-notes BR1): the note of this RM for the read month; null = none.
  note: ResponseRmNoteSchema.nullable().optional(),
  // Additive (paired-fg-stock PS1, PS3, PS7): present only under PS1. `current_stock` is rm_stock + fg_stock;
  // fg_stock is the FG contribution in RM units (opening FG stock × the paired line multiplier).
  paired_fg_stock: z.object({ fg_code: z.string(), rm_stock: z.number(), fg_stock: z.number() }).optional(),
  // Additive (issuance-mode BR15): true for an Others RM, which no run computes and the planner edits by hand.
  is_others: z.boolean().optional(),
});
export type ResponseForecastRmDTO = z.infer<typeof ResponseForecastRmSchema>;

// Canonical RM list response. Previously only the frontend assembled this shape;
// it now lives in the shared contract.
export const ResponseForecastRmListSchema = z.object({
  items: ResponseForecastRmSchema.array(),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().positive(),
  query: QueryForecastRmSchema,
  period_finalized: z.boolean().optional(),
});
export type ResponseForecastRmListDTO = z.infer<typeof ResponseForecastRmListSchema>;

export const QueryForecastRmOpenPoSchema = withListWindow(z.object({
  month: zQueryNumber.pipe(z.number().int().min(1).max(12)),
  year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)),
  page: zQueryNumber.pipe(z.number().int().positive()).optional(),
  take: zQueryNumber.pipe(z.number().int().positive().max(100)).optional(),
}));
export type QueryForecastRmOpenPoDTO = z.infer<typeof QueryForecastRmOpenPoSchema>;

export const ParamForecastRmOpenPoSchema = z.object({
  rm_slug: z.string().trim().min(1).max(150),
});
export type ParamForecastRmOpenPoDTO = z.infer<typeof ParamForecastRmOpenPoSchema>;

export const ResponseForecastRmOpenPoSchema = z.object({
  po_slug: z.string(),
  po_number: z.string().nullable(),
  po_status: z.enum(["ORDERED", "PARTIALLY_RECEIVED"]),
  po_date: zDate,
  expected_delivery_date: zDate.nullable(),
  supplier_name: z.string(),
  // ordered_qty sudah net dari cancelled_qty. open_qty adalah angka otoritatif;
  // selisih (ordered - received - open) adalah missing_qty yang tidak diekspos.
  ordered_qty: z.number().nonnegative(),
  received_qty: z.number().nonnegative(),
  open_qty: z.number().nonnegative(),
  uom: z.string().nullable(),
});
export type ResponseForecastRmOpenPoDTO = z.infer<typeof ResponseForecastRmOpenPoSchema>;

export const ResponseForecastRmRunSchema = z.object({
  message: z.string(),
  processed_rm_count: z.number().int().nonnegative(),
  processed_record_count: z.number().int().nonnegative(),
  skipped_rm_count: z.number().int().nonnegative(),
  skipped_rms: z.array(z.string()),
});
export type ResponseForecastRmRunDTO = z.infer<typeof ResponseForecastRmRunSchema>;

export const ResponseForecastRmRunEnqueueSchema = z.object({
  jobId: z.string().min(1),
  state: z.literal("queued"),
});
export type ResponseForecastRmRunEnqueueDTO = z.infer<typeof ResponseForecastRmRunEnqueueSchema>;

const forecastRmRunProgressSchema = z.object({
    processed_rm_count: z.number().int().nonnegative(),
    processed_record_count: z.number().int().nonnegative(),
});
export const ResponseForecastRmRunStatusSchema = z.discriminatedUnion("state", [
  z.object({ jobId: z.string().min(1), state: z.literal("queued"), progress: forecastRmRunProgressSchema }),
  z.object({ jobId: z.string().min(1), state: z.literal("active"), progress: forecastRmRunProgressSchema }),
  z.object({ jobId: z.string().min(1), state: z.literal("completed"), progress: forecastRmRunProgressSchema, result: ResponseForecastRmRunSchema }),
  z.object({ jobId: z.string().min(1), state: z.literal("failed"), progress: forecastRmRunProgressSchema, error: z.string().min(1) }),
]);
export type ResponseForecastRmRunStatusDTO = z.infer<typeof ResponseForecastRmRunStatusSchema>;

export const ResponseForecastRmMutationSchema = z.object({ message: z.string() });
export type ResponseForecastRmMutationDTO = z.infer<typeof ResponseForecastRmMutationSchema>;

export const ResponseForecastRmCountSchema = z.object({
  count: z.number().int().nonnegative(),
});
export type ResponseForecastRmCountDTO = z.infer<typeof ResponseForecastRmCountSchema>;

export const ResponseForecastRmResetSchema = z.object({
  forecast: z.number().int().nonnegative(),
  safety_stock: z.number().int().nonnegative(),
  skipped_count: z.number().int().nonnegative(),
});
export type ResponseForecastRmResetDTO = z.infer<typeof ResponseForecastRmResetSchema>;

export const RMWorkOrderStatusSchema = z.enum(["DRAFT", "APPROVED"]);
export type RMWorkOrderStatusDTO = z.infer<typeof RMWorkOrderStatusSchema>;
export const RMWorkOrderCoverageSchema = z.enum(["OPEN", "RESERVED", "COVERED"]);
export type RMWorkOrderCoverageDTO = z.infer<typeof RMWorkOrderCoverageSchema>;
// The service applies `take ?? 25`, so the list window counts 25 when `take` is missing.
export const ForecastRmWorkOrderQuerySchema = withListWindow(z.object({
  search: z.string().trim().max(100).transform((value) => value || undefined).optional(),
  status: RMWorkOrderStatusSchema.optional(),
  coverage: RMWorkOrderCoverageSchema.optional(),
  rm_slug: z.string().trim().min(1).max(150).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
  page: zQueryNumber.pipe(z.number().int().positive()).optional(),
  take: zQueryNumber.pipe(z.number().int().positive().max(100)).default(25).optional(),
  horizon: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  start_month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  start_year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
  month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
  po_months: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
}), { defaultTake: 25 });
export type ForecastRmWorkOrderQueryDTO = z.infer<typeof ForecastRmWorkOrderQuerySchema>;
export const ResponseForecastRmWorkOrderListItemSchema = z.object({
  work_order_id: z.number().int().positive(),
  rm_slug: z.string(), rm_code: z.string().nullable(), rm_name: z.string(), uom: z.string().nullable(),
  month: z.number().int().min(1).max(12), year: z.number().int().min(2000).max(2100),
  status: RMWorkOrderStatusSchema,
  approved_qty: z.number().nonnegative(), draft_reserved_qty: z.number().nonnegative(),
  ordered_covered_qty: z.number().nonnegative(), reserved_qty: z.number().nonnegative(),
  remaining_qty: z.number().nonnegative(), coverage: RMWorkOrderCoverageSchema,
  preferred_supplier: z.object({
    slug: z.string(), code: z.string(), name: z.string(),
    currency: z.enum(["IDR", "USD", "CNY", "EUR", "JPY"]),
    unit_price: z.number().nonnegative(), min_buy: z.number().nonnegative().nullable(),
    lead_time: z.number().int().nonnegative().nullable(),
  }).nullable(),
});
export type ResponseForecastRmWorkOrderListItemDTO = z.infer<typeof ResponseForecastRmWorkOrderListItemSchema>;

const rmReportPeriod = z.object({ month: z.number().int().min(1).max(12), year: z.number().int().min(2000).max(2100) }).strict();
const rmReportColumn = z.union([
  RmPlanningColumnSchema,
  z.templateLiteral([z.enum(["sales-history", "forecast-values", "open_po_monthly"]), ":", z.number(), ":", z.number()])
    .refine(key => /^(sales-history:(1999|20[0-9]{2}|2100)|forecast-values:(20[0-9]{2}|2100)|open_po_monthly:(1998|1999|20[0-9]{2}|2100)):([1-9]|1[0-2])$/.test(key), "Invalid RM period column"),
]);
const rmReportQuery = z.object({
  search: QueryForecastRmSchema.shape.search,
  status: QueryForecastRmSchema.shape.status,
  sortBy: QueryForecastRmSchema.shape.sortBy,
  sortOrder: QueryForecastRmSchema.shape.sortOrder,
  group: QueryForecastRmSchema.shape.group,
  visibility: QueryForecastRmSchema.shape.visibility,
  work_order_review: QueryForecastRmSchema.shape.work_order_review,
  category_slugs: QueryForecastRmSchema.shape.category_slugs,
  export_mode: QueryForecastRmSchema.shape.export_mode,
  horizon: z.number().int().min(1).max(12).optional(),
  sales_history_view: z.number().int().min(1).max(12).optional(),
  start_month: z.number().int().min(1).max(12).optional(),
  start_year: z.number().int().min(2000).max(2100).optional(),
  month: z.number().int().min(1).max(12).optional(),
  year: z.number().int().min(2000).max(2100).optional(),
  po_months: z.number().int().min(1).max(12).optional(),
  is_others: z.boolean().optional(),
  temporary_view: z.boolean().optional(),
}).strict().superRefine((query, context) => {
  const year = query.start_year ?? query.year;
  const month = query.start_month ?? query.month;
  if (year !== undefined && month !== undefined && !isForecastPeriodRangeValid(year, month, query.horizon ?? 4)) context.addIssue({ code: "custom", path: ["horizon"], message: FORECAST_PERIOD_RANGE_ERROR });
});
export const RequestForecastRmReportSchema = createReportRequestSchema(z.string().trim().min(1).max(150), rmReportQuery, rmReportColumn);
export type RequestForecastRmReportDTO = z.input<typeof RequestForecastRmReportSchema>;

const rmPrintReportColumn = z.union([rmReportColumn, z.literal("model_used")]);
export const RequestForecastRmPrintReportSchema = createReportRequestSchema(z.string().trim().min(1).max(150), rmReportQuery, rmPrintReportColumn)
  .refine(({ columns }) => !columns?.includes("model_used") || columns.includes("rm_name"), {
    path: ["columns"],
    message: "Model requires the name column",
  });
export type RequestForecastRmPrintReportDTO = z.input<typeof RequestForecastRmPrintReportSchema>;

const rmTableReport = ResponseTableReportSchema.safeExtend({
  columns: z.array(z.object({ key: rmPrintReportColumn, label: z.string().min(1).max(150) }).strict()).min(1),
  periods: z.array(rmReportPeriod).max(12),
  history_periods: z.array(z.object({ month: z.number().int().min(1).max(12), year: z.number().int().min(1999).max(2100) }).strict()).max(12),
  po_periods: z.array(z.object({ month: z.number().int().min(1).max(12), year: z.number().int().min(1998).max(2100) }).strict()).max(36),
  group: RmPlanningQueryFields.group,
  visibility: RmPlanningQueryFields.visibility,
  source_modes: z.array(z.enum(["FG_BOM", "RM_ENGINE"])).max(2).optional(),
  presentation: z.array(z.object({
    rm_code: z.string().nullable(),
    effective_horizon: z.number().int().min(1).max(12).nullable(),
    need_purchase_sign: z.enum(["positive", "negative", "zero"]),
    forecast_cells: z.array(rmReportPeriod.extend({
      in_horizon: z.boolean(), manual_override: z.boolean(), allocation_shortage: z.boolean(),
    }).strict()).max(12),
  }).strict()).max(50000).optional(),
}).superRefine((report, context) => {
  if (report.presentation !== undefined) {
    if (report.presentation.length !== report.rows.length) context.addIssue({ code: "custom", path: ["presentation"], message: "Presentation must align with report rows" });
    const periods = new Set(report.periods.map(period => `${period.year}:${period.month}`));
    report.presentation.forEach((row, index) => {
      const keys = row.forecast_cells.map(cell => `${cell.year}:${cell.month}`);
      if (new Set(keys).size !== keys.length || keys.some(key => !periods.has(key))) context.addIssue({ code: "custom", path: ["presentation", index, "forecast_cells"], message: "Presentation periods must be unique declared forecast periods" });
    });
  }
  if (report.source_modes && new Set(report.source_modes).size !== report.source_modes.length) context.addIssue({ code: "custom", path: ["source_modes"], message: "Source modes must be unique" });
  for (const [field, periods] of [["periods", report.periods], ["history_periods", report.history_periods], ["po_periods", report.po_periods]] as const) {
    if (new Set(periods.map(period => `${period.year}:${period.month}`)).size !== periods.length) context.addIssue({ code: "custom", path: [field], message: "Periods must be unique" });
  }
  const dynamic = new Set([
    ...report.periods.map(period => `forecast-values:${period.year}:${period.month}`),
    ...report.history_periods.map(period => `sales-history:${period.year}:${period.month}`),
    ...report.po_periods.map(period => `open_po_monthly:${period.year}:${period.month}`),
  ]);
  report.columns.forEach((column, index) => {
    if (column.key.includes(":") && !dynamic.has(column.key)) context.addIssue({ code: "custom", path: ["columns", index, "key"], message: "Unknown RM period column" });
  });
});
export const ResponseForecastRmReportSchema = rmTableReport.safeExtend({
  columns: z.array(z.object({ key: rmReportColumn, label: z.string().min(1).max(150) }).strict()).min(1),
});
export type ResponseForecastRmReportDTO = z.infer<typeof ResponseForecastRmReportSchema>;
export const ResponseForecastRmPrintReportSchema = rmTableReport.superRefine(validateForecastModelProjection);
export type ResponseForecastRmPrintReportDTO = z.infer<typeof ResponseForecastRmPrintReportSchema>;
