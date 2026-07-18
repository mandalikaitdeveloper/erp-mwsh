// app/src/features/auth/auth.schema.ts
import { z } from "zod";

export const RequestLoginSchema = z.object({
  email: z.string().email().max(100),
  password: z.string().min(1).max(128),
});

export const RequestRefreshSchema = z.object({
  refreshToken: z.string().min(1).optional(),
});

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
  /** Position.is_system — mirrors the BE requirePerm bypass. Optional: sessions cached before the field shipped omit it. */
  is_system?: boolean;
  profile: AuthProfile;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  accessTokenExpiresIn: number;
  refreshTokenExpiresIn: number;
}

export type ResponseLoginDTO = { user: AuthUser } & AuthTokens;
export type ResponseRefreshDTO = AuthTokens;
export type ResponseLogoutDTO = { ok: true };
export type ResponseMeDTO = { account: AuthUser & { created_at: string } };
