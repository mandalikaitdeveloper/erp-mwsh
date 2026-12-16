import { useEffect } from "react";
import { skipToken, useQueries, useQueryClient } from "@tanstack/react-query";
import { useStore } from "jotai";
import type { ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import { invalidateAllRMStockCaches } from "@/features/inventory/rm/stock/use.stock";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { qcSessionAtom, useQCSession, type QCSession } from "../use.qc-session";
import * as incomingDecisionService from "./incoming-decision.service";
import { incomingQueries, qcIncomingKeys } from "./incoming.queries";

// HOLD to GOOD/REJECT changes stock conditions only; the PO coverage stays the same.
export function useIncomingDecide(slug: string, onRefreshResult?: (fresh: boolean) => void, onCommit?: () => void) {
  type Payload = Omit<Parameters<typeof incomingDecisionService.decide>[1], "idempotency_key">;
  const slot = useCommandAttemptSlot<Payload, QCSession, string>();
  const client = useQueryClient();
  const store = useStore();
  const session = useQCSession();
  const outcome = useCommandOutcome<Payload, ResponseQCIncomingDTO, QCSession, string>({
    slot,
    target: slug,
    readIdentity: () => store.get(qcSessionAtom),
    execute: (payload, idempotency_key, isCurrent, target) =>
      incomingDecisionService.decide(target, { ...payload, idempotency_key }, isCurrent),
    postReplayCodes: ["SAMPLING_PLAN_CHANGED"],
    releaseCodes: ["IDEMPOTENCY_CONFLICT", "SAMPLING_PLAN_CHANGED"],
    refreshQueryKeys: [qcIncomingKeys.scopedDetail(slug, session.scope)],
    onCommit: () => {
      if (store.get(qcSessionAtom) !== session) return;
      onCommit?.();
      void client.invalidateQueries({ queryKey: qcIncomingKeys.lists() });
      void client.invalidateQueries({ queryKey: qcIncomingKeys.detail(slug), refetchType: "none" });
      void invalidateAllRMStockCaches(client);
    },
    onRefreshResult: fresh => {
      if (store.get(qcSessionAtom) === session) onRefreshResult?.(fresh);
    },
  });
  // A new Incoming or session mounts a new page. A queued write cannot leave the retired slot.
  useEffect(() => () => {
    const attempt = slot.get();
    if (attempt) slot.release(attempt.key);
  }, [slot.get, slot.release]);
  return outcome;
}

// The plans of the chosen versions for "Keputusan Kualitas" (BR12, BR14), one read per version. No request without a
// version or a session. read() takes a fresh read for a choice change; the reads stay mounted, so a reload of the detail
// compares each chosen version with a new read (ui.md → comparison). A mounted read does not repeat read().
// enabled false (a closed dialog, or no choose key) keeps every read idle, also when the detail is invalidated (FD06).
export function useIncomingSamplingPlans(slug: string, standards: readonly string[], enabled: boolean) {
  const store = useStore();
  const scope = useAuthScope();
  const client = useQueryClient();
  const options = (standard: string) => incomingQueries.samplingPlans(slug, standard, scope, () => authScopeFromStore(store));
  const reads = useQueries({
    queries: standards.map(standard => {
      const query = options(standard);
      return { ...query, queryFn: enabled && standard && scope ? query.queryFn : skipToken, refetchOnMount: false };
    }),
  });
  const read = (standard: string) => client.query({ ...options(standard), staleTime: 0 });
  return { reads, read };
}
