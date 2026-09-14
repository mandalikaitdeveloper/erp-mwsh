import { z } from "zod";

export const ResponsePositionOptionSchema = z.object({
  id: z.string().guid(),
  name: z.string(),
  slug: z.string(),
  is_system: z.boolean(),
});
export type ResponsePositionOptionDTO = z.infer<typeof ResponsePositionOptionSchema>;

export const ResponsePositionOptionListSchema = z.object({
  items: z.array(ResponsePositionOptionSchema),
});
export type ResponsePositionOptionListDTO = z.infer<typeof ResponsePositionOptionListSchema>;
