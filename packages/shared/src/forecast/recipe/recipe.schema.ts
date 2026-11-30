import { createReportRequestSchema, ResponseTableReportSchema } from "../../report/report.schema.js";
import { z } from "zod";
import { zDate, zQueryNumber, withListWindow } from "../../lib/boundary.js";
import { hasMaxDecimals } from "../../lib/decimal.js";
import { FGStatusEnumSchema } from "../../enums.js";
import { isForecastPeriodRangeValid, FORECAST_PERIOD_RANGE_ERROR } from "../forecast-period.js";

const RecipeItemInputSchema = z.object({
  rm_slug: z.string().trim().min(1, "RM tidak valid").max(255),
  quantity: z.number({ message: "Kuantitas wajib berupa angka" })
    .min(0.000001, "Kuantitas minimal 0.000001")
    .lt(1_000_000_000_000, "Kuantitas harus kurang dari 1 triliun")
    .refine(hasMaxDecimals(6), "Kuantitas maksimal 6 angka desimal"),
  use_size_calc: z.boolean().optional().default(false),
});

export const RequestFGRecipeSchema = z.object({
  description: z.string().trim().max(500).nullable().optional(),
  items: z.array(RecipeItemInputSchema, { message: "Item resep tidak boleh kosong" })
    .min(1, "Resep minimal punya 1 bahan baku"),
});
export type RequestFGRecipeDTO = z.input<typeof RequestFGRecipeSchema>;

const bomPeriodFields = {
  start_month: zQueryNumber.pipe(z.number().int().min(1).max(12)),
  start_year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)),
  horizon: zQueryNumber.pipe(z.number().int().min(1).max(12)),
};

export const QueryFGRecipeBOMSchema = z.object(bomPeriodFields).transform(value => ({ ...value, horizon: Math.max(4, value.horizon) })).refine(
  (value) => isForecastPeriodRangeValid(value.start_year, value.start_month, value.horizon),
  { message: FORECAST_PERIOD_RANGE_ERROR },
);
export type QueryFGRecipeBOMDTO = z.infer<typeof QueryFGRecipeBOMSchema>;

const bomPeriodSchema = z.object({
  month: z.number().int().min(1).max(12),
  year: z.number().int(),
});

const bomAmountSchema = z.discriminatedUnion("available", [
  z.object({ available: z.literal(true), value: z.number().finite() }),
  z.object({ available: z.literal(false), value: z.null() }),
]);

const bomMonthlySchema = z.object({
  month: bomPeriodSchema.shape.month,
  year: bomPeriodSchema.shape.year,
  amount: bomAmountSchema,
});

export const ResponseFGRecipeBOMSchema = z.object({
  period: QueryFGRecipeBOMSchema,
  eligible: z.boolean(),
  history: z.array(bomMonthlySchema).length(4),
  forecast: z.array(bomMonthlySchema).min(1).max(12),
  safety_stock: bomAmountSchema,
  // Source of safety_stock on this read: FG Forecast active → FORECAST (FC Safety of Forecast FG; a Model
  // M1 row follows rm-model-safety BR1–BR4: ROUND(max(0, Base M1 × (% sistem + % manual) ÷ 100)) on the first
  // month of its run, ROUND(Safety FC) on a later month, and 0 without an fg_safety_stocks row); inactive →
  // AVG_SALES (mean issuance of safety_window_months × FG safety percentage).
  safety_source: z.enum(["FORECAST", "AVG_SALES"]).optional(),
  safety_window_months: z.number().int().min(1).max(12).optional(),
  ingredients: z.array(z.object({
    line_index: z.number().int().nonnegative(),
    rm_slug: z.string(),
    valid: z.boolean(),
    monthly: z.array(bomMonthlySchema).min(1).max(12),
    safety_stock: bomAmountSchema,
  })),
});
export type ResponseFGRecipeBOMDTO = z.infer<typeof ResponseFGRecipeBOMSchema>;

export const ResponseFGRecipeSchema = z.object({
  fg_slug: z.string(),
  fg_code: z.string(),
  fg_name: z.string(),
  fg_unit: z.string().nullable(),
  description: z.string().nullable(),
  items: z.array(z.object({
    rm_slug: z.string(),
    rm_name: z.string(),
    rm_barcode: z.string().nullable(),
    rm_unit: z.string().nullable(),
    quantity: z.number(),
    use_size_calc: z.boolean(),
  })),
  item_count: z.number().int(),
  updated_by: z.string().nullable(),
  updated_at: zDate,
  // Optional so the contract lock stays additive; the server always sends it (BR5).
  fg_status: FGStatusEnumSchema.optional(),
  calculation: ResponseFGRecipeBOMSchema.optional(),
});
export type ResponseFGRecipeDTO = z.infer<typeof ResponseFGRecipeSchema>;

export const ResponseFGRecipeMaterialOptionSchema = z.object({
  slug: z.string(),
  name: z.string(),
  barcode: z.string().nullable(),
});
export type ResponseFGRecipeMaterialOptionDTO = z.infer<typeof ResponseFGRecipeMaterialOptionSchema>;

// Statuses a recipe filter accepts: every FG status except NEW_LAUNCHING, which Prodev owns (BR6).
export const RecipeFgStatusSchema = FGStatusEnumSchema.exclude(["NEW_LAUNCHING"]);
export type RecipeFgStatusDTO = z.infer<typeof RecipeFgStatusSchema>;

// Product filters (Filter dialog); mirror QueryForecastSchema shapes.
const recipeProductFilterFields = {
  category_slug: z.string({ message: "Kategori tidak valid" }).trim().min(1, "Kategori tidak valid").max(100, "Kategori maksimal 100 karakter").optional(),
  fg_status: RecipeFgStatusSchema.optional(),
  size: zQueryNumber.pipe(z.number().int("Ukuran wajib bilangan bulat").positive("Ukuran harus lebih besar dari 0")).optional(),
};

export const QueryFGRecipeSchema = withListWindow(z.object({
  search: z.string().optional(),
  ...recipeProductFilterFields,
  recipe_state: z.enum(["all", "with_recipe", "without_recipe"]).default("all").optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(25).optional(),
  sortBy: z.enum(["fg_name", "fg_code", "updated_at"]).default("updated_at").optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
  start_month: bomPeriodFields.start_month.optional(),
  start_year: bomPeriodFields.start_year.optional(),
  horizon: bomPeriodFields.horizon.optional(),
}));
export type QueryFGRecipeDTO = z.infer<typeof QueryFGRecipeSchema>;

export const QueryFGRecipeExportSchema = z.object({
  recipe_state: z.enum(["with_recipe", "without_recipe"]),
  search: z.string().optional(),
  ...recipeProductFilterFields,
  sortBy: z.enum(["fg_name", "fg_code", "updated_at"]).default("updated_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});
export type QueryFGRecipeExportDTO = z.infer<typeof QueryFGRecipeExportSchema>;

export const ResponseFGRecipeReportSchema = z.object({
  fg_code: z.string(),
  fg_name: z.string(),
  fg_unit: z.string().nullable(),
  description: z.string().nullable(),
  rm_barcode: z.string().nullable(),
  rm_name: z.string().nullable(),
  rm_unit: z.string().nullable(),
  quantity: z.number().nullable(),
  use_size_calc: z.boolean().nullable(),
});
export type ResponseFGRecipeReportDTO = z.infer<typeof ResponseFGRecipeReportSchema>;

export const ParamFGRecipeSchema = z.object({
  fg_slug: z.string().trim().min(1).max(150),
});
export type ParamFGRecipeDTO = z.infer<typeof ParamFGRecipeSchema>;

const recipePaginationFields = {
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().positive(),
  query: QueryFGRecipeSchema,
};
export const ResponseFGRecipeListSchema = z.object({ ...recipePaginationFields, items: z.array(ResponseFGRecipeSchema) });
export type ResponseFGRecipeListDTO = z.infer<typeof ResponseFGRecipeListSchema>;
export const ResponseFGRecipeMaterialListSchema = z.object({ ...recipePaginationFields, items: z.array(ResponseFGRecipeMaterialOptionSchema) });
export type ResponseFGRecipeMaterialListDTO = z.infer<typeof ResponseFGRecipeMaterialListSchema>;
export const ResponseFGRecipeDeleteSchema = z.object({ message: z.string() });
export type ResponseFGRecipeDeleteDTO = z.infer<typeof ResponseFGRecipeDeleteSchema>;

export const FG_RECIPE_TABLE_REPORT_COLUMN_KEYS = ["fg_code", "fg_name", "fg_unit", "description", "item_count", "updated_at", "rm_barcode", "rm_name", "rm_unit", "quantity", "use_size_calc", "bom-safety-stock"] as const;
const recipeTableReportColumn = z.enum(FG_RECIPE_TABLE_REPORT_COLUMN_KEYS);
const recipeTableReportQuery = z.object({
  search: QueryFGRecipeSchema.shape.search,
  category_slug: recipeProductFilterFields.category_slug,
  size: z.number().int().positive().optional(),
  fg_status: recipeProductFilterFields.fg_status,
  recipe_state: QueryFGRecipeSchema.shape.recipe_state,
  sortBy: QueryFGRecipeSchema.shape.sortBy,
  sortOrder: QueryFGRecipeSchema.shape.sortOrder,
  start_month: z.number().int().min(1).max(12).optional(),
  start_year: z.number().int().min(2000).max(2100).optional(),
  horizon: z.number().int().min(1).max(12).transform(value => Math.max(4, value)).optional(),
}).strict().superRefine((query, context) => {
  if (query.start_year !== undefined && query.start_month !== undefined && !isForecastPeriodRangeValid(query.start_year, query.start_month, query.horizon ?? 4)) context.addIssue({ code: "custom", path: ["horizon"], message: FORECAST_PERIOD_RANGE_ERROR });
});
export const RequestFGRecipeTableReportSchema = createReportRequestSchema(z.string().trim().min(1).max(150), recipeTableReportQuery, recipeTableReportColumn);
export type RequestFGRecipeTableReportDTO = z.input<typeof RequestFGRecipeTableReportSchema>;
export const ResponseFGRecipeTableReportSchema = ResponseTableReportSchema.safeExtend({
  columns: z.array(z.object({ key: recipeTableReportColumn, label: z.string().min(1).max(150) }).strict()).min(1),
});
export type ResponseFGRecipeTableReportDTO = z.infer<typeof ResponseFGRecipeTableReportSchema>;
