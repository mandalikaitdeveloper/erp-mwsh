// app/src/features/auth/auth.bridge.ts
import { setAuthBridge } from "@/lib/api";
import { jotaiStore } from "@/lib/store";
import * as authService from "./auth.service";
import { dedupRefresh } from "./auth.refresh-lock";
import { accessTokenAtom, clearSessionAtom, setTokensAtom } from "./auth.store";

let registered = false;

/**
 * Wires the auth store + service into the dependency-free API client.
 * Call once at startup (router.tsx getRouter). Idempotent.
 */
export function registerAuthBridge(): void {
  if (registered) return;
  registered = true;
  setAuthBridge({
    getToken: () => jotaiStore.get(accessTokenAtom),
    refresh: async () => {
      const tokens = await dedupRefresh(() => authService.refresh());
      jotaiStore.set(setTokensAtom, tokens);
    },
    onAuthFail: () => jotaiStore.set(clearSessionAtom),
    onAccountInactive: () => {
      jotaiStore.set(clearSessionAtom);
      // Hard redirect (bridge runs outside React, no router handle). Notice param
      // is parsed by the login route + shown as a banner.
      if (typeof window !== "undefined") {
        window.location.assign("/login?notice=inactive");
      }
    },
    onForbidden: () => {
      if (typeof window !== "undefined") {
        window.location.assign("/?notice=forbidden");
      }
    },
  });
}
