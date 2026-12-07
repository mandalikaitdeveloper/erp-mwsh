import { z } from "zod";
import { ProductionRecipeQuantitySchema } from "../recipe.schema.js";

// Import of production recipes (docs/modules/production/recipe/api.md → CSV and import format, README BR16 to BR21).
// The key columns are the SKUs of the items. The headers `FG CODE` and `RM BARCODE` are not accepted (BR21).

// The export headers (BR15, BR44) in the order of `PRODUCTION_RECIPE_REPORT_COLUMN_KEYS`: a new export imports again.
export const PRODUCTION_RECIPE_IMPORT_HEADERS = {
  fg_sku: "FG SKU",
  fg_name: "FG NAME",
  fg_unit: "FG UNIT",
  rm_sku: "RM SKU",
  rm_name: "RM NAME",
  rm_unit: "RM UNIT",
  quantity: "QUANTITY",
  unit: "UNIT",
  quantity_item_unit: "QUANTITY RM UNIT",
  use_size_calc: "USE SIZE CALC",
} as const;

export const PRODUCTION_RECIPE_IMPORT_REQUIRED_HEADERS = ["FG SKU", "RM SKU", "QUANTITY", "USE SIZE CALC"] as const;

// Read when present; an absent column or an empty cell means the item unit (BR45).
export const PRODUCTION_RECIPE_IMPORT_OPTIONAL_HEADERS = ["UNIT"] as const;

// Accepted and ignored, so an old export and a new export both import (BR21, BR45). The description stays in the editor.
// `QUANTITY RM UNIT` is the computed value in the item unit; the import never reads it.
export const PRODUCTION_RECIPE_IMPORT_IGNORED_HEADERS = ["DESCRIPTION", "FG NAME", "FG UNIT", "RM NAME", "RM UNIT", "QUANTITY RM UNIT"] as const;

export const ProductionRecipeImportModeSchema = z.enum(["replace", "append"]);
export type ProductionRecipeImportModeDTO = z.infer<typeof ProductionRecipeImportModeSchema>;

export const ProductionRecipeImportStateSchema = z.enum(["queued", "active", "completed", "failed"]);
export type ProductionRecipeImportStateDTO = z.infer<typeof ProductionRecipeImportStateSchema>;

// The group key is the trimmed FG SKU, at most 255 characters (api.md). A longer or empty one is an orphan row error.
const skuCell = z.string().trim().min(1).max(255);
const quantityCell = z.string().trim()
  .regex(/^\d+(?:\.\d{1,6})?$/, "Kuantitas harus berupa angka dengan maksimal 6 desimal")
  .transform(Number)
  .pipe(ProductionRecipeQuantitySchema);

export const ProductionRecipeImportRowSchema = z.object({
  "FG SKU": skuCell,
  "RM SKU": skuCell,
  QUANTITY: quantityCell,
  "USE SIZE CALC": z.enum(["TRUE", "FALSE"]).transform((value) => value === "TRUE"),
  // BR45: the trimmed cell; the service matches it against the unit names of the component (BR38).
  UNIT: z.string().trim().optional(),
});
export type ProductionRecipeImportRowDTO = z.infer<typeof ProductionRecipeImportRowSchema>;

export const ProductionRecipeImportIssueSchema = z.object({
  row_number: z.number().int().min(2),
  message: z.string(),
});
export type ProductionRecipeImportIssueDTO = z.infer<typeof ProductionRecipeImportIssueSchema>;

// BR17, BR18, BR29: `warning` is a pair line (FG SKU = RM SKU of an FG item with the setting on); the group stays valid.
export const ProductionRecipeImportRowStatusSchema = z.enum(["valid", "warning", "skipped"]);
export type ProductionRecipeImportRowStatusDTO = z.infer<typeof ProductionRecipeImportRowStatusSchema>;

export const ProductionRecipeImportPreviewRowSchema = z.object({
  row_number: z.number().int().min(2),
  fg_sku: z.string(),
  rm_sku: z.string(),
  quantity_text: z.string(),
  // BR45: the trimmed UNIT cell, empty when the column is absent. Display data only, as `quantity_text`.
  unit_text: z.string().optional(),
  use_size_calc_text: z.string(),
  status: ProductionRecipeImportRowStatusSchema,
  errors: z.array(ProductionRecipeImportIssueSchema),
  warnings: z.array(ProductionRecipeImportIssueSchema),
});
export type ProductionRecipeImportPreviewRowDTO = z.infer<typeof ProductionRecipeImportPreviewRowSchema>;

// The public group holds SKUs only: the item ids stay in the worker payload (S05).
export const ProductionRecipeImportGroupSchema = z.object({
  fg_sku: z.string(),
  row_numbers: z.array(z.number().int().min(2)),
  items: z.array(z.object({
    rm_sku: z.string(),
    quantity: z.number(),
    // BR45: the resolved line unit; null is the item unit. Optional so the builders type-check before the service writes it.
    unit_id: z.number().int().positive().nullable().optional(),
    use_size_calc: z.boolean(),
    row_number: z.number().int().min(2),
  })),
  errors: z.array(ProductionRecipeImportIssueSchema),
  warnings: z.array(ProductionRecipeImportIssueSchema),
});
export type ProductionRecipeImportGroupDTO = z.infer<typeof ProductionRecipeImportGroupSchema>;

export const ResponseProductionRecipeImportPreviewSchema = z.object({
  import_id: z.uuid(),
  // SHA-256 over JSON tuples of the resolved groups, never over a delimited text (L267).
  payload_hash: z.string().length(64),
  total_fg: z.number().int().nonnegative(),
  total_rows: z.number().int().nonnegative(),
  valid_fg: z.number().int().nonnegative(),
  invalid_fg: z.number().int().nonnegative(),
  orphan_rows: z.number().int().nonnegative(),
  warning_rows: z.number().int().nonnegative(),
  rows: z.array(ProductionRecipeImportPreviewRowSchema),
  groups: z.array(ProductionRecipeImportGroupSchema),
  orphan_errors: z.array(ProductionRecipeImportIssueSchema),
});
export type ResponseProductionRecipeImportPreviewDTO = z.infer<typeof ResponseProductionRecipeImportPreviewSchema>;

export const RequestProductionRecipeImportSchema = z.object({
  import_id: z.uuid(),
  mode: ProductionRecipeImportModeSchema,
});
export type RequestProductionRecipeImportDTO = z.input<typeof RequestProductionRecipeImportSchema>;

export const ParamProductionRecipeImportSchema = z.object({ import_id: z.uuid() });
export type ParamProductionRecipeImportDTO = z.infer<typeof ParamProductionRecipeImportSchema>;

export const ResponseEnqueueProductionRecipeImportSchema = z.object({
  import_id: z.uuid(),
  state: ProductionRecipeImportStateSchema,
});
export type ResponseEnqueueProductionRecipeImportDTO = z.infer<typeof ResponseEnqueueProductionRecipeImportSchema>;

export const ProductionRecipeImportGroupResultSchema = z.object({
  fg_sku: z.string(),
  outcome: z.enum(["created", "replaced", "appended", "skipped"]),
  row_count: z.number().int().positive(),
  reasons: z.array(ProductionRecipeImportIssueSchema),
  warnings: z.array(ProductionRecipeImportIssueSchema),
});
export type ProductionRecipeImportGroupResultDTO = z.infer<typeof ProductionRecipeImportGroupResultSchema>;

export const ResponseProductionRecipeImportResultSchema = z.object({
  import_id: z.uuid(),
  total_fg: z.number().int().nonnegative(),
  total_rows: z.number().int().nonnegative(),
  created: z.number().int().nonnegative(),
  replaced: z.number().int().nonnegative(),
  appended: z.number().int().nonnegative(),
  skipped_fg: z.number().int().nonnegative(),
  rows_applied: z.number().int().nonnegative(),
  rows_skipped: z.number().int().nonnegative(),
  // BR29: recipes not created because the file held only the pair line.
  not_created_pair_only: z.number().int().nonnegative(),
  groups: z.array(ProductionRecipeImportGroupResultSchema),
  orphan_errors: z.array(ProductionRecipeImportIssueSchema),
});
export type ResponseProductionRecipeImportResultDTO = z.infer<typeof ResponseProductionRecipeImportResultSchema>;

export const ResponseProductionRecipeImportStatusSchema = z.object({
  import_id: z.uuid(),
  state: ProductionRecipeImportStateSchema,
  progress: z.number().min(0).max(100),
  attempts_made: z.number().int().nonnegative(),
  failed_reason: z.string().nullable(),
  result: ResponseProductionRecipeImportResultSchema,
});
export type ResponseProductionRecipeImportStatusDTO = z.infer<typeof ResponseProductionRecipeImportStatusSchema>;
