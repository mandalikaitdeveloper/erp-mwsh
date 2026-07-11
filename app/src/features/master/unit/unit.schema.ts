import { z } from "zod";

// 1:1 mirror of api-erp-mandalika `master/unit/unit.schema.ts` (origin/staging
// 489b4d0). Unit (UOM) is a read-only **selector** on mandalika: the BE mounts
// only `GET /api/app/master/unit` returning `{slug,name}`. Units are created
// implicitly by the RM/FG write paths (get-or-create on a free-text `unit`
// string) — there is no unit CRUD here.

export const ResponseUnitSchema = z.object({
    slug: z.string(),
    name: z.string(),
});
export type ResponseUnitDTO = z.infer<typeof ResponseUnitSchema>;

export const QueryUnitSchema = z.object({
    search: z.string().trim().optional(),
    page: z.coerce.number().int().min(1).default(1).optional(),
    take: z.coerce.number().int().min(1).max(100).default(20).optional(),
});
export type QueryUnitDTO = z.infer<typeof QueryUnitSchema>;
