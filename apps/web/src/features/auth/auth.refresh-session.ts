import type { jotaiStore } from "@/lib/store";
import type { RefreshSession } from "./auth.refresh-lock";
import { actAsGenerationAtom, actAsTokenAtom } from "./auth.store";

type Store = Pick<typeof jotaiStore, "get">;

const keyOf = (store: Store): string => `${store.get(actAsGenerationAtom)}|${store.get(actAsTokenAtom) ?? ""}`;

/**
 * The session of the tab now: its generation (every sign-out and act-as end moves it) and its act-as token. Every browser
 * refresh caller (the request bridge, the bootstrap guard and the refresh action) uses this one definition, so they agree
 * on who is the same session and who is stale.
 */
export function currentRefreshSession(store: Store): RefreshSession {
  const key = keyOf(store);
  return { key, isCurrent: () => keyOf(store) === key };
}
