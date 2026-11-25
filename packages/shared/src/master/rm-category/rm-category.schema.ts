import { z } from "zod";
import { zQueryNumber, withListWindow } from "../../lib/boundary.js";

export const QueryRMCategorySchema = withListWindow(z.object({
  search: z.string().trim().max(100).optional(),
  page: zQueryNumber.pipe(z.number().int().min(1)).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int().min(1).max(500)).default(20).optional(),
}));
export type QueryRMCategoryDTO = z.infer<typeof QueryRMCategorySchema>;

export const ResponseRMCategorySchema = z.object({
  slug: z.string(),
  name: z.string(),
});
export type ResponseRMCategoryDTO = z.infer<typeof ResponseRMCategorySchema>;
