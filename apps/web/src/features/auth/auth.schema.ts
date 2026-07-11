// app/src/features/auth/auth.schema.ts
import { z } from "zod";

// Mirror 1:1 of api/src/modules/auth/auth.schema.ts (konvensi SOP: Request*Schema + Request*DTO)
export const RequestRegisterSchema = z.object({
  email: z.string().email().max(100),
  password: z.string().min(8).max(128),
  first_name: z.string().min(1).max(100),
  last_name: z.string().min(1).max(100).optional(),
});

export const RequestLoginSchema = z.object({
  email: z.string().email().max(100),
  password: z.string().min(1).max(128),
});

export const RequestRefreshSchema = z.object({
  refreshToken: z.string().min(1).optional(),
});

export type RequestRegisterDTO = z.input<typeof RequestRegisterSchema>;
export type RequestLoginDTO = z.input<typeof RequestLoginSchema>;
export type RequestRefreshDTO = z.input<typeof RequestRefreshSchema>;

export interface AuthProfile {
  first_name: string;
  last_name: string | null;
  photo: string | null;
}

export interface AuthUser {
  id: string;
  email: string;
  status: "PENDING" | "ACTIVE" | "SUSPENDED";
  role: string; // Role.slug
  permissions: string[]; // Permission.key[]
  profile: AuthProfile;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresIn: number;
  refreshTokenExpiresIn: number;
}

export interface RegisterAccount {
  id: string;
  email: string;
  status: "PENDING" | "ACTIVE" | "SUSPENDED";
  created_at: string;
  user: { first_name: string; last_name: string | null };
}

export type ResponseLoginDTO = { user: AuthUser } & AuthTokens;
export type ResponseRegisterDTO = { account: RegisterAccount };
export type ResponseRefreshDTO = AuthTokens;
export type ResponseLogoutDTO = { ok: true };
export type ResponseMeDTO = { account: AuthUser & { created_at: string } };
