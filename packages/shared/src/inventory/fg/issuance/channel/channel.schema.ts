import { z } from "zod";
import { zDate, zQueryNumber, zQueryBool, withListWindow } from "../../../../lib/boundary.js";

export const RequestChannelSchema = z.object({
  code: z.string().min(1, "Kode channel wajib diisi").max(40, "Maksimal 40 karakter"),
  name: z.string().min(1, "Nama channel wajib diisi").max(100, "Maksimal 100 karakter"),
  is_active: z.boolean().optional(),
}).strict();
export type RequestChannelDTO = z.input<typeof RequestChannelSchema>;

export const ResponseChannelSchema = z.object({
  id: z.number(),
  code: z.string(),
  name: z.string(),
  is_active: z.boolean(),
  created_at: zDate,
});
export type ResponseChannelDTO = z.infer<typeof ResponseChannelSchema>;

export const QueryChannelSchema = withListWindow(z.object({
  is_active: zQueryBool.optional(),
  page: zQueryNumber.pipe(z.number().int("Halaman harus bilangan bulat").min(1, "Halaman minimal 1")).default(1).optional(),
  take: zQueryNumber.pipe(z.number().int("Jumlah harus bilangan bulat").min(1, "Minimal 1 baris").max(500, "Maksimal 500 baris")).default(20).optional(),
}).strict());
export type QueryChannelDTO = z.infer<typeof QueryChannelSchema>;

export const ParamChannelSchema = z.object({
  id: zQueryNumber.pipe(z.number().int("ID harus bilangan bulat").positive("ID harus positif")),
});
export type ParamChannelDTO = z.infer<typeof ParamChannelSchema>;
