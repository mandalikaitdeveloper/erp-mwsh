import { z } from "zod";
import { zPaginated } from "../lib/paginated.js";
import { ITEM_TYPE, RMWorkOrderStatus } from "../enums.js";
import { zDate, withListWindow } from "../lib/boundary.js";
import { Decimal18x2Schema } from "../forecast/rm/rm-forecast.numeric.js";
import {
  MAX_PRODEV_ROWS, prodevItemId, prodevItemRef, prodevMonth, prodevListPageFields, prodevSearch, prodevVersion, prodevYear,
} from "./prodev.fields.js";

// The list covers the whole Projection; the selected month only sets the period of a new Work Order (BR7).
export const QueryProdevRecommendationSchema = withListWindow(z.object({
  ...prodevListPageFields,
  search: prodevSearch.optional(),
}));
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
