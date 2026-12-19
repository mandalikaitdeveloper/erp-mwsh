import type { createStore } from "jotai";
import type { AuthUser } from "@/features/auth/auth.schema";
import { accessTokenAtom, currentUserAtom } from "@/features/auth/auth.store";
import type { PermissionKey } from "@/shared/permissions";

type Store = ReturnType<typeof createStore>;

/** A signed-in user whose `/api/auth/me` answer carried (or omitted) the RM Issuance flag (BR5). */
export function makeIssuanceUser(enabled: boolean | undefined, permissions: PermissionKey[] = []): AuthUser {
  return {
    id: "issuance-user",
    email: "issuance@example.test",
    status: "ACTIVE",
    role: "STAFF",
    permissions,
    profile: { first_name: "Issuance", last_name: null, photo: null },
    ...(enabled === undefined ? {} : { features: { rm_issuance_enabled: enabled } }),
  };
}

/** Puts a signed-in user into the store; `enabled` is the value of `features.rm_issuance_enabled`. */
export function seedRmIssuance(store: Store, enabled: boolean | undefined, permissions: PermissionKey[] = []): void {
  store.set(accessTokenAtom, "TOKEN-OF-issuance-user");
  store.set(currentUserAtom, makeIssuanceUser(enabled, permissions));
}
