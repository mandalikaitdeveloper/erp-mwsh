import type { QueryClient } from "@tanstack/react-query";
import { authScopeFromStore } from "@/features/auth/auth-scope";
import { actAsGenerationAtom, actAsTokenAtom, currentUserAtom } from "@/features/auth/auth.store";
import type { jotaiStore } from "@/lib/store";
import { qcIncomingKeys } from "./incoming.queries";

/** Retire outgoing reads synchronously, including when the Incoming page is closed. */
export function watchIncomingScope(client: QueryClient, store: typeof jotaiStore): () => void {
  let scope = authScopeFromStore(store);
  const changed = () => {
    const next = authScopeFromStore(store);
    if (next === scope) return;
    scope = next;
    const outgoing = {
      queryKey: qcIncomingKeys.details(),
      predicate: ({ queryKey }: { queryKey: readonly unknown[] }) => !next || queryKey[3] !== next,
    };
    void client.cancelQueries(outgoing);
    client.removeQueries(outgoing);
  };
  const unsubscribes = [currentUserAtom, actAsTokenAtom, actAsGenerationAtom].map((atom) => store.sub(atom, changed));
  return () => unsubscribes.forEach((unsubscribe) => unsubscribe());
}
