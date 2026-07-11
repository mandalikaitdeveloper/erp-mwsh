// app/src/features/auth/auth.refresh-lock.ts
import { isServer } from "@/lib/ssr";
import type { ResponseRefreshDTO } from "./auth.schema";

// Client-only per-tab singleton. NOT used on the server: the module instance is
// shared across concurrent SSR requests, so sharing the in-flight promise would
// leak one user's rotated tokens to another. dedupRefresh bypasses it on server.
let inFlight: Promise<ResponseRefreshDTO> | null = null;

/**
 * Ensures N concurrent 401s in one browser tab trigger only ONE /api/auth/refresh.
 * On the server each request must refresh independently, so the dedup slot is skipped.
 */
export const dedupRefresh = (run: () => Promise<ResponseRefreshDTO>): Promise<ResponseRefreshDTO> => {
  if (isServer) return run();
  if (!inFlight) {
    inFlight = run().finally(() => {
      inFlight = null;
    });
  }
  return inFlight;
};
