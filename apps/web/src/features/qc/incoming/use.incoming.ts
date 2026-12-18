import { useEffect, useState } from "react";
import { skipToken, useQueries, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import type { ResponsePurchaseTrackingDestinationWarehouseListDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { useCommandAttemptSlot, type CommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { useStore } from "jotai";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import { qcSessionAtom, useQCSession, type QCSession } from "../use.qc-session";
import type { QueryQCIncomingDTO, ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { invalidateItemStockCaches } from "@/features/warehouse/stock/stock/stock.queries";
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

// Destination choices of Tandai Tiba (BR12, BR13). `options` holds the RM warehouses for the shipment destination;
// `finishGoodsOptions` holds the FG warehouses for a Kertas Tester item. The lookup needs the Tandai Tiba keys
// only, never a Warehouse key. No request while disabled.
export function useDestinationWarehouseOptions({ enabled }: { enabled: boolean }) {
  const lookup = useQuery({
    ...trackingQueries.destinationWarehouses(),
    queryFn: enabled ? trackingQueries.destinationWarehouses().queryFn : skipToken,
  });
  return useDestinationChoices(lookup, enabled);
}

// Destination choices of Terima Fisik (BR14). The QC route needs qc:incoming:receive only (FS01-B1); the receive dialog
// uses this hook, never the Tandai Tiba lookup. No request while disabled.
export function useReceiveDestinationOptions({ enabled }: { enabled: boolean }) {
  const lookup = useQuery({
    ...incomingQueries.destinationWarehouses(),
    queryFn: enabled ? incomingQueries.destinationWarehouses().queryFn : skipToken,
  });
  return useDestinationChoices(lookup, enabled);
}

// Shapes a destination lookup into the picker choices: RM for the shipment destination, FG for a Kertas Tester item.
function useDestinationChoices(lookup: Pick<UseQueryResult<ResponsePurchaseTrackingDestinationWarehouseListDTO>, "data" | "isSuccess" | "isError" | "isLoading" | "refetch">, enabled: boolean) {
  const warehouses = lookup.data ?? [];
  const options = warehouses.filter(({ kind }) => kind === "RM").map(({ slug, name }) => ({ value: slug, label: name }));
  const finishGoodsOptions = warehouses.filter(({ kind }) => kind === "FG").map(({ slug, name }) => ({ value: slug, label: name }));
  // Only a loaded list without an RM warehouse gets a message.
  const emptyMessage = !enabled || !lookup.isSuccess || options.length > 0
    ? null
    : "Belum ada gudang RM aktif. Minta admin gudang menambahkannya.";
  // A failed read leaves the picker empty: the caller shows the error and retry.
  const isError = enabled && lookup.isError;
  const retry = () => void lookup.refetch();
  return { options, finishGoodsOptions, isLoading: lookup.isLoading, emptyMessage, isError, retry };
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

type ReceivePayload = Vars<Parameters<typeof incomingService.receive>[1]>;
export type IncomingReceiveSlot = CommandAttemptSlot<ReceivePayload, QCSession, string>;

// The page owns the receive slot: its attempt outlives the dialog that started it (FS12-1).
export const useIncomingReceiveSlot = (): IncomingReceiveSlot => useCommandAttemptSlot<ReceivePayload, QCSession, string>();

// Codes the receive raises after its replay check (receive service, steps 5–7): a resend answered with one of them did
// not commit, so the form unlocks (FS12). A file or item check before the replay check is not listed.
export const RECEIVE_POST_REPLAY_CODES = [
  "QC_STATE_INVALID",
  "STALE_VERSION",
  "STOCK_DATE_INVALID",
  "QC_SJ_DOCUMENT_REQUIRED",
  "QC_QUANTITY_MISMATCH",
  "WAREHOUSE_STOCK_ROLE_INVALID",
  "QC_DESTINATION_NOT_ALLOWED",
] as const;

// The attempt lives in the slot of the incoming page (FS12-1): a dialog that hides keeps an uncertain receive. The key
// changes only with the payload (the files count by selection id) or after a confirmed success.
export function useIncomingReceive(slug: string, slot: IncomingReceiveSlot, onRefreshResult?: (fresh: boolean) => void) {
  const store = useStore();
  const session = useQCSession();
  const client = useQueryClient();
  const outcome = useCommandOutcome<ReceivePayload, ResponseQCIncomingDTO, QCSession, string>({
    slot,
    target: slug,
    readIdentity: () => store.get(qcSessionAtom),
    execute: (payload, key, isCurrent, target) => incomingService.receive(target, { ...payload, idempotency_key: key }, isCurrent),
    postReplayCodes: RECEIVE_POST_REPLAY_CODES,
    refreshQueryKeys: [qcIncomingKeys.scopedDetail(slug, session.scope)],
    onCommit: () => {
      if (store.get(qcSessionAtom) !== session) return;
      void client.invalidateQueries({ queryKey: qcIncomingKeys.lists() });
      void client.invalidateQueries({ queryKey: qcIncomingKeys.detail(slug), refetchType: "none" });
      for (const queryKey of PURCHASE_KEYS) void client.invalidateQueries({ queryKey });
      void invalidateItemStockCaches(client);
    },
    onRefreshResult: (fresh) => {
      if (store.get(qcSessionAtom) === session) onRefreshResult?.(fresh);
    },
  });
  // A retired page cannot leave a queued write in its slot.
  useEffect(() => () => {
    const attempt = slot.get();
    if (attempt) slot.release(attempt.key);
  }, [slot.get, slot.release]);
  return outcome;
}

export function useIncomingCount(slug: string, sessionId: string) {
  return useQCMutation<ResponseQCIncomingDTO, Vars<Parameters<typeof incomingService.count>[1]>>({
    mutationFn: (body, idempotency_key) => incomingService.count(slug, { ...body, idempotency_key }),
    fingerprint: (body) => ({ sessionId, body }),
    invalidates: () => [...own(slug), ...PURCHASE_KEYS],
    alsoInvalidate: invalidateItemStockCaches,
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
      void invalidateItemStockCaches(client);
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
    alsoInvalidate: invalidateItemStockCaches,
    reloads: () => own(slug),
  });
}

/**
 * QC cancels only an awaiting incoming that has no shipment (shipment-arrival BR10, AC14). A linked incoming, also one
 * created before the release, belongs to its shipment in PO Tracking.
 */
export const canCancelIncoming = (incoming: Pick<ResponseQCIncomingDTO, "status" | "shipment">): boolean =>
  incoming.status === "AWAITING_RECEIPT" && !incoming.shipment;

export function useIncomingCancel(slug: string) {
  return useQCMutation<ResponseQCIncomingDTO, Vars<Parameters<typeof incomingService.cancel>[1]>>({
    mutationFn: (body, idempotency_key) => incomingService.cancel(slug, { ...body, idempotency_key }),
    invalidates: () => [...own(slug), ...PURCHASE_KEYS],
    reloads: () => own(slug),
  });
}
