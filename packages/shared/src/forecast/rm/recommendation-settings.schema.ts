import { z } from "zod";
import { zDate } from "../../lib/boundary.js";
import { RmPlanningGroupSchema } from "./rm-planning.schema.js";

// Shared horizon filters of the RM Recommendation page, stored per planning
// group so every viewer sees the same "Horizon kebutuhan" / "Horizon Open PO".
const horizonMonths = z.number().int().min(1, "Horizon minimal 1 bulan").max(12, "Horizon maksimal 12 bulan");

export const ParamRmRecommendationSettingSchema = z.object({
  group: RmPlanningGroupSchema,
});
export type ParamRmRecommendationSettingDTO = z.infer<typeof ParamRmRecommendationSettingSchema>;

export const RequestRmRecommendationSettingSchema = z.object({
  need_horizon: horizonMonths,
  open_po_months: horizonMonths,
});
export type RequestRmRecommendationSettingDTO = z.input<typeof RequestRmRecommendationSettingSchema>;

export const ResponseRmRecommendationSettingSchema = z.object({
  group: RmPlanningGroupSchema,
  need_horizon: horizonMonths,
  open_po_months: horizonMonths,
  updated_by: z.string().nullable(),
  updated_at: zDate,
});
export type ResponseRmRecommendationSettingDTO = z.infer<typeof ResponseRmRecommendationSettingSchema>;
