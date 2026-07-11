import { z } from "zod";

export const ResponsePermissionItemSchema = z.object({
    key: z.string({ message: 'Key harus berupa teks' }).max(100, 'Key maksimal 100 karakter'),
    description: z.string({ message: 'Deskripsi harus berupa teks' }).max(255, 'Deskripsi maksimal 255 karakter'),
    module: z.string({ message: 'Modul harus berupa teks' }).max(100, 'Modul maksimal 100 karakter'),
});

export const ResponsePermissionSchema = z.object({
    data: z.array(ResponsePermissionItemSchema, { message: 'Data harus berupa array' }),
});

export type ResponsePermissionItemDTO = z.infer<typeof ResponsePermissionItemSchema>;
export type ResponsePermissionDTO = z.infer<typeof ResponsePermissionSchema>;
