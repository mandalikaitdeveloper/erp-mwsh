import { z } from "zod";
import { RequestFGSchema, ResponseFGSchema } from "../fg.schema.js";
import { hasMaxDecimals } from "../../../lib/decimal.js";
import {
  MAX_FG_BUILDER_SUPPLIER_ROWS,
  MAX_RM_SUPPLIERS,
  MAX_RM_SUPPLIERS_MESSAGE,
  RequestRMSchema,
  RequestSupplierMaterialSchema,
} from "../../rm/rm.schema.js";

// Mirrors the quantity rule already enforced by the Recipe module so a recipe
// written through the builder is indistinguishable from one written directly.
const QUANTITY_SCHEMA = z.number({ message: "Kuantitas wajib berupa angka" })
  .min(0.000001, "Kuantitas minimal 0.000001")
  .lt(1_000_000_000_000, "Kuantitas harus kurang dari 1 triliun")
  .refine(hasMaxDecimals(6), "Kuantitas maksimal 6 angka desimal");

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

export const RequestFGBuilderSchema = z.object({
  // README PC3: the builder has its own pair fields; a `paired_rm` in the FG body answers 422.
  fg: RequestFGSchema.extend({ paired_rm: z.never({ message: "Gunakan create_paired_rm pada Builder" }).optional() }),
  create_paired_rm: z.boolean().optional().default(false),
  paired_rm_quantity: QUANTITY_SCHEMA.optional(),
  paired_rm_suppliers: z.array(RequestSupplierMaterialSchema).max(MAX_RM_SUPPLIERS, MAX_RM_SUPPLIERS_MESSAGE).optional(),
  recipe: BuilderRecipeSchema.nullable().optional(),
})
  // V1: the paired RM copies FG.unit, and RequestRMSchema requires a unit.
  .refine((v) => !v.create_paired_rm || (v.fg.unit != null && v.fg.unit.trim().length > 0), {
    message: "Satuan (UOM) wajib diisi saat membuat RM pasangan",
    path: ["fg", "unit"],
  })
  // V2: the paired RM copies FG.code into RawMaterial.barcode (VarChar 50).
  .refine((v) => !v.create_paired_rm || v.fg.code.length <= 50, {
    message: "Kode produk maksimal 50 karakter saat membuat RM pasangan (dipakai sebagai barcode RM)",
    path: ["fg", "code"],
  })
  // V3
  .refine((v) => v.create_paired_rm || v.paired_rm_suppliers == null, {
    message: "Supplier RM pasangan hanya berlaku bila RM pasangan dibuat",
    path: ["paired_rm_suppliers"],
  })
  // V11
  .refine((v) => v.create_paired_rm || v.paired_rm_quantity == null, {
    message: "Kuantitas RM pasangan hanya berlaku bila RM pasangan dibuat",
    path: ["paired_rm_quantity"],
  })
  // V7
  .refine(
    (v) => (v.paired_rm_suppliers ?? []).filter((s) => s.is_preferred).length <= 1,
    { message: "Hanya satu supplier yang boleh preferred", path: ["paired_rm_suppliers"] },
  )
  // rm-supplier-limit BR3: each array has its own limit; this bounds all of them together.
  .refine((v) => {
    const recipeRows = (v.recipe?.items ?? [])
      .reduce((total, item) => total + (item.mode === "NEW" ? item.rm.suppliers?.length ?? 0 : 0), 0);
    return (v.paired_rm_suppliers?.length ?? 0) + recipeRows <= MAX_FG_BUILDER_SUPPLIER_ROWS;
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
  // V6: a paired FG always gets a server-inserted 1:1 row, so an empty item
  // list is legitimate only in that case.
  .refine((v) => {
    if (v.recipe == null) return true;
    if (v.create_paired_rm) return true;
    return v.recipe.items.length >= 1;
  }, { message: "Resep minimal punya 1 bahan baku", path: ["recipe", "items"] });

export type RequestFGBuilderDTO = z.input<typeof RequestFGBuilderSchema>;

export const ResponseFGBuilderSchema = z.object({
  fg: ResponseFGSchema,
  paired_rm_slug: z.string().nullable(),
  recipe_item_count: z.number().int(),
  created_rm_slugs: z.array(z.string()),
  created_supplier_slugs: z.array(z.string()),
});
export type ResponseFGBuilderDTO = z.infer<typeof ResponseFGBuilderSchema>;
