import { z } from "zod";

// 1:1 mirror of api-erp-mandalika rbac/position/position.schema.ts.

export const RequestPositionSchema = z.object({
    division_id: z.string().uuid("Division ID tidak valid"),
    name: z.string().min(1, "Nama wajib diisi").max(100, "Nama maksimal 100 karakter"),
    slug: z
        .string()
        .min(1, "Slug wajib diisi")
        .max(100, "Slug maksimal 100 karakter")
        .regex(/^[a-z0-9-]+$/, "Slug hanya huruf kecil, angka, dan tanda hubung (-)"),
    is_system: z.boolean().default(false),
    permissions: z.array(z.string()).default([]),
});
export type RequestPositionDTO = z.infer<typeof RequestPositionSchema>;

// PATCH /:id — profile only (no permissions; those go through PUT /:id/permissions).
export const RequestPositionUpdateSchema = RequestPositionSchema.omit({ permissions: true }).partial();
export type RequestPositionUpdateDTO = z.infer<typeof RequestPositionUpdateSchema>;

export const RequestPositionPermissionSchema = z.object({
    permissions: z.array(z.string()),
});
export type RequestPositionPermissionDTO = z.infer<typeof RequestPositionPermissionSchema>;

export const QueryPositionSchema = z.object({
    page: z.coerce.number().int().min(1).default(1).optional(),
    take: z.coerce.number().int().min(1).max(100).default(20).optional(),
    search: z.string().trim().min(1).optional(),
    division_id: z.string().uuid().optional(),
});
export type QueryPositionDTO = z.infer<typeof QueryPositionSchema>;

const InlineDivisionSchema = z.object({
    id: z.string(),
    name: z.string(),
    slug: z.string(),
});

export const ResponsePositionSchema = z.object({
    id: z.string().uuid(),
    division_id: z.string(),
    name: z.string(),
    slug: z.string(),
    is_system: z.boolean(),
    permissions: z.array(z.string()),
    division: InlineDivisionSchema.nullable().optional(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
});
export type ResponsePositionDTO = z.infer<typeof ResponsePositionSchema>;

export const ResponsePositionListSchema = z.object({
    items: z.array(ResponsePositionSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    take: z.number().int().positive(),
});
export type ResponsePositionListDTO = z.infer<typeof ResponsePositionListSchema>;
