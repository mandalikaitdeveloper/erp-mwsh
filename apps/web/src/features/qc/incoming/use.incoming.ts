import { useEffect, useState } from "react";
import { skipToken, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { useStore } from "jotai";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import { qcSessionAtom, useQCSession, type QCSession } from "../use.qc-session";
import type { QueryQCIncomingDTO, ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { invalidateAllRMStockCaches } from "@/features/inventory/rm/stock/use.stock";
import { trackingQueries } from "@/features/purchase/tracking/tracking.queries";
import * as incomingService from "./incoming.service";
import { incomingQueries, qcIncomingKeys } from "./incoming.queries";
import { useQCMutation } from "./qc-mutation";

// The hook owns idempotency_key (see useQCMutation); callers send the rest of the body.
type Vars<T> = Omit<T, "idempotency_key">;

// Allocation, receipt, and count change the PO: detail, list, open lines, and RM planning (contract §13).
const PURCHASE_KEYS = [purchasePoKeys.all, candidatesKeys.all, forecastRmKeys.all];
const own = (slug: string) => [qcIncomingKeys.lists(), qcIncomingKeys.detail(slug)];

export function useIncomingMutationSession(open: boolean): string {
  const [sessionId, setSessionId] = useState("");
  useEffect(() => {
    setSessionId(open ? crypto.randomUUID() : "");
  }, [open]);
  return sessionId;
}

// enabled false (a closed picker dialog) sends no request.
export function useIncomingList(query: Partial<QueryQCIncomingDTO>, enabled = true) {
  return useQuery({ ...incomingQueries.list(query), queryFn: enabled ? incomingQueries.list(query).queryFn : skipToken });
}

// QC warehouse choices for a new arrival (Tandai Tiba, receipt-flow BR17). The lookup needs the Tandai
// Tiba keys only, never a Warehouse key. No request while disabled.
export function useQCWarehouseOptions({ enabled }: { enabled: boolean }) {
  const lookup = useQuery({
    ...trackingQueries.qcWarehouses(),
    queryFn: enabled ? trackingQueries.qcWarehouses().queryFn : skipToken,
  });
  const options = (lookup.data ?? []).map(({ slug, name }) => ({ value: slug, label: name }));
  // Only a loaded empty list gets a message.
  const emptyMessage = !enabled || !lookup.isSuccess || options.length > 0
    ? null
    : "Belum ada gudang dengan peran QC Incoming. Minta admin gudang menambahkannya.";
  // A failed read leaves the picker empty: the caller shows the error and retry.
  const isError = enabled && lookup.isError;
  const retry = () => void lookup.refetch();
  return { options, isLoading: lookup.isLoading, emptyMessage, isError, retry };
}

// skipToken (not enabled) also blocks a manual refetch without a slug.
export function useIncomingDetail(slug: string | undefined) {
  const store = useStore();
  const scope = useAuthScope();
  const options = incomingQueries.detail(slug ?? "", scope, () => authScopeFromStore(store));
  return useQuery({ ...options, queryFn: slug && scope ? options.queryFn : skipToken });
}

export function useIncomingEdit(slug: string) {
  return useQCMutation<ResponseQCIncomingDTO, Vars<Parameters<typeof incomingService.edit>[1]>>({
    mutationFn: (body, idempotency_key) => incomingService.edit(slug, { ...body, idempotency_key }),
    invalidates: () => [...own(slug), ...PURCHASE_KEYS],
    reloads: () => own(slug),
  });
}

export function useIncomingReceive(slug: string) {
  return useQCMutation<ResponseQCIncomingDTO, Vars<Parameters<typeof incomingService.receive>[1]>>({
    mutationFn: (body, idempotency_key) => incomingService.receive(slug, { ...body, idempotency_key }),
    invalidates: () => [...own(slug), ...PURCHASE_KEYS],
    alsoInvalidate: invalidateAllRMStockCaches,
    reloads: () => own(slug),
  });
}

export function useIncomingCount(slug: string, sessionId: string) {
  return useQCMutation<ResponseQCIncomingDTO, Vars<Parameters<typeof incomingService.count>[1]>>({
    mutationFn: (body, idempotency_key) => incomingService.count(slug, { ...body, idempotency_key }),
    fingerprint: (body) => ({ sessionId, body }),
    invalidates: () => [...own(slug), ...PURCHASE_KEYS],
    alsoInvalidate: invalidateAllRMStockCaches,
    reloads: () => own(slug),
  });
}

// HOLD to GOOD/REJECT changes stock conditions only; the PO coverage stays the same.
export function useIncomingDecide(slug: string, onRefreshResult?: (fresh: boolean) => void, onCommit?: () => void) {
  type Payload = Vars<Parameters<typeof incomingService.decide>[1]>;
  const slot = useCommandAttemptSlot<Payload, QCSession, string>();
  const client = useQueryClient();
  const store = useStore();
  const session = useQCSession();
  const outcome = useCommandOutcome<Payload, ResponseQCIncomingDTO, QCSession, string>({
    slot,
    target: slug,
    readIdentity: () => store.get(qcSessionAtom),
    execute: (payload, idempotency_key, isCurrent, target) =>
      incomingService.decide(target, { ...payload, idempotency_key }, isCurrent),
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

// A count correction passes a dialog-open sessionId; reason-dialog corrections pass none.
export function useIncomingCorrect(slug: string, sessionId?: string) {
  return useQCMutation<ResponseQCIncomingDTO, Vars<Parameters<typeof incomingService.correct>[1]>>({
    mutationFn: (body, idempotency_key) => incomingService.correct(slug, { ...body, idempotency_key }),
    fingerprint: sessionId === undefined ? undefined : (body) => ({ sessionId, body }),
    invalidates: () => [...own(slug), ...PURCHASE_KEYS],
    alsoInvalidate: invalidateAllRMStockCaches,
    reloads: () => own(slug),
  });
}

export function useIncomingCancel(slug: string) {
  return useQCMutation<ResponseQCIncomingDTO, Vars<Parameters<typeof incomingService.cancel>[1]>>({
    mutationFn: (body, idempotency_key) => incomingService.cancel(slug, { ...body, idempotency_key }),
    invalidates: () => [...own(slug), ...PURCHASE_KEYS],
    reloads: () => own(slug),
  });
}
