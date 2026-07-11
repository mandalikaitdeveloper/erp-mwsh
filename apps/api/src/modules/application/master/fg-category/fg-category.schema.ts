import { z } from "zod";

export const QueryCategorySchema = z.object({
    search: z.string().trim().optional(),
    page: z.coerce.number().int().min(1).default(1).optional(),
    take: z.coerce.number().int().min(1).max(100).default(20).optional(),
});
export type QueryCategoryDTO = z.input<typeof QueryCategorySchema>;

export const ResponseCategorySchema = z.object({
    slug: z.string(),
    name: z.string(),
});
export type ResponseCategoryDTO = z.input<typeof ResponseCategorySchema>;
