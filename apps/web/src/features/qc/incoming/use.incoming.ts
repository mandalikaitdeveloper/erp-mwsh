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
 * The suggestion of "Nomor tanpa batch" (final-decision BR57, BR58). An untouched field (empty, or the value that this hook put)
 * shows the answer of the current read: of the date, the session scope, and the dialog. While that read is pending or failed,
 * or answers null, the untouched field is empty, so the number of an old date never stays. A value that the warehouse typed stays.
 * `restart` starts the field again after a reset of the form (a dialog open). `retry` reads again after a failed read.
 * After QC_INTERNAL_BATCH_TAKEN, `replace` puts the next suggestion over the refused value, unless the field changed, the
 * dialog changed, or the read stopped counting while it ran (BR59).
 */
export function useInternalBatchSuggestion(slug: string, { receivedOn, enabled, held, value, fill }: InternalBatchSuggestionInput) {
  const store = useStore();
  const scope = useAuthScope();
  const options = incomingQueries.internalBatchSuggestion(slug, receivedOn, scope, () => authScopeFromStore(store));
  const active = enabled && !held && slug !== "" && scope !== "" && receivedOn !== "";
  const query = useQuery({ ...options, queryFn: active ? options.queryFn : skipToken });
  // A held attempt shows what it sent: an answer that arrives meanwhile counts for nothing (FS12).
  const answer = held ? undefined : query.data;
  const suggested = answer?.number ?? "";
  // Each reset of the form starts a new dialog session; `filled` is the value that this hook put last in that session.
  const [session, setSession] = useState(0);
  const filled = useRef<string | null>(null);
  // Changes of the field that this hook did not make: an edit of the warehouse or a reset.
  const edits = useRef(0);
  // The latest render, so that a late await reads the current state.
  const key = JSON.stringify(options.queryKey);
  const latest = useRef({ value, fill, key, active, session, refetch: query.refetch });
  latest.current = { value, fill, key, active, session, refetch: query.refetch };
  const put = useCallback((next: string) => {
    filled.current = next;
    if (latest.current.value !== next) latest.current.fill(next);
  }, []);

  useEffect(() => {
    if (value !== filled.current) edits.current += 1;
  }, [value]);

  // The field is a form value outside React state: an untouched field follows the current answer.
  useEffect(() => {
    if (!active) return;
    const current = latest.current.value;
    if (current.trim() !== "" && current !== filled.current) return;
    put(suggested);
  }, [active, suggested, session, put]);

  const restart = useCallback(() => {
    filled.current = null;
    setSession((count) => count + 1);
  }, []);

  // The answer fills the field through the rule above, so a value typed while the read runs stays.
  const retry = useCallback(() => {
    if (latest.current.active) void latest.current.refetch();
  }, []);

  const replace = useCallback(async (): Promise<void> => {
    const start = latest.current;
    if (!start.active) return;
    const edit = edits.current;
    // A release enables the read again, and its own fetch starts first: the replacement waits for it, with no second request.
    const result = await start.refetch({ cancelRefetch: false });
    const now = latest.current;
    if (!now.active || now.key !== start.key || now.session !== start.session || edits.current !== edit || !result.isSuccess) return;
    put(result.data.number ?? "");
  }, [put]);

  return {
    number: answer?.number ?? null,
    stored: answer?.stored ?? false,
    isLoading: active && query.isLoading,
    isSuccess: active && query.isSuccess,
    isError: active && query.isError,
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
