import { z } from "zod";

export const RequestRegisterSchema = z.object({
    email: z.string().email().max(100).transform(v => v.toLowerCase()),
    password: z
        .string()
        .min(8)
        .max(128)
        .regex(/[A-Z]/, "Must contain at least one uppercase letter")
        .regex(/[a-z]/, "Must contain at least one lowercase letter")
        .regex(/[0-9]/, "Must contain at least one number")
        .regex(/[^A-Za-z0-9]/, "Must contain at least one special character"),
    first_name: z.string().min(1).max(100),
    last_name: z.string().min(1).max(100).optional(),
});

export const RequestLoginSchema = z.object({
    email: z.string().email().max(100).transform(v => v.toLowerCase()),
    password: z.string().min(1).max(128),
});

export const RequestRefreshSchema = z.object({
    refreshToken: z.string().min(1).optional(),
});

export type RequestRegisterDTO = z.infer<typeof RequestRegisterSchema>;
export type RequestLoginDTO = z.infer<typeof RequestLoginSchema>;
export type RequestRefreshDTO = z.infer<typeof RequestRefreshSchema>;

export type AccessClaims = { sub: string; role: string; perms: string[]; type: "access" };
export type RefreshClaims = { sub: string; jti: string; fid: string; type: "refresh" };
export type DeviceMeta = { ip: string; userAgent: string };
