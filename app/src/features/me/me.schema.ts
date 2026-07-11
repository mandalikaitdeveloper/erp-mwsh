import { z } from "zod";

export const RequestUpdateProfileSchema = z.object({
    first_name: z.string().min(1).max(100).optional(),
    last_name: z.string().min(1).max(100).nullable().optional(),
    phone: z.string().min(1).max(20).nullable().optional(),
    whatsapp: z.string().min(1).max(20).nullable().optional(),
});

export const RequestChangePasswordSchema = z.object({
    current_password: z.string().min(1).max(128),
    new_password: z.string().min(8).max(128),
});

export type RequestUpdateProfileDTO = z.input<typeof RequestUpdateProfileSchema>;
export type RequestChangePasswordDTO = z.input<typeof RequestChangePasswordSchema>;

const accountShape = z.object({
    id: z.string(),
    email: z.string(),
    status: z.enum(["PENDING", "ACTIVE", "SUSPENDED"]),
    position: z.object({
        name: z.string(),
        slug: z.string(),
        division: z.object({ name: z.string() }),
    }),
    created_at: z.coerce.date(),
});

const profileShape = z.object({
    first_name: z.string(),
    last_name: z.string().nullable(),
    photo: z.string().nullable(),
    phone: z.string().nullable(),
    whatsapp: z.string().nullable(),
});

export const ResponseMeProfileSchema = z.object({ account: accountShape, profile: profileShape });
export const ResponsePhotoSchema = z.object({ photo: z.string() });

export type ResponseMeProfileDTO = z.infer<typeof ResponseMeProfileSchema>;
export type ResponsePhotoDTO = z.infer<typeof ResponsePhotoSchema>;
