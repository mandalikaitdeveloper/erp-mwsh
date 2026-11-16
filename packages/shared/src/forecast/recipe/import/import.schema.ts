import { z } from "zod";
import { RequestFGRecipeSchema } from "../recipe.schema.js";

export const RECIPE_CSV_TEXT_MARKER = "'ERP-TEXT:";

export const encodeRecipeCsvText = (value: string): string =>
  /^[\s]*[=+\-@]/.test(value) || /^[\t\r\n]/.test(value) || value.startsWith(RECIPE_CSV_TEXT_MARKER)
    ? RECIPE_CSV_TEXT_MARKER + value
    : value;

export const decodeRecipeCsvText = (value: string): string =>
  value.startsWith(RECIPE_CSV_TEXT_MARKER) ? value.slice(RECIPE_CSV_TEXT_MARKER.length) : value;

export const FG_RECIPE_IMPORT_HEADERS = {
  fg_code: "FG SKU",
  fg_name: "FG NAME",
  fg_unit: "FG UNIT",
  description: "DESCRIPTION",
  rm_barcode: "RM SKU",
  rm_name: "RM NAME",
  rm_unit: "RM UNIT",
  quantity: "QUANTITY",
  use_size_calc: "USE SIZE CALC",
} as const;

// IM1b: the import accepts the old headers as aliases of the SKU headers. A file that holds both an
// alias and its canonical header is refused as a duplicate.
export const FG_RECIPE_IMPORT_HEADER_ALIASES = {
  "FG CODE": "FG SKU",
  "RM BARCODE": "RM SKU",
} as const;

export const FG_RECIPE_IMPORT_REQUIRED_HEADERS = [
  "FG SKU",
  "DESCRIPTION",
  "RM SKU",
  "QUANTITY",
  "USE SIZE CALC",
] as const;

export const RecipeImportModeSchema = z.enum(["replace", "append"]);
export type RecipeImportModeDTO = z.infer<typeof RecipeImportModeSchema>;

export const RecipeImportStateSchema = z.enum(["queued", "active", "completed", "failed"]);
export type RecipeImportStateDTO = z.infer<typeof RecipeImportStateSchema>;

const csvText = z.string().transform(decodeRecipeCsvText).pipe(z.string().trim());
const quantity = z.string().trim()
  .regex(/^\d+(?:\.\d{1,6})?$/, "Kuantitas harus berupa angka dengan maksimal 6 desimal")
  .transform(Number)
  .pipe(RequestFGRecipeSchema.shape.items.element.shape.quantity);

export const FGRecipeImportRowSchema = z.object({
  "FG SKU": csvText.pipe(z.string().min(1).max(255)),
  DESCRIPTION: csvText.pipe(z.string().max(500)).transform((value) => value || null),
  "RM SKU": csvText.pipe(z.string().min(1, "SKU bahan baku wajib diisi.").max(100)),
  QUANTITY: quantity,
  "USE SIZE CALC": z.enum(["TRUE", "FALSE"]).transform((value) => value === "TRUE"),
});
export type FGRecipeImportRowDTO = z.infer<typeof FGRecipeImportRowSchema>;

export const RecipeImportIssueSchema = z.object({
  row_number: z.number().int().min(2),
  message: z.string(),
});
export type RecipeImportIssueDTO = z.infer<typeof RecipeImportIssueSchema>;

export const RecipeImportPreviewRowSchema = z.object({
  row_number: z.number().int().min(2),
  fg_code: z.string(),
  rm_barcode: z.string(),
  description: z.string().nullable(),
  quantity_text: z.string(),
  use_size_calc_text: z.string(),
  errors: z.array(RecipeImportIssueSchema),
});
export type RecipeImportPreviewRowDTO = z.infer<typeof RecipeImportPreviewRowSchema>;

export const RecipeImportGroupSchema = z.object({
  fg_code: z.string(),
  description: z.string().nullable(),
  row_numbers: z.array(z.number().int().min(2)),
  items: z.array(z.object({
    rm_barcode: z.string(),
    quantity: z.number(),
    use_size_calc: z.boolean(),
    row_number: z.number().int().min(2),
  })),
  errors: z.array(RecipeImportIssueSchema),
});
export type RecipeImportGroupDTO = z.infer<typeof RecipeImportGroupSchema>;

export const ResponseFGRecipeImportPreviewSchema = z.object({
  import_id: z.uuid(),
  payload_hash: z.string().length(64),
  total_fg: z.number().int().nonnegative(),
  total_rows: z.number().int().nonnegative(),
  valid_fg: z.number().int().nonnegative(),
  invalid_fg: z.number().int().nonnegative(),
  orphan_rows: z.number().int().nonnegative(),
  rows: z.array(RecipeImportPreviewRowSchema),
  groups: z.array(RecipeImportGroupSchema),
  orphan_errors: z.array(RecipeImportIssueSchema),
});
export type ResponseFGRecipeImportPreviewDTO = z.infer<typeof ResponseFGRecipeImportPreviewSchema>;

export const RequestFGRecipeImportSchema = z.object({
  import_id: z.uuid(),
  mode: RecipeImportModeSchema,
});
export type RequestFGRecipeImportDTO = z.input<typeof RequestFGRecipeImportSchema>;

export const ParamFGRecipeImportSchema = z.object({ import_id: z.uuid() });
export type ParamFGRecipeImportDTO = z.infer<typeof ParamFGRecipeImportSchema>;

export const ResponseEnqueueFGRecipeImportSchema = z.object({
  import_id: z.uuid(),
  state: RecipeImportStateSchema,
});
export type ResponseEnqueueFGRecipeImportDTO = z.infer<typeof ResponseEnqueueFGRecipeImportSchema>;

export const RecipeImportGroupResultSchema = z.object({
  fg_code: z.string(),
  outcome: z.enum(["created", "replaced", "appended", "skipped"]),
  row_count: z.number().int().positive(),
  reasons: z.array(RecipeImportIssueSchema),
});
export type RecipeImportGroupResultDTO = z.infer<typeof RecipeImportGroupResultSchema>;

export const ResponseFGRecipeImportResultSchema = z.object({
  import_id: z.uuid(),
  total_fg: z.number().int().nonnegative(),
  total_rows: z.number().int().nonnegative(),
  created: z.number().int().nonnegative(),
  replaced: z.number().int().nonnegative(),
  appended: z.number().int().nonnegative(),
  skipped_fg: z.number().int().nonnegative(),
  rows_applied: z.number().int().nonnegative(),
  rows_skipped: z.number().int().nonnegative(),
  groups: z.array(RecipeImportGroupResultSchema),
  orphan_errors: z.array(RecipeImportIssueSchema),
});
export type ResponseFGRecipeImportResultDTO = z.infer<typeof ResponseFGRecipeImportResultSchema>;

export const ResponseFGRecipeImportStatusSchema = z.object({
  import_id: z.uuid(),
  state: RecipeImportStateSchema,
  progress: z.number().min(0).max(100),
  attempts_made: z.number().int().nonnegative(),
  failed_reason: z.string().nullable(),
  result: ResponseFGRecipeImportResultSchema,
});
export type ResponseFGRecipeImportStatusDTO = z.infer<typeof ResponseFGRecipeImportStatusSchema>;
