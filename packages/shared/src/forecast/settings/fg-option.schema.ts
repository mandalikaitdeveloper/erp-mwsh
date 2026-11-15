import { z } from "zod";
import { ItemStatusEnumSchema } from "../../enums.js";
import { zQueryNumber } from "../../lib/boundary.js";

export const QueryForecastFgOptionSchema = z.object({
  search: z.string().trim().max(100).transform((value) => value || undefined).optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1),
  take: zQueryNumber.pipe(z.number().int().min(1).max(100)).default(25),
});
export type QueryForecastFgOptionDTO = z.infer<typeof QueryForecastFgOptionSchema>;

export const ResponseForecastFgOptionSchema = z.object({
  fg_slug: z.string().min(1).max(150),
  fg_code: z.string().nullable(),
  fg_name: z.string(),
  // IM3: items.status of the FG item.
  status: ItemStatusEnumSchema,
  reference_distribution_percentage: z.number().min(0).max(200).nullable(),
  distribution_percentage: z.number().min(0).max(200),
  safety_percentage: z.number().min(0).max(200),
});
export type ResponseForecastFgOptionDTO = z.infer<typeof ResponseForecastFgOptionSchema>;
