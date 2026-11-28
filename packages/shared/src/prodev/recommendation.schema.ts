import { z } from "zod";
import { zPaginated } from "../lib/paginated.js";
import { RMWorkOrderStatus } from "../enums.js";
import { zDate, withListWindow } from "../lib/boundary.js";
import { Decimal18x2Schema } from "../forecast/rm/rm-forecast.numeric.js";
import {
  MAX_PRODEV_ROWS, prodevMonth, prodevPageFields, prodevRmSlug, prodevSearch, prodevVersion, prodevYear,
} from "./prodev.fields.js";

// The list covers the whole Projection; the selected month only sets the period of a new Work Order (BR7).
export const QueryProdevRecommendationSchema = withListWindow(z.object({
  ...prodevPageFields,
  search: prodevSearch.optional(),
}));
export type QueryProdevRecommendationDTO = z.infer<typeof QueryProdevRecommendationSchema>;

// Set or clear the target of RM rows. `version` 0 means no correction exists yet (BR22).
export const RequestProdevCorrectionsSchema = z.object({
  rows: z.array(z.object({
    rm_slug: prodevRmSlug,
    quantity: Decimal18x2Schema.nullable(),
    reason: z.string().trim().max(500).nullable().optional(),
    version: z.number().int().nonnegative(),
  }).strict())
    .min(1, "Pilih minimal 1 RM")
    .max(MAX_PRODEV_ROWS, "Maksimal 100 RM sekali koreksi")
    .superRefine((rows, ctx) => {
      const seen = new Set<string>();
      rows.forEach((row, index) => {
        if (seen.has(row.rm_slug)) ctx.addIssue({ code: "custom", path: [index, "rm_slug"], message: "RM tidak boleh duplikat" });
        seen.add(row.rm_slug);
      });
    }),
}).strict();
export type RequestProdevCorrectionsDTO = z.input<typeof RequestProdevCorrectionsSchema>;

const nonnegative = z.number().finite().nonnegative();

// No stock, "Di QC", or Open PO field: stock and PO belong to the General Recommendation (BR6).
export const ResponseProdevRecommendationSchema = z.object({
  rm_slug: z.string(),
  rm_code: z.string().nullable(),
  rm_name: z.string(),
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
  // Prodev Work Orders of this Projection for the RM; the client sends their id and version back.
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
// Temporary alias until #537 T12.
export const ResponseListProdevRecommendationSchema = ResponseProdevRecommendationListSchema;
export type ResponseListProdevRecommendationDTO = ResponseProdevRecommendationListDTO;

export const ResponseProdevCorrectionsSchema = z.object({
  items: z.array(z.object({
    rm_slug: z.string(),
    quantity: nonnegative.nullable(),
    reason: z.string().nullable(),
    version: prodevVersion,
  })),
});
export type ResponseProdevCorrectionsDTO = z.infer<typeof ResponseProdevCorrectionsSchema>;
