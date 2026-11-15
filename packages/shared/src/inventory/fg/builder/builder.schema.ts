import { z } from "zod";
import { RequestFGSchema, ResponseFGSchema } from "../fg.schema.js";
import { MAX_FG_BUILDER_SUPPLIER_ROWS, RequestRMSchema } from "../../rm/rm.schema.js";

// Mirrors the quantity rule already enforced by the Recipe module so a recipe
// written through the builder is indistinguishable from one written directly.
const QUANTITY_SCHEMA = z.number({ message: "Kuantitas wajib berupa angka" })
  .min(0.000001, "Kuantitas minimal 0.000001")
  .lt(1_000_000_000_000, "Kuantitas harus kurang dari 1 triliun")
  .refine((value) => Number(value.toFixed(6)) === value, "Kuantitas maksimal 6 angka desimal");

const RecipeItemExistingSchema = z.object({
  mode: z.literal("EXISTING"),
  rm_slug: z.string().trim().min(1, "RM tidak valid").max(255),
  quantity: QUANTITY_SCHEMA,
  use_size_calc: z.boolean().optional().default(false),
}).strict();

// A paired RM is never a valid NEW item: the Recipe module rejects
// is_others=true materials, and the paired RM is server-derived anyway.
const RecipeItemNewSchema = z.object({
  mode: z.literal("NEW"),
  rm: RequestRMSchema.refine((rm) => rm.is_others !== true, {
    message: "Bahan baku baru tidak boleh ditandai Others",
  }),
  quantity: QUANTITY_SCHEMA,
  use_size_calc: z.boolean().optional().default(false),
}).strict();

export const RecipeItemSchema = z.discriminatedUnion("mode", [
  RecipeItemExistingSchema,
  RecipeItemNewSchema,
]);
export type RecipeItemDTO = z.input<typeof RecipeItemSchema>;

const BuilderRecipeSchema = z.object({
  description: z.string().trim().max(500).nullable().optional(),
  items: z.array(RecipeItemSchema).max(50, "Resep maksimal 50 bahan baku"),
});

// Item master: the builder creates an FG item only (ui.md "Create dialog": one role). The pair fields
// (create_paired_rm, paired_rm_quantity, paired_rm_suppliers) are gone; the RM role is added later.
export const RequestFGBuilderSchema = z.object({
  fg: RequestFGSchema,
  recipe: BuilderRecipeSchema.nullable().optional(),
})
  // rm-supplier-limit BR3: each array has its own limit; this bounds all of them together.
  .refine((v) => {
    const recipeRows = (v.recipe?.items ?? [])
      .reduce((total, item) => total + (item.mode === "NEW" ? item.rm.suppliers?.length ?? 0 : 0), 0);
    return recipeRows <= MAX_FG_BUILDER_SUPPLIER_ROWS;
  }, { message: `Total supplier dalam satu produk maksimal ${MAX_FG_BUILDER_SUPPLIER_ROWS}`, path: ["recipe", "items"] })
  // V4
  .refine((v) => {
    const slugs = (v.recipe?.items ?? [])
      .flatMap((i) => (i.mode === "EXISTING" ? [i.rm_slug] : []));
    return slugs.length === new Set(slugs).size;
  }, { message: "Bahan baku dipakai lebih dari sekali", path: ["recipe", "items"] })
  // V5
  .refine((v) => {
    const names = (v.recipe?.items ?? [])
      .flatMap((i) => (i.mode === "NEW" ? [i.rm.name.trim().toLowerCase()] : []));
    return names.length === new Set(names).size;
  }, { message: "Nama bahan baku baru dipakai lebih dari sekali", path: ["recipe", "items"] })
  // V6: a recipe needs at least one material (no server-inserted 1:1 pair row any more).
  .refine((v) => {
    if (v.recipe == null) return true;
    return v.recipe.items.length >= 1;
  }, { message: "Resep minimal punya 1 bahan baku", path: ["recipe", "items"] });

export type RequestFGBuilderDTO = z.input<typeof RequestFGBuilderSchema>;

export const ResponseFGBuilderSchema = z.object({
  fg: ResponseFGSchema,
  recipe_item_count: z.number().int(),
  created_rm_slugs: z.array(z.string()),
  created_supplier_slugs: z.array(z.string()),
});
export type ResponseFGBuilderDTO = z.infer<typeof ResponseFGBuilderSchema>;
