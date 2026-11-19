// app/src/features/auth/auth.refresh-lock.ts
import { StaleSessionError } from "@/lib/api";
import { isServer } from "@/lib/ssr";
import type { ResponseRefreshDTO } from "./auth.schema";

/**
 * The session that asks for a refresh. `key` names it (so callers of one session can share a request) and `isCurrent`
 * tells whether it still is the live session of the tab. A refresh is only ever applied or exposed to a caller whose
 * session is still current when the tokens arrive.
 */
export type RefreshSession = { key: string; isCurrent: () => boolean };

/** The session of the caller ended (sign-out, act-as start or end) before its refresh could run or finish. */
export class StaleRefreshSessionError extends StaleSessionError {
  constructor() {
    super();
    this.name = "StaleRefreshSessionError";
  }
}

type Slot = { session: RefreshSession; promise: Promise<ResponseRefreshDTO> };

// Client-only per-tab state. NOT used on the server: the module instance is shared across concurrent SSR requests, so
// sharing the in-flight promise would leak one user's rotated tokens to another. dedupRefresh bypasses it on server.
let inFlight: Slot | null = null;
// Tail of the browser refresh queue. Refresh requests never run in parallel, also across sessions.
let tail: Promise<unknown> = Promise.resolve();

/**
 * Ensures N concurrent 401s in one browser tab trigger only ONE /api/auth/refresh per session, and that two sessions
 * never refresh at the same time. On the server each request must refresh independently, so the queue is skipped.
 *
 * Every browser caller names its session (the bootstrap guard too):
 * - Callers of the same session as the newest request join it.
 * - A caller of another session waits for the running request, and then checks again that its own session is current
 *   before it sends its request. A stale caller never sends one.
 * - The tokens go to a caller only while its session is still current; otherwise it gets a StaleRefreshSessionError and
 *   the tokens are neither applied nor exposed.
 */
export const dedupRefresh = async (run: () => Promise<ResponseRefreshDTO>, session: RefreshSession): Promise<ResponseRefreshDTO> => {
  if (isServer) return run();
  if (!session.isCurrent()) throw new StaleRefreshSessionError();

  let slot = inFlight;
  if (!slot || slot.session.key !== session.key) {
    const created: Slot = {
      session,
      promise: tail
        .then(() => {
          // Recheck before the request: the session may have ended while this caller waited its turn.
          if (!session.isCurrent()) throw new StaleRefreshSessionError();
          return run();
        })
        .finally(() => {
          // Clear only our own slot: a newer session may already own it.
          if (inFlight === created) inFlight = null;
        }),
    };
    tail = created.promise.then(
      () => undefined,
      () => undefined,
    );
    inFlight = created;
    slot = created;
  }

  const tokens = await slot.promise;
  if (!session.isCurrent()) throw new StaleRefreshSessionError();
  return tokens;
};

/**
 * Refreshes for the session that is current now. When that session ends while it waits, the call starts over once for the
 * new current session, so the caller (bootstrap, the refresh action) never gets, or applies, the tokens of an older one.
 */
export const refreshForCurrentSession = async (
  run: () => Promise<ResponseRefreshDTO>,
  currentSession: () => RefreshSession,
): Promise<ResponseRefreshDTO> => {
  try {
    return await dedupRefresh(run, currentSession());
  } catch (error) {
    if (!(error instanceof StaleRefreshSessionError)) throw error;
    return dedupRefresh(run, currentSession());
  }
};
