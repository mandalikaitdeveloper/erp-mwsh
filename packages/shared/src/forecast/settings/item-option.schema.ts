import { z } from "zod";
import { ITEM_STATUS } from "../../enums.js";
import { zQueryNumber, withListWindow } from "../../lib/boundary.js";
import { ForecastMemberPercentageSchema } from "./group.schema.js";

export const QueryForecastItemOptionSchema = withListWindow(z.object({
  search: z.string().trim().max(100).transform((value) => value || undefined).optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1),
  take: zQueryNumber.pipe(z.number().int().min(1).max(100)).default(25),
}));
export type QueryForecastItemOptionDTO = z.infer<typeof QueryForecastItemOptionSchema>;

// A live FG item that can join a Forecast Group (BR7).
export const ResponseForecastItemOptionSchema = z.object({
  item_id: z.guid(),
  sku: z.string().min(1),
  name: z.string(),
  status: z.enum(ITEM_STATUS),
  reference_distribution_percentage: ForecastMemberPercentageSchema.nullable(),
  distribution_percentage: ForecastMemberPercentageSchema,
  safety_percentage: ForecastMemberPercentageSchema,
});
export type ResponseForecastItemOptionDTO = z.infer<typeof ResponseForecastItemOptionSchema>;
