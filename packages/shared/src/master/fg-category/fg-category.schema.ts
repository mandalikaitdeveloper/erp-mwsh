import { z } from "zod";
import { zQueryNumber, withListWindow } from "../../lib/boundary.js";

export const QueryCategorySchema = withListWindow(z.object({
  search: z.string().trim().max(100).optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(20).optional(),
}));
export type QueryCategoryDTO = z.infer<typeof QueryCategorySchema>;

export const ResponseCategorySchema = z.object({
  slug: z.string(),
  name: z.string(),
});
export type ResponseCategoryDTO = z.infer<typeof ResponseCategorySchema>;
