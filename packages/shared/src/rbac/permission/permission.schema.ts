import { z } from "zod";
import { SCOPED_KEY_MAX_LENGTH } from "../scoped-keys.js";

export const ResponsePermissionItemSchema = z.object({
  key: z.string({ message: 'Key harus berupa teks' }).max(SCOPED_KEY_MAX_LENGTH, `Key maksimal ${SCOPED_KEY_MAX_LENGTH} karakter`),
  description: z.string({ message: 'Deskripsi harus berupa teks' }).max(255, 'Deskripsi maksimal 255 karakter'),
  module: z.string({ message: 'Modul harus berupa teks' }).max(100, 'Modul maksimal 100 karakter'),
  group: z.string({ message: 'Grup harus berupa teks' }).max(100, 'Grup maksimal 100 karakter').optional(),
});
export type ResponsePermissionItemDTO = z.infer<typeof ResponsePermissionItemSchema>;
