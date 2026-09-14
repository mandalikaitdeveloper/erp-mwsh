import { z } from "zod";

export const ResponsePositionOptionSchema = z.object({
  id: z.string().guid(),
  name: z.string(),
  slug: z.string(),
  is_system: z.boolean(),
});
export type ResponsePositionOptionDTO = z.infer<typeof ResponsePositionOptionSchema>;
