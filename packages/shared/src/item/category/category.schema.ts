import { z } from "zod";
import { zQueryNumber } from "../../lib/boundary.js";

export const QueryItemCategorySchema = z.object({
  search: z.string().trim().max(100).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(100)).default(25),
});
export type QueryItemCategoryDTO = z.input<typeof QueryItemCategorySchema>;

export const ResponseItemCategorySchema = z.object({
  id: z.number().int(),
  slug: z.string(),
  name: z.string(),
});
export type ResponseItemCategoryDTO = z.infer<typeof ResponseItemCategorySchema>;
