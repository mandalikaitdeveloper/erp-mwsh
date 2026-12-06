import { atom, useAtomValue } from "jotai";
import { selectAtom } from "jotai/utils";
import { authScope } from "@/features/auth/auth-scope";
import { actAsGenerationAtom, actAsTokenAtom, currentUserAtom } from "@/features/auth/auth.store";

const qcScope = atom(get => authScope({
  user: get(currentUserAtom), actAsActive: get(actAsTokenAtom) !== null, generation: get(actAsGenerationAtom),
}));

export type QCSession = { scope: string; revision: number };

// Count grant changes even when React batches removal and restoration into one render.
export const qcSessionAtom = selectAtom(qcScope, (scope, previous?: QCSession): QCSession =>
  ({ scope, revision: (previous?.revision ?? 0) + 1 }));

export function useQCSession() {
  return useAtomValue(qcSessionAtom);
}
