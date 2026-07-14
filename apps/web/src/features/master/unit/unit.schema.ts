import { z } from "zod";

export const RequestUnitParamSchema = z.object({
    id: z.coerce.number().int().positive(),
});
export type RequestUnitParamDTO = z.infer<typeof RequestUnitParamSchema>;

export const RequestUnitSchema = z.object({
    name: z
        .string({ error: "Nama unit tidak boleh kosong" })
        .min(1, "Nama unit tidak boleh kosong")
        .max(100, "Nama unit maksimal 100 karakter"),
});
export type RequestUnitDTO = z.input<typeof RequestUnitSchema>;

export const UNIT_SORT_KEYS = ["name", "slug", "id"] as const;

export const QueryUnitSchema = z.object({
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(500).default(25).optional(),
    search: z.string().trim().min(1).optional(),
    sortBy: z.enum(UNIT_SORT_KEYS).default("name").optional(),
    sortOrder: z.enum(["asc", "desc"]).default("asc").optional(),
});
export type QueryUnitDTO = z.infer<typeof QueryUnitSchema>;

export const BulkIdsUnitSchema = z.object({
    ids: z.array(z.number().int().positive()).min(1, "Minimal 1 unit harus dipilih"),
});
export type BulkIdsUnitDTO = z.infer<typeof BulkIdsUnitSchema>;

export const ResponseUnitSchema = z.object({
    id: z.number(),
    name: z.string(),
    slug: z.string(),
});
export type ResponseUnitDTO = z.infer<typeof ResponseUnitSchema>;
