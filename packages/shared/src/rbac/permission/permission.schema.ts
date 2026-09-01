import { z } from "zod";

export const ResponsePermissionItemSchema = z.object({
  key: z.string({ message: 'Key harus berupa teks' }).max(100, 'Key maksimal 100 karakter'),
  description: z.string({ message: 'Deskripsi harus berupa teks' }).max(255, 'Deskripsi maksimal 255 karakter'),
  module: z.string({ message: 'Modul harus berupa teks' }).max(100, 'Modul maksimal 100 karakter'),
  group: z.string({ message: 'Grup harus berupa teks' }).max(100, 'Grup maksimal 100 karakter').optional(),
});
export type ResponsePermissionItemDTO = z.infer<typeof ResponsePermissionItemSchema>;
