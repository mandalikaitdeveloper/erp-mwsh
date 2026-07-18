// app/src/features/auth/auth.store.ts
import { atom } from "jotai";
import { SUPER_ADMIN_ROLES, WILDCARD_PERMISSION } from "@/shared/permissions";
import type { AuthTokens, AuthUser } from "./auth.schema";

export const accessTokenAtom = atom<string | null>(null);
export const accessTokenExpiresAtAtom = atom<number | null>(null); // epoch ms
export const currentUserAtom = atom<AuthUser | null>(null);

export const isAuthenticatedAtom = atom((get) => !!get(accessTokenAtom));

/** Permission keys held by the current user (empty when unauthenticated). */
export const permissionsAtom = atom((get) => get(currentUserAtom)?.permissions ?? []);

/** True when the user bypasses every permission check (system position, wildcard perm, or super-admin role). */
export const isSuperAdminAtom = atom((get) => {
  const user = get(currentUserAtom);
  if (!user) return false;
  return (
    user.is_system === true ||
    (user.permissions ?? []).includes(WILDCARD_PERMISSION) ||
    SUPER_ADMIN_ROLES.includes(user.role)
  );
});

/** Set full session after /api/auth/login. */
export const setSessionAtom = atom(
  null,
  (_get, set, payload: { user: AuthUser; tokens: AuthTokens }) => {
    set(currentUserAtom, payload.user);
    set(accessTokenAtom, payload.tokens.accessToken);
    set(accessTokenExpiresAtAtom, Date.now() + payload.tokens.accessTokenExpiresIn * 1000);
  },
);

/** Rotate access token after /api/auth/refresh — user unchanged. */
export const setTokensAtom = atom(null, (_get, set, tokens: AuthTokens) => {
  set(accessTokenAtom, tokens.accessToken);
  set(accessTokenExpiresAtAtom, Date.now() + tokens.accessTokenExpiresIn * 1000);
});

/** Clear all session state — post-logout / failed 401 retry. */
export const clearSessionAtom = atom(null, (_get, set) => {
  set(currentUserAtom, null);
  set(accessTokenAtom, null);
  set(accessTokenExpiresAtAtom, null);
});
