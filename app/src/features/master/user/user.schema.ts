import { z } from "zod";

// 1:1 mirror of backend `master/user/user.schema.ts`. Diff vs BE: empty.

// ─── Query ────────────────────────────────────────────────────────
export const QueryMasterUserSchema = z.object({
    search: z.string({ message: "Pencarian harus berupa teks" }).trim().optional(),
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
});
export type QueryMasterUserDTO = z.infer<typeof QueryMasterUserSchema>;

// ─── Response (thin selector) ─────────────────────────────────────
export const ResponseMasterUserSchema = z.object({
    id: z.string().uuid(),
    email: z.string(),
    first_name: z.string(),
    last_name: z.string().nullable(),
});
export type ResponseMasterUserDTO = z.infer<typeof ResponseMasterUserSchema>;

/** Render a selector label from the nullable `last_name`. */
export const masterUserLabel = (u: Pick<ResponseMasterUserDTO, "first_name" | "last_name">): string =>
    u.last_name ? `${u.first_name} ${u.last_name}` : u.first_name;
