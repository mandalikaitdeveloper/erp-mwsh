import { z } from "zod";

// 1:1 mirror of api-erp-mandalika rbac/division/division.schema.ts.

export const RequestDivisionSchema = z.object({
    name: z.string().min(1, "Nama wajib diisi").max(100, "Nama maksimal 100 karakter"),
    slug: z
        .string()
        .min(1, "Slug wajib diisi")
        .max(100, "Slug maksimal 100 karakter")
        .regex(/^[a-z0-9-]+$/, "Slug hanya huruf kecil, angka, dan tanda hubung (-)"),
});
export type RequestDivisionDTO = z.infer<typeof RequestDivisionSchema>;

// z.infer (output) — z.coerce fields type as `unknown` under z.input.
export const QueryDivisionSchema = z.object({
    page: z.coerce.number().int().min(1).default(1).optional(),
    take: z.coerce.number().int().min(1).max(100).default(20).optional(),
    search: z.string().trim().min(1).optional(),
});
export type QueryDivisionDTO = z.infer<typeof QueryDivisionSchema>;

export const ResponseDivisionSchema = z.object({
    id: z.string().uuid(),
    name: z.string(),
    slug: z.string(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
});
export type ResponseDivisionDTO = z.infer<typeof ResponseDivisionSchema>;

export const ResponseDivisionListSchema = z.object({
    items: z.array(ResponseDivisionSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    take: z.number().int().positive(),
});
export type ResponseDivisionListDTO = z.infer<typeof ResponseDivisionListSchema>;
