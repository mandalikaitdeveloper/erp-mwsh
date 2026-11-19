// app/src/features/auth/auth.bridge.ts
import { ACT_AS_BLOCKED_MESSAGE, setAuthBridge } from "@/lib/api";
import { jotaiStore } from "@/lib/store";
import { errorAtom } from "@/shared/store";
import * as authService from "./auth.service";
import { dedupRefresh } from "./auth.refresh-lock";
import { actAsGenerationAtom, actAsTokenAtom, clearSessionAtom, effectiveTokenAtom, endActAsAtom, isActAsAtom, setTokensAtom } from "./auth.store";

let registered = false;
/**
 * Wires the auth store + service into the dependency-free API client.
 * Call once at startup (router.tsx getRouter). Idempotent.
 */
export function registerAuthBridge(): void {
  if (registered) return;
  registered = true;
  setAuthBridge({
    getToken: () => jotaiStore.get(effectiveTokenAtom),
    isActAs: () => jotaiStore.get(isActAsAtom),
    // End only the session whose token got the 401; a newer session stays.
    // The server session ends too. The DELETE carries the act-as token that got the 401, so the server ends
    // only that session (another tab's newer session stays). Best effort, errors ignored, never retried.
    // A late 401 of an older token than this tab's current one ends nothing and sends nothing.
    onActAsEnded: (token) => {
      if (!token || jotaiStore.get(actAsTokenAtom) !== token) return;
      jotaiStore.set(endActAsAtom);
      // Through the auth service (FA02), not the act-as service (FS1).
      void authService.endActAsSession(token).catch(() => undefined);
    },
    onActAsBlocked: () => jotaiStore.set(errorAtom, { message: ACT_AS_BLOCKED_MESSAGE }),
    refresh: async () => {
      // The session that asked for this refresh. A sign-out, an act-as end or another act-as session during the request
      // makes the new tokens belong to a session that is gone: they must not be applied to the current one.
      const generation = jotaiStore.get(actAsGenerationAtom);
      const actAsToken = jotaiStore.get(actAsTokenAtom);
      // The dedup slot is bound to this session, so a caller of another session never joins this refresh.
      const tokens = await dedupRefresh(() => authService.refresh(), `${generation}|${actAsToken ?? ""}`);
      if (jotaiStore.get(actAsGenerationAtom) !== generation || jotaiStore.get(actAsTokenAtom) !== actAsToken) return;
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
  });
}
