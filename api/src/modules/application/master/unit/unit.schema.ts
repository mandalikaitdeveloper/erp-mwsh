import { z } from "zod";

export const QueryUnitSchema = z.object({
    search: z.string().trim().optional(),
    page: z.coerce.number().int().min(1).default(1).optional(),
    take: z.coerce.number().int().min(1).max(100).default(20).optional(),
});
export type QueryUnitDTO = z.input<typeof QueryUnitSchema>;

export const ResponseUnitSchema = z.object({
    slug: z.string(),
    name: z.string(),
});
export type ResponseUnitDTO = z.input<typeof ResponseUnitSchema>;
