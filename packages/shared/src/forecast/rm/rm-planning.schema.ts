import { z } from "zod";
import { zDate, zQueryNumber } from "../../lib/boundary.js";
import { PurchaseOrderCategory } from "../../enums.js";
import { RmAnchorRoleSchema } from "./anchor-group.schema.js";
import { Decimal18x2Schema } from "./rm-forecast.numeric.js";

export const RmPlanningGroupSchema = z.enum(["FFO", "FP_IMPORT", "FP_LOCAL", "TESTER"]);
export type RmPlanningGroupDTO = z.infer<typeof RmPlanningGroupSchema>;

export const RmPlanningVisibilitySchema = z.enum(["VISIBLE", "HIDDEN", "ALL"]);

// Status WO filter of the Recommendation list; the values match the Status WO column.
// EMPTY: no Work Order and no correction quantity. PENDING: DRAFT without a correction quantity.
// CORRECTION: a correction quantity and no APPROVED Work Order. APPROVED: an APPROVED Work Order.
export const RmWorkOrderReviewSchema = z.enum(["EMPTY", "PENDING", "CORRECTION", "APPROVED"]);
export type RmWorkOrderReviewDTO = z.infer<typeof RmWorkOrderReviewSchema>;
export type RmPlanningVisibilityDTO = z.infer<typeof RmPlanningVisibilitySchema>;

const slug = z.string().trim().min(1, "RM wajib diisi").max(150);
const slugs = z.array(slug).min(1, "Pilih minimal satu RM").max(500)
  .refine((values) => new Set(values).size === values.length, "Pilihan RM tidak boleh duplikat");

export const RmPlanningColumnSchema = z.enum([
  "rm_code", "rm_name", "lead_time", "moq", "sales-history", "forecast-values",
  "mape", "total_forecast", "safety_stock", "total_demand", "need_produce",
  "recipe_safety_stock_avg", "add_ss_ratio", "total_need", "recommendation", "recommendation_correction",
  // anchor-group BR19: the member Base before the rounding to whole anchor units ("Rekomendasi Base").
  "recommendation_base",
  "workorder", "current_stock", "in_qc", "net_stock", "current_stock_open_po",
  "open_po_monthly", "total_po", "supplier_group", "source", "total_need_two_months",
  // rm-notes A1: the note of the read month ("Catatan").
  "note",
]);
export type RmPlanningColumnDTO = z.infer<typeof RmPlanningColumnSchema>;

export const RequestRmPlanningSchema = z.object({
  rm_slug: slug.optional(),
  rm_slugs: slugs.optional(),
  month: z.number().int().min(1).max(12).optional(),
  year: z.number().int().min(2000).max(2100).optional(),
  quantity: Decimal18x2Schema.optional(),
  total_need_horizon: z.number().int().min(1).max(12).optional(),
  hidden: z.boolean().optional(),
});
export type RequestRmPlanningDTO = z.input<typeof RequestRmPlanningSchema>;

export const ParamRmPlanningSchema = z.object({ rm_slug: slug });
export type ParamRmPlanningDTO = z.infer<typeof ParamRmPlanningSchema>;

const exportColumns = z.string().max(2000).refine((value) => {
  const columns = value.split(",");
  return columns.length > 0 && new Set(columns).size === columns.length
    && columns.every((column) => RmPlanningColumnSchema.safeParse(column).success);
}, "Kolom export tidak valid");

const selectedSlugs = z.string().max(75500).refine((value) =>
  slugs.safeParse(value.split(",")).success, "Pilihan RM tidak valid");

// rm-category-filter BR4: RM category slugs, one comma-separated string in the URL and in the report body.
const categorySlug = z.string().min(1).max(255);
const categorySlugList = z.array(categorySlug).min(1).max(50)
  .refine((values) => new Set(values).size === values.length);
const RmCategorySlugsQuerySchema = z.string().max(12850).refine((value) =>
  categorySlugList.safeParse(value.split(",")).success, "Pilihan kategori RM tidak valid");

// Shared query fields: single source mixed into the RM base query and the
// standalone planning query. Plain field map keeps both schemas base (no
// .extend()/.merge() derivative in the schema file) — Iron Law preserved.
export const RmPlanningQueryFields = {
  group: RmPlanningGroupSchema.optional(),
  visibility: RmPlanningVisibilitySchema.optional(),
  work_order_review: RmWorkOrderReviewSchema.optional(),
  month: zQueryNumber.pipe(z.number().int().min(1).max(12)).optional(),
  year: zQueryNumber.pipe(z.number().int().min(2000).max(2100)).optional(),
  export_mode: z.literal("table").optional(),
  export_columns: exportColumns.optional(),
  selected_rm_slugs: selectedSlugs.optional(),
  category_slugs: RmCategorySlugsQuerySchema.optional(),
} as const;

export const QueryRmPlanningSchema = z.object({ ...RmPlanningQueryFields });
export type QueryRmPlanningDTO = z.infer<typeof QueryRmPlanningSchema>;

export const ResponseRmPlanningSchema = z.object({
  source: z.enum(["FG_BOM", "RM_ENGINE"]),
  group: RmPlanningGroupSchema.nullable(),
  supplier_priority_valid: z.boolean(),
  // Bucket of the single preferred supplier, ignoring the TESTER override and the category
  // fallback: the Purchase candidate endpoints accept a Work Order action only for this bucket.
  purchase_category: z.enum(PurchaseOrderCategory).nullable().optional(),
  work_order_id: z.number().int().positive().nullable(),
  hidden_at: zDate.nullable(),
  effective_horizon: z.number().int().min(1).max(12),
  monthly: z.array(z.object({
    month: z.number().int().min(1).max(12),
    year: z.number().int().min(2000).max(2100),
    source_need: z.number().finite(),
    override_need: z.number().nonnegative().nullable(),
    effective_need: z.number().finite(),
    locked: z.boolean(),
  })).min(1).max(12),
  safety_stock: z.number().finite(),
  total_need: z.number().finite(),
  total_need_two_months: z.number().finite(),
  recommendation_quantity: z.number().nonnegative(),
  // Present only for an RM of a valid anchor group (Kertas Tester).
  anchor: z.object({
    role: RmAnchorRoleSchema,
    group_id: z.number().int().positive(),
    group_name: z.string(),
    sheets: z.number().finite(),
    packs: z.number().finite(),
    // Item master: `paired_fg_stock` is gone; member stock = the member item balance (anchor group BR8).
    coverage_months: z.number().finite().nullable(),
    anchor_overridden: z.boolean(),
    // Information only (BR17): set on the anchor row, null on member rows.
    minimum_order_packs: z.number().int().positive().nullable(),
    minimum_order_stock_quantity: z.number().finite().nullable(),
    // Additive (audit #5): stock units per pack on the anchor row (for example KG), so a Work Order can round to whole packs.
    stock_per_pack: z.number().finite().positive().nullable().optional(),
    // Additive: member RM pieces per anchor unit (the group "pcs/unit" yield). Null on the anchor row.
    yield_per_anchor_unit: z.number().finite().positive().nullable().optional(),
    // Additive (BR19): the member Base; `recommendation_quantity` holds Final. Null on the anchor row.
    base_recommendation_quantity: z.number().finite().nonnegative().nullable().optional(),
    // Additive (BR19): whole anchor units of the member Final. Null on the anchor row.
    recommendation_sheets: z.number().int().nonnegative().nullable().optional(),
  }).nullable().optional(),
});
export type ResponseRmPlanningDTO = z.infer<typeof ResponseRmPlanningSchema>;
