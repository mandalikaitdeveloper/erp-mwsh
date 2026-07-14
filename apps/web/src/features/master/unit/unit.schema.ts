import { z } from "zod";

import {
    QueryUnitSchema as SharedQueryUnitSchema,
    ResponseUnitSchema as SharedResponseUnitSchema,
} from "@erp/shared/master/unit/unit.schema";

export const UNIT_SORT_KEYS = ["name", "slug", "id"] as const;

export const QuerySchemaSort = z.object({
    sortBy: z.enum(UNIT_SORT_KEYS).optional(),
    sortOrder: z.enum(["asc", "desc"]).optional(),
});

// Extend the shared QueryUnitSchema with sort fields (FE-only; shared lacks them).
export const QueryUnitSchema = SharedQueryUnitSchema.merge(QuerySchemaSort);
// QueryUnitDTO: use z.infer for proper coercion types (shared uses z.input → unknown).
export type QueryUnitDTO = z.infer<typeof QueryUnitSchema>;

// ResponseUnitDTO: shared has slug + name; FE adds id.
export const ResponseUnitSchema = SharedResponseUnitSchema.extend({
    id: z.number(),
});
export type ResponseUnitDTO = z.infer<typeof ResponseUnitSchema>;

export const RequestUnitParamSchema = z.object({
    id: z.coerce.number().int().positive(),
});
export type RequestUnitParamDTO = z.infer<typeof RequestUnitParamSchema>;

export const RequestUnitSchema = z.object({
    name: z.string({ message: "Nama harus berupa teks" }).trim().min(1, "Nama tidak boleh kosong").max(100, "Nama maksimal 100 karakter"),
    slug: z.string({ message: "Slug harus berupa teks" }).trim().min(1, "Slug tidak boleh kosong").max(50, "Slug maksimal 50 karakter").regex(/^[a-z0-9-]+$/, "Slug hanya boleh huruf kecil, angka, dan tanda hubung"),
});
export type RequestUnitDTO = z.input<typeof RequestUnitSchema>;

export const BulkIdsUnitSchema = z.object({
    ids: z.array(z.coerce.number().int().positive()).min(1, "Pilih minimal 1 unit").max(100, "Maksimal 100 unit per operasi"),
});
export type BulkIdsUnitDTO = z.infer<typeof BulkIdsUnitSchema>;
