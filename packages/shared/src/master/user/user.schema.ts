import { z } from "zod";

export const QueryMasterUserSchema = z.object({
  search: z
    .string({ message: "Pencarian harus berupa teks" })
    .trim()
    .optional(),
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
    .max(500, "Jumlah data maksimal 500")
    .default(20)
    .optional(),
});
export type QueryMasterUserDTO = z.infer<typeof QueryMasterUserSchema>;

export const ResponseMasterUserSchema = z.object({
  id: z.string().guid(),
  email: z.string(),
  first_name: z.string(),
  last_name: z.string().nullable(),
});
export type ResponseMasterUserDTO = z.infer<typeof ResponseMasterUserSchema>;
