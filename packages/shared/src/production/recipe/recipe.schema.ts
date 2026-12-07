import { z } from "zod";
import { ITEM_STATUS, ITEM_TYPE, SupplierCurrencyEnumSchema, SupplierSourceEnumSchema } from "../../enums.js";
import { withListWindow, zDate, zQueryNumber } from "../../lib/boundary.js";
import { hasMaxDecimals } from "../../lib/decimal.js";
import { zPaginated } from "../../lib/paginated.js";
import { createReportRequestSchema, ResponseTableReportSchema } from "../../report/report.schema.js";

// Production recipe (BOM) of one FG item (docs/modules/production/recipe/api.md). The FG item and the
// components are addressed by item id: a SKU can hold a slash or a space (README ARC answer 13).

export const PRODUCTION_RECIPE_MAX_LINES = 100;
export const PRODUCTION_RECIPE_DESCRIPTION_MAX_LENGTH = 500;
export const PRODUCTION_RECIPE_SEARCH_MAX_LENGTH = 100;
export const PRODUCTION_RECIPE_RECIPE_STATES = ["all", "with_recipe", "without_recipe"] as const;
export const PRODUCTION_RECIPE_SORT_KEYS = ["sku", "name", "updated_at"] as const;
// BR11: why a stored line is not valid for a new save.
export const PRODUCTION_RECIPE_INVALID_REASONS = ["TRASHED", "OTHERS", "NOT_BOUGHT"] as const;

// BR3: 0.000001 or more, below 1 trillion, at most 6 decimals (Decimal(18,6)). The same rule checks an import cell.
export const ProductionRecipeQuantitySchema = z.number({ message: "Kuantitas wajib berupa angka" })
  .min(0.000001, "Kuantitas minimal 0.000001")
  .lt(1_000_000_000_000, "Kuantitas harus kurang dari 1 triliun")
  .refine(hasMaxDecimals(6), "Kuantitas maksimal 6 angka desimal");
export type ProductionRecipeQuantityDTO = z.infer<typeof ProductionRecipeQuantitySchema>;

// BR37, BR38: absent or null is the item unit; a unit outside the conversion of the component is refused by the service (400).
// The value in the item unit and the unit list are computed by the server, so this strict line refuses them (AB20, S10).
// Exported for the FG item request, which composes it with a new-item line (F2 N1).
export const ProductionRecipeLineInputSchema = z.object({
  component_item_id: z.guid("Bahan tidak valid"),
  quantity: ProductionRecipeQuantitySchema,
  unit_id: z.number().int().positive().nullable().optional(),
  use_size_calc: z.boolean().optional().default(false),
}).strict();
export type ProductionRecipeLineInputDTO = z.input<typeof ProductionRecipeLineInputSchema>;

// BR9: shared by the recipe save and the recipe of the FG item request (F2).
export const ProductionRecipeDescriptionSchema = z.string().trim().max(PRODUCTION_RECIPE_DESCRIPTION_MAX_LENGTH).nullable().optional();
export type ProductionRecipeDescriptionDTO = z.input<typeof ProductionRecipeDescriptionSchema>;

// BR2, BR3, BR4, BR33, BR35. S10: the body carries no actor, status, or total; `.strict()` refuses them.
export const RequestSaveProductionRecipeSchema = z.object({
  // The item `version` the sheet loaded (BR33).
  version: z.number().int().min(1),
  description: ProductionRecipeDescriptionSchema,
  items: z.array(ProductionRecipeLineInputSchema, { message: "Item resep tidak boleh kosong" })
    .min(1, "Resep minimal punya 1 bahan baku")
    .max(PRODUCTION_RECIPE_MAX_LINES, `Resep maksimal ${PRODUCTION_RECIPE_MAX_LINES} bahan`),
}).strict();
export type RequestSaveProductionRecipeDTO = z.input<typeof RequestSaveProductionRecipeSchema>;

export const ParamProductionRecipeSchema = z.object({ item_id: z.guid() });
export type ParamProductionRecipeDTO = z.infer<typeof ParamProductionRecipeSchema>;

const itemStatus = z.enum(ITEM_STATUS);
// BR5: a recipe filter takes the statuses of an item that can have a recipe; NEW_LAUNCHING answers 422.
const recipeStatusFilter = itemStatus.extract(["ACTIVE", "DISCONTINUE"]);

const periodFields = {
  start_month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  start_year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
  horizon: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
};

export const QueryProductionRecipeSchema = withListWindow(z.object({
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1),
  take: zQueryNumber.pipe(z.number().int().min(1).max(100)).default(50),
  recipe_state: z.enum(PRODUCTION_RECIPE_RECIPE_STATES).default("all"),
  // BR13: part of the FG or component SKU or name.
  search: z.string().trim().max(PRODUCTION_RECIPE_SEARCH_MAX_LENGTH).optional(),
  category_id: zQueryNumber.pipe(z.number().int().positive()).optional(),
  // A size VALUE, as the item list (`finish_good_sizes.size` is unique).
  size: zQueryNumber.pipe(z.number().int().positive()).optional(),
  status: recipeStatusFilter.optional(),
  sortBy: z.enum(PRODUCTION_RECIPE_SORT_KEYS).default("updated_at"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
  ...periodFields,
}), { defaultTake: 50 });
export type QueryProductionRecipeDTO = z.input<typeof QueryProductionRecipeSchema>;

// BR6: the component lookup of the edit sheet; `recipe_item_id` excludes the FG item itself.
export const QueryProductionRecipeLookupSchema = withListWindow(z.object({
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1),
  take: zQueryNumber.pipe(z.number().int().min(1).max(50)).default(20),
  search: z.string().trim().max(PRODUCTION_RECIPE_SEARCH_MAX_LENGTH).optional(),
  recipe_item_id: z.guid().optional(),
}), { defaultTake: 20 });
export type QueryProductionRecipeLookupDTO = z.input<typeof QueryProductionRecipeLookupSchema>;

export const QueryProductionRecipeComponentSchema = z.object(periodFields);
export type QueryProductionRecipeComponentDTO = z.input<typeof QueryProductionRecipeComponentSchema>;

// BR28: an amount is a number or "not available yet" (Forecast and Safety Stock have no source on items).
const amountSchema = z.discriminatedUnion("available", [
  z.object({ available: z.literal(true), value: z.number().finite() }),
  z.object({ available: z.literal(false), value: z.null() }),
]);
export const ProductionRecipeAmountSchema = amountSchema;
export type ProductionRecipeAmountDTO = z.infer<typeof ProductionRecipeAmountSchema>;

const monthlyAmountSchema = z.object({
  month: z.number().int().min(1).max(12),
  year: z.number().int(),
  amount: amountSchema,
});
export const ProductionRecipeMonthlySchema = monthlyAmountSchema;
export type ProductionRecipeMonthlyDTO = z.infer<typeof ProductionRecipeMonthlySchema>;

const periodSchema = z.object({
  start_month: z.number().int().min(1).max(12),
  start_year: z.number().int().min(2000).max(2100),
  horizon: z.number().int().min(1).max(12),
});

// The "Sales" months before the anchor month; 0 for a month without rows (BR28).
const salesHistory = z.array(monthlyAmountSchema).length(4);

// BR43: one unit a line can use. `ratio` = item units per one of this unit, as an exact reduced fraction of two digit strings
// (the bigint numerator and denominator). The item unit is first, with 1/1. The client multiplies `quantity × n ÷ d` (AC98).
const digitsAbove0 = z.string().regex(/^[1-9]\d*$/, "Rasio harus berupa angka bulat positif");
export const ProductionRecipeUnitOptionSchema = z.object({
  unit_id: z.number().int().positive(),
  name: z.string(),
  ratio: z.object({ n: digitsAbove0, d: digitsAbove0 }),
});
export type ProductionRecipeUnitOptionDTO = z.infer<typeof ProductionRecipeUnitOptionSchema>;

// BR39: at most 6 decimals, no trailing zeros ("0", "12", "1.436782"); the server rounds the exact value half-up.
const quantityInItemUnitText = z.string().regex(/^(0|[1-9]\d*)(\.\d{0,5}[1-9])?$/, "Nilai dalam satuan item tidak valid");

// The F1 fields are optional so the lock stays additive for the API before the service writes them (L212).
export const ResponseProductionRecipeLineSchema = z.object({
  // The stored line id (`production_recipe_lines.id`): the stable key of a line for a table row (FT08). Optional for the additive lock (H06, L212).
  id: z.number().int().positive().optional(),
  component_item_id: z.guid(),
  component_sku: z.string(),
  component_name: z.string(),
  component_unit: z.string(),
  component_type: z.enum(ITEM_TYPE),
  quantity: z.number(),
  // BR37: null is the item unit. `unit` is the name of the line unit; it equals `component_unit` when `unit_id` is null.
  unit_id: z.number().int().positive().nullable().optional(),
  unit: z.string().optional(),
  quantity_in_item_unit: quantityInItemUnitText.optional(),
  use_size_calc: z.boolean(),
  // BR11: a line whose component left the rules stays visible with `valid = false` and a reason.
  valid: z.boolean(),
  invalid_reason: z.enum(PRODUCTION_RECIPE_INVALID_REASONS).nullable(),
});
export type ResponseProductionRecipeLineDTO = z.infer<typeof ResponseProductionRecipeLineSchema>;

// BR43: the detail and the save response add the unit list of each component. The list keeps the line above.
export const ResponseProductionRecipeDetailLineSchema = ResponseProductionRecipeLineSchema.extend({
  unit_options: z.array(ProductionRecipeUnitOptionSchema).optional(),
});
export type ResponseProductionRecipeDetailLineDTO = z.infer<typeof ResponseProductionRecipeDetailLineSchema>;

// The header of a recipe, without its lines: the detail adds the detail lines, the list adds the plain lines.
const recipeHeaderShape = {
  item_id: z.guid(),
  sku: z.string(),
  name: z.string(),
  unit: z.string(),
  status: itemStatus,
  description: z.string().nullable(),
  line_count: z.number().int().min(0),
  updated_by: z.string().nullable(),
  updated_at: zDate,
  // The item `version` (BR33); the save and the Trash with the recipe send it back.
  version: z.number().int(),
};

export const ResponseProductionRecipeSchema = z.object({
  ...recipeHeaderShape,
  lines: z.array(ResponseProductionRecipeDetailLineSchema),
});
export type ResponseProductionRecipeDTO = z.infer<typeof ResponseProductionRecipeSchema>;

export const ResponseProductionRecipeCalculationSchema = z.object({
  period: periodSchema,
  // True for an ACTIVE FG item; false shows "FG tidak memenuhi syarat" (README BR28).
  eligible: z.boolean(),
  history: salesHistory,
  forecast: amountSchema,
  safety_stock: amountSchema,
});
export type ResponseProductionRecipeCalculationDTO = z.infer<typeof ResponseProductionRecipeCalculationSchema>;

// BR43: the list lines carry the unit fields but no `unit_options`.
export const ResponseProductionRecipeListItemSchema = z.object({
  ...recipeHeaderShape,
  lines: z.array(ResponseProductionRecipeLineSchema),
  calculation: ResponseProductionRecipeCalculationSchema,
});
export type ResponseProductionRecipeListItemDTO = z.infer<typeof ResponseProductionRecipeListItemSchema>;

export const ResponseProductionRecipeListSchema = zPaginated(ResponseProductionRecipeListItemSchema, QueryProductionRecipeSchema);
export type ResponseProductionRecipeListDTO = z.infer<typeof ResponseProductionRecipeListSchema>;

export const ResponseProductionRecipeDeleteSchema = z.object({ message: z.string() });
export type ResponseProductionRecipeDeleteDTO = z.infer<typeof ResponseProductionRecipeDeleteSchema>;

export const ResponseProductionRecipeLookupItemSchema = z.object({
  item_id: z.guid(),
  sku: z.string(),
  name: z.string(),
  unit: z.string(),
  type: z.enum(ITEM_TYPE),
  // BR43: the units the line can pick for this component; absent in an old response.
  unit_options: z.array(ProductionRecipeUnitOptionSchema).optional(),
});
export type ResponseProductionRecipeLookupItemDTO = z.infer<typeof ResponseProductionRecipeLookupItemSchema>;

export const ResponseProductionRecipeLookupListSchema = zPaginated(ResponseProductionRecipeLookupItemSchema);
export type ResponseProductionRecipeLookupListDTO = z.infer<typeof ResponseProductionRecipeLookupListSchema>;

// BR28: the commercial block shows only to an actor with the read key of the component type and the supplier keys.
const commercialSchema = z.object({
  supplier_name: z.string().nullable(),
  source: SupplierSourceEnumSchema.nullable(),
  price: z.number().nullable(),
  currency: SupplierCurrencyEnumSchema.nullable(),
  category: z.string().nullable(),
});

export const ResponseProductionRecipeComponentSchema = z.object({
  component: z.object({
    item_id: z.guid(),
    sku: z.string(),
    name: z.string(),
    unit: z.string(),
    type: z.enum(ITEM_TYPE),
    category: z.string(),
  }),
  period: periodSchema,
  stock: amountSchema,
  total_requirement: amountSchema,
  stock_gap: amountSchema,
  affected_fg_count: z.number().int().min(0),
  allocations: z.array(z.object({
    item_id: z.guid(),
    sku: z.string(),
    name: z.string(),
    history: salesHistory,
    monthly: amountSchema,
    safety_stock: amountSchema,
  })),
  totals: z.object({
    history: salesHistory,
    monthly: amountSchema,
    safety_stock: amountSchema,
  }),
  commercial_access: z.boolean(),
  commercial: commercialSchema.optional(),
});
export type ResponseProductionRecipeComponentDTO = z.infer<typeof ResponseProductionRecipeComponentSchema>;

// BR15, BR21, BR44: the default report columns are the ten columns of the export; they are also the import header keys.
// `unit` is the line unit name (UNIT) and `quantity_item_unit` is the BR39 value in the item unit (QUANTITY RM UNIT).
export const PRODUCTION_RECIPE_REPORT_COLUMN_KEYS = [
  "fg_sku", "fg_name", "fg_unit", "rm_sku", "rm_name", "rm_unit", "quantity", "unit", "quantity_item_unit", "use_size_calc",
] as const;
const reportColumn = z.enum(PRODUCTION_RECIPE_REPORT_COLUMN_KEYS);

// The report query holds filter and sort fields only: no page, take, or visible columns (export-csv).
const reportQuery = z.object({
  recipe_state: z.enum(PRODUCTION_RECIPE_RECIPE_STATES).optional(),
  search: z.string().trim().max(PRODUCTION_RECIPE_SEARCH_MAX_LENGTH).optional(),
  category_id: z.number().int().positive().optional(),
  size: z.number().int().positive().optional(),
  status: recipeStatusFilter.optional(),
  sortBy: z.enum(PRODUCTION_RECIPE_SORT_KEYS).optional(),
  sortOrder: z.enum(["asc", "desc"]).optional(),
}).strict();

export const RequestProductionRecipeReportSchema = createReportRequestSchema(z.guid(), reportQuery, reportColumn);
export type RequestProductionRecipeReportDTO = z.input<typeof RequestProductionRecipeReportSchema>;

export const ResponseProductionRecipeReportSchema = ResponseTableReportSchema.safeExtend({
  columns: z.array(z.object({ key: reportColumn, label: z.string().min(1).max(150) }).strict()).min(1),
});
export type ResponseProductionRecipeReportDTO = z.infer<typeof ResponseProductionRecipeReportSchema>;
