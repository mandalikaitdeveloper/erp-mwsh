import { z } from "zod";

// 1:1 mirror of api-erp-mandalika `master/rm-category/rm-category.schema.ts`
// (origin/staging 489b4d0). RM category is a read-only **selector** on mandalika:
// the BE mounts only `GET /api/app/master/rm-category` returning `{slug,name}`.
// Categories are created implicitly by the RM write path (get-or-create on a
// free-text `raw_mat_category` string) — there is no category CRUD here.

export const ResponseRMCategorySchema = z.object({
    slug: z.string(),
    name: z.string(),
});
export type ResponseRMCategoryDTO = z.infer<typeof ResponseRMCategorySchema>;

export const QueryRMCategorySchema = z.object({
    search: z.string().trim().optional(),
    page: z.coerce.number().int().min(1).default(1).optional(),
    take: z.coerce.number().int().min(1).max(100).default(20).optional(),
});
// z.infer (not z.input): coerced fields type as `unknown` under z.input, which
// breaks apiFetch searchParams typing.
export type QueryRMCategoryDTO = z.infer<typeof QueryRMCategorySchema>;
