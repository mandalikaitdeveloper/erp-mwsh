// app/src/features/auth/auth.refresh-lock.ts
import { isServer } from "@/lib/ssr";
import type { ResponseRefreshDTO } from "./auth.schema";

type Slot = { session: string | undefined; promise: Promise<ResponseRefreshDTO> };

// Client-only per-tab singleton. NOT used on the server: the module instance is
// shared across concurrent SSR requests, so sharing the in-flight promise would
// leak one user's rotated tokens to another. dedupRefresh bypasses it on server.
let inFlight: Slot | null = null;

/**
 * Ensures N concurrent 401s in one browser tab trigger only ONE /api/auth/refresh.
 * On the server each request must refresh independently, so the dedup slot is skipped.
 *
 * A caller that names its `session` only joins a slot of that same session. When a caller of another session arrives,
 * it starts its own refresh, so it can never receive, and then apply, the tokens that a previous session asked for.
 * A caller without a session (the bootstrap guard) joins any slot, as before, and its own slot is open to all.
 */
export const dedupRefresh = (run: () => Promise<ResponseRefreshDTO>, session?: string): Promise<ResponseRefreshDTO> => {
  if (isServer) return run();
  if (inFlight && (session === undefined || inFlight.session === undefined || inFlight.session === session)) return inFlight.promise;
  const slot: Slot = {
    session,
    promise: run().finally(() => {
      // Clear only our own slot: a newer session may already own it.
      if (inFlight === slot) inFlight = null;
    }),
  };
  inFlight = slot;
  return slot.promise;
};
