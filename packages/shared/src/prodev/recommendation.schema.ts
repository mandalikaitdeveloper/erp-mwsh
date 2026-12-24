import { z } from "zod";
import { zPaginated } from "../lib/paginated.js";
import { ITEM_TYPE, RM_WORK_ORDER_PRIORITY, RMWorkOrderStatus } from "../enums.js";
import { zDate, zQueryNumber, withListWindow } from "../lib/boundary.js";
import { Decimal18x2Schema } from "../forecast/rm/rm-forecast.numeric.js";
import {
  MAX_PRODEV_ROWS, prodevItemId, prodevItemRef, prodevMonth, prodevListPageFields, prodevSearch, prodevVersion, prodevYear,
} from "./prodev.fields.js";

// The list covers the whole Projection; the selected month only sets the period of a new Work Order (BR7).
// recommendation-approval (api.md → Changed behavior, P2-R4-F2): `priority` keeps the rows whose WO of `month` and
// `year` has that Priority, so it needs both. Unrefined object part: a caller that adds fields extends it and applies
// `checkProdevRecommendationPeriod` (P4-R5-F3). `.extend()` cannot overwrite a key of the refined schema below.
export const QueryProdevRecommendationFieldsSchema = z.object({
  ...prodevListPageFields,
  search: prodevSearch.optional(),
  priority: z.enum(RM_WORK_ORDER_PRIORITY).optional(),
  month: zQueryNumber.pipe(prodevMonth).optional(),
  year: zQueryNumber.pipe(prodevYear).optional(),
});
export type QueryProdevRecommendationFieldsDTO = z.infer<typeof QueryProdevRecommendationFieldsSchema>;

/** The Priority filter needs a whole period: `priority` without `month` and `year` is a schema error (400). */
export const checkProdevRecommendationPeriod = z.superRefine<{ priority?: string; month?: number; year?: number }>((query, ctx) => {
  if (query.priority === undefined) return;
  if (query.month === undefined) ctx.addIssue({ code: "custom", path: ["month"], message: "Bulan wajib diisi untuk filter Priority" });
  if (query.year === undefined) ctx.addIssue({ code: "custom", path: ["year"], message: "Tahun wajib diisi untuk filter Priority" });
});

export const QueryProdevRecommendationSchema = withListWindow(QueryProdevRecommendationFieldsSchema)
  .check(checkProdevRecommendationPeriod);
export type QueryProdevRecommendationDTO = z.infer<typeof QueryProdevRecommendationSchema>;

// Set or clear the target of component item rows. `version` 0 means no correction exists yet (BR22, S9a BR10).
export const RequestProdevCorrectionsSchema = z.object({
  rows: z.array(z.object({
    item_id: prodevItemId,
    quantity: Decimal18x2Schema.nullable(),
    reason: z.string().trim().max(500).nullable().optional(),
    version: z.number().int().nonnegative(),
  }).strict())
    .min(1, "Pilih minimal 1 material")
    .max(MAX_PRODEV_ROWS, "Maksimal 100 material sekali koreksi")
    .superRefine((rows, ctx) => {
      const seen = new Set<string>();
      rows.forEach((row, index) => {
        if (seen.has(row.item_id)) ctx.addIssue({ code: "custom", path: [index, "item_id"], message: "Material tidak boleh duplikat" });
        seen.add(row.item_id);
      });
    }),
}).strict();
export type RequestProdevCorrectionsDTO = z.input<typeof RequestProdevCorrectionsSchema>;

const nonnegative = z.number().finite().nonnegative();

// No stock, "Di QC", or Open PO field: stock and PO belong to the General Recommendation (BR6).
// S9a ID5: a row is a component item (RM item, or FG item with "Rencanakan Pembelian").
export const ResponseProdevRecommendationSchema = z.object({
  ...prodevItemRef,
  item_type: z.enum(ITEM_TYPE),
  uom: z.string().nullable(),
  monthly_need: z.array(z.object({ year: z.number().int(), month: prodevMonth, quantity: nonnegative })).max(12),
  need_quantity: nonnegative,
  safety_quantity: nonnegative,
  target_quantity: nonnegative,
  correction: z.object({
    quantity: nonnegative.nullable(),
    reason: z.string().nullable(),
    version: z.number().int().nonnegative(),
    updated_by: z.string().nullable(),
    updated_at: zDate.nullable(),
  }).nullable(),
  approved_quantity: nonnegative,
  recommendation_quantity: nonnegative,
  // Prodev Work Orders of this Projection for the item; the client sends their id and version back.
  work_orders: z.array(z.object({
    id: z.number().int().positive(),
    version: prodevVersion,
    month: prodevMonth,
    year: prodevYear,
    status: z.enum(RMWorkOrderStatus),
    quantity: nonnegative,
    // Additive (recommendation-approval BR2, BR16, R22): the WO Priority, and true when any allocation row of the WO
    // exists, also a fully cancelled one.
    work_order_priority: z.enum(RM_WORK_ORDER_PRIORITY).optional(),
    has_allocation: z.boolean().optional(),
  })),
});
export type ResponseProdevRecommendationDTO = z.infer<typeof ResponseProdevRecommendationSchema>;

export const ResponseProdevRecommendationListSchema = zPaginated(ResponseProdevRecommendationSchema, QueryProdevRecommendationSchema);
export type ResponseProdevRecommendationListDTO = z.infer<typeof ResponseProdevRecommendationListSchema>;

export const ResponseProdevCorrectionsSchema = z.object({
  items: z.array(z.object({
    item_id: z.guid(),
    quantity: nonnegative.nullable(),
    reason: z.string().nullable(),
    version: prodevVersion,
  })),
});
export type ResponseProdevCorrectionsDTO = z.infer<typeof ResponseProdevCorrectionsSchema>;
