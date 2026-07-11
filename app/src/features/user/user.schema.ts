import { z } from "zod";

// User account status. NOTE: `@/shared/types` STATUS has no SUSPENDED, so — like
// `iam/account` — the user module defines its own enum (mirrors BE STATUS).
export const USER_STATUS = ["PENDING", "ACTIVE", "SUSPENDED"] as const;
export const UserStatusSchema = z.enum(USER_STATUS);
export type UserStatusDTO = z.infer<typeof UserStatusSchema>;

/** Status dropdown options `{ value, label }` for SelectForm / SelectFilter. */
export const STATUS_OPTIONS = USER_STATUS.map((s) => ({ value: s, label: s }));

// ─── Request (base schema — consumers apply .omit()/.pick()/.partial()) ───────
// 1:1 mirror of api-erp-mandalika user.schema.ts RequestUserSchema.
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
    status: UserStatusSchema,
});
export type RequestUserDTO = z.input<typeof RequestUserSchema>;

// ─── Consumer schemas (one base, utility types applied inline per SOP) ─────────
export const CreateUserSchema = RequestUserSchema.omit({ status: true });
export type CreateUserDTO = z.input<typeof CreateUserSchema>;

export const UpdateProfileSchema = RequestUserSchema.pick({
    first_name: true,
    last_name: true,
})
    .partial()
    .refine((d) => d.first_name !== undefined || d.last_name !== undefined, {
        message: "Minimal satu field harus diisi",
    });
export type UpdateProfileDTO = z.input<typeof UpdateProfileSchema>;

export const ChangePositionSchema = RequestUserSchema.pick({ position_id: true });
export type ChangePositionDTO = z.input<typeof ChangePositionSchema>;

export const ChangeStatusSchema = RequestUserSchema.pick({ status: true });
export type ChangeStatusDTO = z.input<typeof ChangeStatusSchema>;

// ─── Response (mirror BE verbatim — z.coerce.date() for date fields) ──────────
export const ResponseUserSchema = z.object({
    id: z.string().uuid(),
    email: z.string(),
    status: UserStatusSchema,
    is_restricted: z.boolean(),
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

export const ResponseUserListSchema = z.object({
    items: z.array(ResponseUserSchema),
    total: z.number().int().nonnegative(),
    page: z.number().int().positive(),
    take: z.number().int().positive(),
});
export type ResponseUserListDTO = z.infer<typeof ResponseUserListSchema>;

// ─── Query ────────────────────────────────────────────────────────────────────
export const QueryUserSchema = z.object({
    search: z.string().trim().min(1).optional(),
    position_id: z.string().uuid().optional(),
    status: UserStatusSchema.optional(),
    page: z.coerce.number().int().positive().default(1).optional(),
    take: z.coerce.number().int().positive().max(100).default(20).optional(),
});
export type QueryUserDTO = z.input<typeof QueryUserSchema>;
// Parsed/validated shape (page & take coerced to number) — matches the route's
// `validateSearch` output, used by the URL-driven table state.
export type QueryUserOutputDTO = z.infer<typeof QueryUserSchema>;
