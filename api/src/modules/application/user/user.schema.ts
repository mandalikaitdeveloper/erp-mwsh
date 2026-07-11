import { z } from "zod";

// ─── Request ──────────────────────────────────────────────────────
// Semua field yang mungkin ada di request body (create ATAU update ATAU status).
// Route layer terapkan .omit() / .pick() / .partial() sesuai operasi.
export const RequestUserSchema = z.object({
    email: z
        .string({ message: "Email harus berupa teks" })
        .email("Format email tidak valid")
        .max(100, "Email maksimal 100 karakter")
        .transform((v) => v.toLowerCase()),
    password: z
        .string({ message: "Password harus berupa teks" })
        .min(8, "Password minimal 8 karakter")
        .max(128, "Password maksimal 128 karakter")
        .regex(/[A-Z]/, "Password harus memiliki setidaknya satu huruf besar")
        .regex(/[a-z]/, "Password harus memiliki setidaknya satu huruf kecil")
        .regex(/[0-9]/, "Password harus memiliki setidaknya satu angka")
        .regex(/[^A-Za-z0-9]/, "Password harus memiliki setidaknya satu karakter spesial"),
    position_id: z
        .string({ message: "Position ID harus berupa teks" })
        .uuid("ID posisi tidak valid"),
    first_name: z
        .string({ message: "Nama depan harus berupa teks" })
        .min(1, "Nama depan tidak boleh kosong")
        .max(100, "Nama depan maksimal 100 karakter"),
    last_name: z
        .string({ message: "Nama belakang harus berupa teks" })
        .max(100, "Nama belakang maksimal 100 karakter")
        .nullable()
        .optional(),
    status: z.enum(["ACTIVE", "PENDING", "SUSPENDED"], {
        message: "Status tidak valid",
    }),
});
export type RequestUserDTO = z.input<typeof RequestUserSchema>;

export const RequestResetPasswordSchema = RequestUserSchema.pick({ password: true });
export type RequestResetPasswordDTO = z.input<typeof RequestResetPasswordSchema>;

// ─── Response ─────────────────────────────────────────────────────
export const ResponseUserSchema = z.object({
    id: z.string({ message: "ID harus berupa teks" }).uuid(),
    email: z.string({ message: "Email harus berupa teks" }),
    status: z.enum(["PENDING", "ACTIVE", "SUSPENDED"], {
        message: "Status tidak valid",
    }),
    is_restricted: z.boolean({ message: "is_restricted harus berupa boolean" }),
    position: z.object({
        id: z.string().uuid(),
        name: z.string(),
        slug: z.string(),
        is_system: z.boolean(),
    }),
    profile: z.object({
        first_name: z.string(),
        last_name: z.string().nullable(),
        photo: z.string().nullable(),
        phone: z.string().nullable(),
        whatsapp: z.string().nullable(),
    }),
    created_at: z.coerce.date(),
    updated_at: z.coerce.date(),
});
export type ResponseUserDTO = z.infer<typeof ResponseUserSchema>;

// ─── Query ────────────────────────────────────────────────────────
export const QueryUserSchema = z.object({
    search: z.string({ message: "Pencarian harus berupa teks" }).optional(),
    position_id: z
        .string({ message: "Position ID harus berupa teks" })
        .uuid("ID posisi tidak valid")
        .optional(),
    status: z
        .enum(["ACTIVE", "PENDING", "SUSPENDED"], {
            message: "Status tidak valid",
        })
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
        .max(100, "Jumlah data maksimal 100")
        .default(20)
        .optional(),
});
export type QueryUserDTO = z.infer<typeof QueryUserSchema>;

// ─── Param ────────────────────────────────────────────────────────
export const ParamUserSchema = z.object({
    id: z.string({ message: "ID harus berupa teks" }).uuid("ID tidak valid"),
});
export type ParamUserDTO = z.input<typeof ParamUserSchema>;
