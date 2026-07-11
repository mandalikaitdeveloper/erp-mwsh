import { z } from "zod";

export const RequestPositionSchema = z.object({
    division_id: z
        .string({ message: "Division ID wajib diisi" })
        .uuid("Division ID tidak valid"),
    name: z
        .string({ message: "Nama wajib diisi" })
        .min(1, "Nama wajib diisi")
        .max(100, "Nama maksimal 100 karakter"),
    is_system: z.boolean().default(false),
    permissions: z
        .array(z.string({ message: "Permission harus berupa teks" }), {
            message: "Permissions harus berupa array",
        })
        .default([]),
});

export const RequestPositionPermissionSchema = z.object({
    permissions: z.array(
        z.string({ message: "Permission harus berupa teks" }),
        { message: "Permissions wajib diisi" },
    ),
});

export const QueryPositionSchema = z.object({
    page: z.coerce
        .number({ message: "Halaman harus berupa angka" })
        .int("Halaman harus berupa angka bulat")
        .min(1, "Halaman minimal 1")
        .default(1)
        .optional(),
    take: z.coerce
        .number({ message: "Jumlah data harus berupa angka" })
        .int("Jumlah data harus berupa angka bulat")
        .min(1, "Jumlah data minimal 1")
        .max(100, "Jumlah data maksimal 100")
        .default(20)
        .optional(),
    search: z.string({ message: "Pencarian harus berupa teks" }).optional(),
    division_id: z
        .string({ message: "Division ID harus berupa teks" })
        .uuid("Division ID tidak valid")
        .optional(),
});

export const RequestPositionAssignSchema = z.object({
    position_id: z
        .string({ message: "Position ID wajib diisi" })
        .uuid("Position ID tidak valid"),
});

export type RequestPositionDTO = z.input<typeof RequestPositionSchema>;
export type RequestPositionPermissionDTO = z.input<
    typeof RequestPositionPermissionSchema
>;
export type QueryPositionDTO = z.infer<typeof QueryPositionSchema>;
export type RequestPositionAssignDTO = z.infer<
    typeof RequestPositionAssignSchema
>;

export const ResponsePositionSchema = RequestPositionSchema.extend({
    id: z.string().uuid(),
    slug: z.string(),
    is_system: z.boolean(),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
    deleted_at: z.coerce.date().nullable(),
});

export type ResponsePositionDTO = z.infer<typeof ResponsePositionSchema>;
