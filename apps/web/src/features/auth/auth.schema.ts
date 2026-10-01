// Shared schemas & DTOs — single source of truth in @erp/shared (includes .transform on email)
export {
  RequestLoginSchema,
  RequestRefreshSchema,
  type RequestLoginDTO,
  type RequestRefreshDTO,
} from "@erp/shared/auth/auth.schema";

// FE-only response types (not in shared)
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
  /** Added by /me and login; optional for sessions cached before this field shipped. */
  position?: { name: string; slug: string };
  division?: { name: string; slug: string };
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
