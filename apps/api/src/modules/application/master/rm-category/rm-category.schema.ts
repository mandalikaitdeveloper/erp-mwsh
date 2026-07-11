import { z } from "zod";

export const QueryRMCategorySchema = z.object({
    search: z.string().trim().optional(),
    page:   z.coerce.number().int().min(1).default(1).optional(),
    take:   z.coerce.number().int().min(1).max(100).default(20).optional(),
});
export type QueryRMCategoryDTO = z.input<typeof QueryRMCategorySchema>;

export const ResponseRMCategorySchema = z.object({
    slug: z.string(),
    name: z.string(),
});
export type ResponseRMCategoryDTO = z.input<typeof ResponseRMCategorySchema>;
