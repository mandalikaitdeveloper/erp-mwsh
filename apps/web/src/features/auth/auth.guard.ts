import { ApiClientError } from "@/lib/api";
import { isServer } from "@/lib/ssr";
import type { jotaiStore } from "@/lib/store";
import * as authService from "./auth.service";
import { dedupRefresh } from "./auth.refresh-lock";
import { effectiveTokenAtom, setTokensAtom } from "./auth.store";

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
 *
 * Throws `ApiClientError` (status 429) instead of collapsing to `null` when the
 * refresh endpoint is rate-limited — a 429 means "try again shortly", not "no
 * session". Callers must handle it separately from the null (unauthenticated) case,
 * or a rate-limit blip reads to the user as an unexplained logout.
 */
export async function resolveAuthToken(store: Store): Promise<string | null> {
  if (!isServer) {
    // During act-as this is the act-as token, so the shell reads /me of the target.
    const existing = store.get(effectiveTokenAtom);
    if (existing) return existing;
  }

  try {
    const tokens = await dedupRefresh(() => authService.refresh());
    if (!isServer) store.set(setTokensAtom, tokens);
    return tokens.accessToken;
  } catch (err) {
    if (err instanceof ApiClientError && err.status === 429) throw err;
    return null;
  }
}
