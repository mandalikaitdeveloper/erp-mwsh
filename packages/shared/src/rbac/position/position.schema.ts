import { z } from "zod";

export const RequestPositionSchema = z.object({
  division_id: z
    .string({ message: "Division ID wajib diisi" })
    .guid("Division ID tidak valid"),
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
export type RequestPositionDTO = z.input<typeof RequestPositionSchema>;

export const RequestPositionPermissionSchema = z.object({
  permissions: z.array(z.string({ message: "Permission harus berupa teks" }), {
    message: "Permissions wajib diisi",
  }),
});
export type RequestPositionPermissionDTO = z.input<
  typeof RequestPositionPermissionSchema
>;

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
    .guid("Division ID tidak valid")
    .optional(),
});
export type QueryPositionDTO = z.infer<typeof QueryPositionSchema>;

export const RequestPositionAssignSchema = z.object({
  position_id: z
    .string({ message: "Position ID wajib diisi" })
    .guid("Position ID tidak valid"),
});
export type RequestPositionAssignDTO = z.input<
  typeof RequestPositionAssignSchema
>;

const InlineDivisionSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
});

export const ResponsePositionSchema = RequestPositionSchema.extend({
  id: z.string().guid(),
  slug: z.string(),
  is_system: z.boolean(),
  permissions: z.array(z.string()),
  division: InlineDivisionSchema.nullable().optional(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date(),
  deleted_at: z.coerce.date().nullable(),
});
export type ResponsePositionDTO = z.infer<typeof ResponsePositionSchema>;

export const ParamPositionSchema = z.object({
  id: z.string({ message: "ID wajib diisi" }).guid("ID posisi tidak valid"),
});
export type ParamPositionDTO = z.input<typeof ParamPositionSchema>;

export const ResponsePositionListSchema = z.object({
  items: z.array(ResponsePositionSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().positive(),
});
export type ResponsePositionListDTO = z.infer<typeof ResponsePositionListSchema>;
