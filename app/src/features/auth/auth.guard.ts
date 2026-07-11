import { isServer } from "@/lib/ssr";
import type { jotaiStore } from "@/lib/store";
import * as authService from "./auth.service";
import { dedupRefresh } from "./auth.refresh-lock";
import { accessTokenAtom, setTokensAtom } from "./auth.store";

type Store = typeof jotaiStore;

/**
 * Resolve the current access token for a route `beforeLoad`. Reads the in-memory
 * token first; if absent (fresh SSR render or reload) it bootstraps once from the
 * httpOnly refresh cookie. Returns null when unauthenticated.
 *
 * Shared by the protected shell guard (require auth) and the public `(auth)` guard
 * (redirect away when already authenticated) so both behave identically on the
 * server, where the in-memory token is always null and only the cookie is present.
 *
 * SECURITY — server: `jotaiStore` is a per-process singleton shared across
 * concurrent SSR requests. We must NOT persist the bootstrapped token into it on
 * the server, or one request's token would leak into another's. The token is
 * returned for the current request to use locally (e.g. `me(token)`); the client
 * re-bootstraps into its own per-tab store on hydration. Only the client persists.
 */
export async function resolveAuthToken(store: Store): Promise<string | null> {
  if (!isServer) {
    const existing = store.get(accessTokenAtom);
    if (existing) return existing;
  }

  try {
    const tokens = await dedupRefresh(() => authService.refresh());
    if (!isServer) store.set(setTokensAtom, tokens);
    return tokens.accessToken;
  } catch {
    return null;
  }
}
