import { z } from "zod";

export const RequestDivisionSchema = z.object({
  name: z
    .string({ message: "Nama wajib diisi" })
    .min(1, "Nama wajib diisi")
    .max(100, "Nama maksimal 100 karakter"),
});
export type RequestDivisionDTO = z.input<typeof RequestDivisionSchema>;

export const ResponseDivisionSchema = RequestDivisionSchema.extend({
  id: z.string().guid(),
  slug: z.string(),
  created_at: z.coerce.date(),
  updated_at: z.coerce.date(),
  deleted_at: z.coerce.date().nullable(),
});
export type ResponseDivisionDTO = z.infer<typeof ResponseDivisionSchema>;

export const ParamDivisionSchema = z.object({
  id: z.string({ message: "ID wajib diisi" }).guid("ID divisi tidak valid"),
});
export type ParamDivisionDTO = z.input<typeof ParamDivisionSchema>;

export const QueryDivisionSchema = z.object({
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
});
export type QueryDivisionDTO = z.infer<typeof QueryDivisionSchema>;

export const ChangeVisibilityQuerySchema = z.object({
  action: z.enum(["hide", "show"], { message: "Aksi tidak valid" }),
});
export type ChangeVisibilityQueryDTO = z.infer<
  typeof ChangeVisibilityQuerySchema
>;

export const ResponseDivisionListSchema = z.object({
  items: z.array(ResponseDivisionSchema),
  total: z.number().int().nonnegative(),
  page: z.number().int().positive(),
  take: z.number().int().positive(),
});
export type ResponseDivisionListDTO = z.infer<typeof ResponseDivisionListSchema>;
