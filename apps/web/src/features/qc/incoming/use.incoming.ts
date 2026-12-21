import { useCallback, useEffect, useRef, useState } from "react";
import { skipToken, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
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
import { invalidateAllFGStockCaches } from "@/features/inventory/fg/stock/reject/use.reject";
import { invalidateAllRMStockCaches } from "@/features/inventory/rm/stock/use.stock";
import { purchaseTrackingKeys, trackingQueries } from "@/features/purchase/tracking/tracking.queries";
import * as incomingService from "./incoming.service";
import type { ReceiveAttemptDisplay } from "./incoming-forms";
import { incomingQueries, qcIncomingKeys } from "./incoming.queries";
import { useQCMutation } from "./qc-mutation";

// The hook owns idempotency_key (see useQCMutation); callers send the rest of the body.
type Vars<T> = Omit<T, "idempotency_key">;

// The hooks of the count and of the decision: use.incoming-count.ts and use.incoming-decide.ts.

// Allocation, receipt, and count change the PO: detail, list, open lines, RM planning (contract §13), and the shipments of
// PO Tracking with their count result (lot-inspection BR32).
export const INCOMING_PURCHASE_KEYS = [purchasePoKeys.all, candidatesKeys.all, forecastRmKeys.all, purchaseTrackingKeys.all];
export const incomingOwnKeys = (slug: string) => [qcIncomingKeys.lists(), qcIncomingKeys.detail(slug)];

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

// Destination choices of Terima Fisik (BR14) and Keputusan Akhir (final-decision BR26). The QC route needs
// qc:incoming:receive or qc:incoming:decide only (FS01-B1); both dialogs use this hook, never the Tandai Tiba lookup. No request while disabled.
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

type InternalBatchSuggestionInput = {
  /** Tanggal terima of the form before the receipt (no read while it is ""); undefined after the receipt, for the stored date. */
  receivedOn: string | undefined;
  /** False while the dialog is closed or no line has "Tidak ada batch": no read. */
  enabled: boolean;
  /** True while an attempt holds the number it sent, from its send until its release (FS12): no read, no fill, no answer. */
  held: boolean;
  /** The value of the field "Nomor tanpa batch", and how a suggestion goes into it. */
  value: string;
  fill: (number: string) => void;
};

/**
 * One activation of the field: the first marked line, a mark after an unmark, a reopen, a new key (date or session scope), the
 * release of an attempt whose read had not answered, and a refusal. `at` and `count` are the time and the data update count of
 * the key at the start: only a successful read written after them answers, never the cache. `replacing` is true from a
 * QC_INTERNAL_BATCH_TAKEN refusal until its replacement fills the field or the warehouse edits it.
 */
type ReadGeneration = { id: number; key: string; queryKey: readonly unknown[]; at: number; count: number; replacing: boolean };

let lastGenerationId = 0;
const startGeneration = (key: string, queryKey: readonly unknown[], count: number, replacing = false): ReadGeneration =>
  ({ id: ++lastGenerationId, key, queryKey, at: Date.now(), count, replacing });

/**
 * The suggestion of "Nomor tanpa batch" (final-decision BR57, BR58). Each activation reads again. An untouched field shows only
 * the answer of the current activation: while that read is pending or failed, or answers null, it is empty. A deactivation (no
 * marked line, a close) retires the read and empties an untouched field. The change handler of the field calls `markEdited`:
 * from then on no suggestion goes into the field until a refusal, a reopen, or a new session scope. `restart` starts the field again after a reset of
 * the form (a dialog open). `retry` reads again after a failed read. A send retires the read that runs before it. After
 * QC_INTERNAL_BATCH_TAKEN, `replace` reads again: its successful answer goes over the refused value, also after a failed read and
 * "Coba Lagi". An edit or a new key ends it (BR59).
 */
export function useInternalBatchSuggestion(slug: string, { receivedOn, enabled, held, value, fill }: InternalBatchSuggestionInput) {
  const store = useStore();
  const client = useQueryClient();
  const scope = useAuthScope();
  const options = incomingQueries.internalBatchSuggestion(slug, receivedOn, scope, () => authScopeFromStore(store));
  const live = enabled && slug !== "" && scope !== "" && receivedOn !== "";
  const active = live && !held;
  // Only an activation, `retry`, and `replace` read: no read starts on its own when the field shows again (staleTime Infinity).
  const query = useQuery({ ...options, staleTime: Infinity, queryFn: active ? options.queryFn : skipToken });
  const key = JSON.stringify(options.queryKey);
  const state = client.getQueryState(options.queryKey);
  const updates = state?.dataUpdateCount ?? 0;
  const [kept, setGeneration] = useState<ReadGeneration | null>(() => (active ? startGeneration(key, options.queryKey, updates) : null));
  // Date.now() counts whole milliseconds, so a read that ends in the millisecond of its activation counts by the update count.
  const answersIn = (current: ReadGeneration | null): current is ReadGeneration =>
    current !== null && query.isSuccess && updates > current.count && (state?.dataUpdatedAt ?? 0) >= current.at;
  // The generation follows the field in this render: the cached answer of a new activation counts for nothing.
  let generation = kept;
  if (active) {
    if (generation === null || generation.key !== key) generation = startGeneration(key, options.queryKey, updates);
  } else if (generation !== null && !(held && live && generation.key === key && answersIn(generation))) {
    // A held attempt keeps the answer it showed (FS12); one that had no answer reads again at its release.
    generation = null;
  }
  if (generation !== kept) setGeneration(generation);
  const answered = active && answersIn(generation);
  const answer = answered ? query.data : undefined;
  const suggested = answer?.number ?? "";
  // Set only by the change handler of the field (the warehouse types or pastes), never from a comparison of values. A new
  // session scope ends it; a new date keeps it (AC79).
  const userEdited = useRef(value.trim() !== "");
  const editedIn = useRef(scope);
  // The activation whose read this hook started.
  const reading = useRef<number | null>(null);
  const previous = useRef<ReadGeneration | null>(null);
  // The latest render, so that a callback reads the current state.
  const latest = useRef({ value, fill, key, queryKey: options.queryKey, active, refetch: query.refetch });
  latest.current = { value, fill, key, queryKey: options.queryKey, active, refetch: query.refetch };
  const put = useCallback((next: string) => {
    if (latest.current.value !== next) latest.current.fill(next);
  }, []);

  useEffect(() => {
    if (editedIn.current === scope) return;
    editedIn.current = scope;
    userEdited.current = false;
  }, [scope]);

  // Each activation retires the read of the activation before it when the key changed or the field went, and reads again.
  useEffect(() => {
    const before = previous.current;
    previous.current = generation;
    if (before && (generation === null || before.key !== generation.key)) void client.cancelQueries({ queryKey: before.queryKey, exact: true });
    if (generation === null || reading.current === generation.id || !latest.current.active) return;
    reading.current = generation.id;
    void latest.current.refetch({ cancelRefetch: true });
  }, [generation?.id, client]);

  // A deactivation (no marked line, a close) empties an untouched field. A held attempt keeps what it sent (FS12).
  useEffect(() => {
    if (generation === null && !held && !userEdited.current) put("");
  }, [generation, held, put]);

  // The field is a form value outside React state. A pending replacement puts its answer over the refused value; until then a
  // refused number that the warehouse typed stays, and one that this hook put empties. An untouched field follows the answer.
  useEffect(() => {
    if (!active || generation === null) return;
    if (generation.replacing) {
      if (!answered) {
        if (!userEdited.current) put("");
        return;
      }
      userEdited.current = false;
      put(suggested);
      setGeneration((current) => (current?.id === generation.id ? { ...current, replacing: false } : current));
      return;
    }
    if (!userEdited.current) put(suggested);
  }, [active, answered, suggested, generation, value, put]);

  // A send retires the read that runs before it (FS12): after a refusal, only a read sent after the release can answer.
  useEffect(() => {
    if (held) void client.cancelQueries({ queryKey: latest.current.queryKey, exact: true });
  }, [held, client]);

  // The change handler of the field: an edit of the warehouse ends a pending replacement and keeps the typed value.
  const markEdited = useCallback(() => {
    userEdited.current = true;
    setGeneration((current) => (current?.replacing ? { ...current, replacing: false } : current));
  }, []);

  // A reset of the form starts the field again. A number that the reset puts (the values of a kept attempt) stays.
  const restart = useCallback((reset = "") => {
    userEdited.current = reset.trim() !== "";
    setGeneration((current) => (current?.replacing ? { ...current, replacing: false } : current));
  }, []);

  // The answer fills the field through the rules above, so a value typed while the read runs stays.
  const retry = useCallback(() => {
    if (latest.current.active) void latest.current.refetch();
  }, []);

  // QC_INTERNAL_BATCH_TAKEN: a new activation whose read goes over the refused value.
  const replace = useCallback((): Promise<void> => {
    const { key: current, queryKey, active: open, refetch } = latest.current;
    if (!open) return Promise.resolve();
    const next = startGeneration(current, queryKey, client.getQueryState(queryKey)?.dataUpdateCount ?? 0, true);
    reading.current = next.id;
    setGeneration(next);
    return refetch({ cancelRefetch: true }).then(() => undefined);
  }, [client]);

  return {
    number: answer?.number ?? null,
    stored: answer?.stored ?? false,
    isLoading: active && !answered && query.isFetching,
    isSuccess: answered,
    isError: active && query.isError,
    markEdited,
    restart,
    retry,
    replace,
  };
}

export function useIncomingEdit(slug: string) {
  return useQCMutation<ResponseQCIncomingDTO, Vars<Parameters<typeof incomingService.edit>[1]>>({
    mutationFn: (body, idempotency_key) => incomingService.edit(slug, { ...body, idempotency_key }),
    invalidates: () => [...incomingOwnKeys(slug), ...INCOMING_PURCHASE_KEYS],
    reloads: () => incomingOwnKeys(slug),
  });
}

// An uncertain receive keeps its display state beside the request in the slot; the request never sends it (ui.md → Terima ke Gudang QC).
type ReceivePayload = Vars<Parameters<typeof incomingService.receive>[1]> & { display?: ReceiveAttemptDisplay };
export type IncomingReceiveSlot = CommandAttemptSlot<ReceivePayload, QCSession, string>;

// The page owns the receive slot: its attempt outlives the dialog that started it (FS12-1).
export const useIncomingReceiveSlot = (): IncomingReceiveSlot => useCommandAttemptSlot<ReceivePayload, QCSession, string>();

// Codes the receive raises after its replay check (receive service, steps 5–7): a resend answered with one of them did
// not commit, so the form unlocks (FS12). A file or item check before the replay check is not listed.
export const RECEIVE_POST_REPLAY_CODES = [
  "QC_STATE_INVALID",
  "STALE_VERSION",
  "STOCK_DATE_INVALID",
  "QC_SJ_REQUIRED",
  "QC_PACKING_LIST_REQUIRED",
  "QC_QUANTITY_MISMATCH",
  "WAREHOUSE_STOCK_ROLE_INVALID",
  "QC_DESTINATION_NOT_ALLOWED",
  // Another Incoming stores the internal batch number (BR59). QC_INTERNAL_BATCH_FIXED belongs only to the batch change (api.md).
  "QC_INTERNAL_BATCH_TAKEN",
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
    execute: ({ display: _display, ...payload }, key, isCurrent, target) => incomingService.receive(target, { ...payload, idempotency_key: key }, isCurrent),
    postReplayCodes: RECEIVE_POST_REPLAY_CODES,
    refreshQueryKeys: [qcIncomingKeys.scopedDetail(slug, session.scope)],
    onCommit: () => {
      if (store.get(qcSessionAtom) !== session) return;
      void client.invalidateQueries({ queryKey: qcIncomingKeys.lists() });
      void client.invalidateQueries({ queryKey: qcIncomingKeys.detail(slug), refetchType: "none" });
      for (const queryKey of INCOMING_PURCHASE_KEYS) void client.invalidateQueries({ queryKey });
      void invalidateAllRMStockCaches(client);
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

/** Reverses a receive or a decision. The stock of an older lot can be FG at its destination (lot-release BR5). The count has its own correction (use.incoming-count.ts). */
export function useIncomingCorrect(slug: string) {
  return useQCMutation<ResponseQCIncomingDTO, Vars<Parameters<typeof incomingService.correct>[1]>>({
    mutationFn: (body, idempotency_key) => incomingService.correct(slug, { ...body, idempotency_key }),
    invalidates: () => [...incomingOwnKeys(slug), ...INCOMING_PURCHASE_KEYS],
    alsoInvalidate: (client) => Promise.all([invalidateAllRMStockCaches(client), invalidateAllFGStockCaches(client)]),
    reloads: () => incomingOwnKeys(slug),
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
    invalidates: () => [...incomingOwnKeys(slug), ...INCOMING_PURCHASE_KEYS],
    reloads: () => incomingOwnKeys(slug),
  });
}
