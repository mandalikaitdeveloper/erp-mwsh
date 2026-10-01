import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";

const RecipeItemInputSchema = z.object({
  rm_slug: z.string().trim().min(1, "RM tidak valid").max(255),
  quantity: z.number({ message: "Kuantitas wajib berupa angka" })
    .min(0.000001, "Kuantitas minimal 0.000001")
    .lt(1_000_000_000_000, "Kuantitas harus kurang dari 1 triliun")
    .refine((value) => Number(value.toFixed(6)) === value, "Kuantitas maksimal 6 angka desimal"),
  use_size_calc: z.boolean().optional().default(false),
});

export const RequestFGRecipeSchema = z.object({
  description: z.string().trim().max(500).nullable().optional(),
  items: z.array(RecipeItemInputSchema, { message: "Item resep tidak boleh kosong" })
    .min(1, "Resep minimal punya 1 bahan baku"),
});
export type RequestFGRecipeDTO = z.input<typeof RequestFGRecipeSchema>;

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
});
export type ResponseFGRecipeDTO = z.infer<typeof ResponseFGRecipeSchema>;

export const ResponseFGRecipeMaterialOptionSchema = z.object({
  slug: z.string(),
  name: z.string(),
  barcode: z.string().nullable(),
});
export type ResponseFGRecipeMaterialOptionDTO = z.infer<typeof ResponseFGRecipeMaterialOptionSchema>;

export const QueryFGRecipeSchema = z.object({
  search: z.string().optional(),
  recipe_state: z.enum(["all", "with_recipe", "without_recipe"]).default("all").optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(25).optional(),
  sortBy: z.enum(["fg_name", "fg_code", "updated_at"]).default("updated_at").optional(),
  sortOrder: z.enum(["asc", "desc"]).default("desc").optional(),
});
export type QueryFGRecipeDTO = z.infer<typeof QueryFGRecipeSchema>;

export const QueryFGRecipeExportSchema = z.object({
  recipe_state: z.enum(["with_recipe", "without_recipe"]),
  search: z.string().optional(),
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
