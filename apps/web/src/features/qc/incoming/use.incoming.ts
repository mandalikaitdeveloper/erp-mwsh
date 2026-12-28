import { useCallback, useEffect, useReducer, useRef } from "react";
import type { FieldValues, UseFormReturn } from "react-hook-form";
import { skipToken, useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import type { ResponsePurchaseTrackingDestinationWarehouseListDTO } from "@erp/shared/purchase/tracking/tracking.schema";
import { useCommandAttemptSlot, type CommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { useStore } from "jotai";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import { qcSessionAtom, useQCSession, type QCSession } from "../use.qc-session";
import { QCReceiveConfirmationDetailsSchema, type QCReceiveConfirmationDetailsDTO, type QueryQCIncomingDTO, type ResponseQCIncomingDTO } from "@erp/shared/qc/incoming/incoming.schema";
import { ApiClientError, apiErrorCode } from "@/lib/api";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { invalidateRecommendationReads } from "@/features/forecast/recommendation/recommendation.queries";
import { invalidateItemStockCaches } from "@/features/warehouse/stock/stock/stock.queries";
import { purchaseTrackingKeys, trackingQueries } from "@/features/purchase/tracking/tracking.queries";
import * as incomingService from "./incoming.service";
import type { ReceiveAttemptDisplay } from "./incoming-forms";
import { incomingQueries, qcIncomingKeys } from "./incoming.queries";
import { qcIssueKeys } from "../issue/issue.queries";
import { FULL_INSPECTION_NAME } from "@/features/qc/components/qc-labels";
import type { RequestQCIncomingFullInspectionDTO } from "@erp/shared/qc/incoming/incoming-decision.schema";
import { useLotCommandRecovery, type LotCommandRecovery } from "./use.lot-command-recovery";
import { useQCMutation } from "./qc-mutation";
import { fieldTarget, initialSuggestionState, suggestionTransition, type SuggestionEvent, type SuggestionState } from "./internal-batch-suggestion";

// The hook owns idempotency_key (see useQCMutation); callers send the rest of the body.
type Vars<T> = Omit<T, "idempotency_key">;

// The hooks of the count and of the decision: use.incoming-count.ts and use.incoming-decide.ts.

// Allocation, receipt, and count change the PO: detail, list, open lines, RM planning (contract §13), and the shipments of
// PO Tracking with their count result (lot-inspection BR32). A write that moves the open PO quantity (a receipt, a count, a
// decision, or their correction) also calls invalidateRecommendationReads (BR16, BR22).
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
  /** Tanggal terima of the form before the receipt (nothing shows while it is ""); undefined after the receipt, for the stored date. */
  receivedOn: string | undefined;
  /** False while the dialog is closed or no line has "Tidak ada batch": nothing shows. */
  enabled: boolean;
  /**
   * True while an attempt holds the number it sent, from its send until its release (FS12): no event reads, nothing fills, and
   * no answer shows. A read from before the send can still end (or retry) while held; its answer shows only after the release.
   */
  held: boolean;
  /** The value of the field "Nomor internal", and how a suggestion goes into it. */
  value: string;
  fill: (number: string) => void;
};

type SuggestionReadInFlight = { activationId: number; queryKey: readonly unknown[]; promise: Promise<void> };

/**
 * The suggestion of "Nomor internal" (final-decision BR57–BR59). The states and their transitions are in
 * internal-batch-suggestion.ts. Only an event starts a read (FT05), never a render or a change of the props: the query has
 * no observer, and each read is one `client.query` that an event function starts. `activate` (a mark, a new date, the open
 * after its reset) starts one read per activation; `retry` ("Coba Lagi") and `replace` (QC_INTERNAL_BATCH_TAKEN, a new
 * activation) start one more. Each read first marks its exact key stale, so a cached answer never stands for it (BR59).
 * The confirmed-refusal handler calls `replace` in the event that releases the attempt, so the release render reads nothing.
 * `deactivate`, a new activation, and an unmount cancel the read in flight. The props only gate what shows. The change
 * handler of the field calls `markEdited`; a reset of the form (a dialog open) calls `restart`.
 */
export function useInternalBatchSuggestion(slug: string, { receivedOn, enabled, held, value, fill }: InternalBatchSuggestionInput) {
  const store = useStore();
  const client = useQueryClient();
  const scope = useAuthScope();
  const optionsOf = (date: string | undefined) => incomingQueries.internalBatchSuggestion(slug, date, scope, () => authScopeFromStore(store));
  // The key while the field shows: a marked line in an open dialog, with a session and, before the receipt, a date.
  const liveKey = enabled && slug !== "" && scope !== "" && receivedOn !== "" ? JSON.stringify(optionsOf(receivedOn).queryKey) : null;
  const machine = useRef<SuggestionState>(initialSuggestionState(scope, value.trim() !== ""));
  const [, render] = useReducer((count: number) => count + 1, 0);
  const inflight = useRef<SuggestionReadInFlight | null>(null);
  // The options of the current activation: its reads use them, also when the event comes before the render of its date.
  const reading = useRef(optionsOf(receivedOn));
  // The latest render, so that an event reads the current props and field.
  const latest = useRef({ slug, scope, receivedOn, liveKey, held, value, fill, optionsOf });
  latest.current = { slug, scope, receivedOn, liveKey, held, value, fill, optionsOf };

  const retire = useCallback(() => {
    const read = inflight.current;
    inflight.current = null;
    if (read) void client.cancelQueries({ queryKey: read.queryKey, exact: true });
  }, [client]);

  // Applies one event. A read in flight that loses its activation is cancelled; a new loading state starts its one read.
  const apply = useCallback((event: SuggestionEvent) => {
    const before = machine.current;
    const after = suggestionTransition(before, event);
    if (after === before) return;
    machine.current = after;
    const sameRead = after.activationId === before.activationId;
    if (before.read.status === "loading" && !(sameRead && after.read.status === "loading")) retire();
    if (after.read.status === "loading" && !(sameRead && before.read.status === "loading")) {
      const { activationId } = after;
      const current = reading.current;
      const settle = (end: SuggestionEvent) => {
        if (inflight.current?.promise === promise) inflight.current = null;
        apply(end);
      };
      // A cached answer can look fresh (a device clock set back): the read never takes it (BR59, T15).
      void client.invalidateQueries({ queryKey: current.queryKey, exact: true, refetchType: "none" });
      const promise: Promise<void> = client.query({ ...current, staleTime: 0 }).then(
        (answer) => settle({ type: "answer", activationId, answer }),
        () => settle({ type: "fail", activationId }),
      );
      inflight.current = { activationId, queryKey: current.queryKey, promise };
    }
    render();
  }, [client, retire]);

  // Starts the activation of `date` (the hold is checked by the caller).
  const start = useCallback((date: string | undefined) => {
    const { slug: own, scope: session, optionsOf: options } = latest.current;
    if (own === "" || session === "" || date === "") return apply({ type: "deactivate" });
    reading.current = options(date);
    apply({ type: "show", key: JSON.stringify(reading.current.queryKey), scope: session });
  }, [apply]);
  /** The field becomes live. `date` is the Tanggal terima of the event; omitted, the one of the last render. No read while held. */
  const activate = useCallback((date: string | undefined = latest.current.receivedOn) => {
    if (!latest.current.held) start(date);
  }, [start]);
  const deactivate = useCallback(() => apply({ type: "deactivate" }), [apply]);

  // An unmount retires the read in flight.
  useEffect(() => deactivate, [deactivate]);

  // What shows: the activation of the live key. The field is a form value outside React state: it follows fieldTarget of what
  // shows, and a held attempt keeps what it sent (FS12).
  const state = machine.current;
  const shown = liveKey !== null && !held && state.phase === "active" && state.key === liveKey;
  const target = held ? null : fieldTarget(shown ? state : { ...state, phase: "inactive" });
  useEffect(() => {
    if (target !== null && latest.current.value !== target) latest.current.fill(target);
  }, [target, value]);

  const markEdited = useCallback(() => apply({ type: "edit" }), [apply]);
  // A reset of the form starts the field again. A number that the reset puts (the values of a kept attempt) stays.
  const restart = useCallback((reset = "") => apply({ type: "reset", edited: reset.trim() !== "" }), [apply]);
  const retry = useCallback(() => apply({ type: "read" }), [apply]);
  // QC_INTERNAL_BATCH_TAKEN: a new activation of the shown key, so a read sent before the refusal counts for nothing. Its
  // successful answer goes over the refused value, unless an edit comes first. Only the confirmed-refusal handler calls it,
  // after the refusal released the attempt: its render still shows the hold, so the read starts here, past the held prop (FT05).
  const replace = useCallback((): Promise<void> => {
    const { liveKey: shownKey, receivedOn: date, value: refused } = latest.current;
    if (shownKey === null) return Promise.resolve();
    deactivate();
    start(date);
    apply({ type: "refuse", number: refused.trim() });
    return inflight.current?.promise ?? Promise.resolve();
  }, [apply, start, deactivate]);

  const answer = shown && state.read.status === "answered" ? state.read.answer : undefined;
  return {
    number: answer?.number ?? null,
    stored: answer?.stored ?? false,
    isLoading: shown && state.read.status === "loading",
    isSuccess: answer !== undefined,
    isError: shown && state.read.status === "failed",
    activate,
    deactivate,
    markEdited,
    restart,
    retry,
    replace,
  };
}

/**
 * Sends the activation events of "Nomor internal" from the change events of the form (FT05): a change of a field that
 * `fields` matches, and a reset (the open). `live` reads the form after the event: the date of a live field, or null.
 */
export function useSuggestionActivation<T extends FieldValues>(
  form: UseFormReturn<T>,
  { activate, deactivate }: Pick<ReturnType<typeof useInternalBatchSuggestion>, "activate" | "deactivate">,
  fields: RegExp,
  live: () => { receivedOn: string | undefined } | null,
) {
  const read = useRef(live);
  read.current = live;
  useEffect(() => {
    const subscription = form.watch((_values, { name }) => {
      if (name !== undefined && !fields.test(name)) return;
      const field = read.current();
      if (field) activate(field.receivedOn);
      else deactivate();
    });
    return () => subscription.unsubscribe();
  }, [form, fields, activate, deactivate]);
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
  // receive-quantity-difference AC19: the 110% confirmation question. The dialog asks it, and "Simpan" sends a new body.
  "QC_RECEIVE_CONFIRMATION_REQUIRED",
  // Another Incoming stores the internal batch number (BR59). QC_INTERNAL_BATCH_FIXED belongs only to the batch change (api.md).
  "QC_INTERNAL_BATCH_TAKEN",
] as const;

/**
 * receive-quantity-difference AC4, AC19 (N6): the items of a 422 QC_RECEIVE_CONFIRMATION_REQUIRED, read with the shared
 * schema. Null for any other refusal, so the dialog shows it as an ordinary error.
 */
export const receiveConfirmationOf = (error: unknown): QCReceiveConfirmationDetailsDTO["items"] | null => {
  if (apiErrorCode(error) !== "QC_RECEIVE_CONFIRMATION_REQUIRED" || !(error instanceof ApiClientError)) return null;
  const { body } = error;
  const details = typeof body === "object" && body !== null && "details" in body ? body.details : undefined;
  return QCReceiveConfirmationDetailsSchema.safeParse(details).data?.items ?? null;
};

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
      void invalidateRecommendationReads(client);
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

/** Reverses a receive or a decision. The stock of an older lot can be FG at its destination (lot-release BR5). The count has its own correction (use.incoming-count.ts). */
export function useIncomingCorrect(slug: string) {
  return useQCMutation<ResponseQCIncomingDTO, Vars<Parameters<typeof incomingService.correct>[1]>>({
    mutationFn: (body, idempotency_key) => incomingService.correct(slug, { ...body, idempotency_key }),
    // Every Goods Issue detail too: a corrected sort result changes whether its lot blocks a reversal (full-inspection AC23, LOT_SORTED).
    invalidates: () => [...incomingOwnKeys(slug), ...INCOMING_PURCHASE_KEYS, qcIssueKeys.all],
    // A reversed receipt reopens the open PO quantity of a Recommendation unit (BR16, BR22). The save does not wait for
    // that refresh: the dialog closes when the correction is saved (S2-R1-F5).
    alsoInvalidate: (client) => {
      void invalidateRecommendationReads(client);
      return invalidateItemStockCaches(client);
    },
    reloads: () => incomingOwnKeys(slug),
  });
}

/** One move of a HOLD to "Sortir 100%" or "Hitung 100%" (full-inspection BR13). `lot_code` names the toast and stays out of the request. */
export type FullInspectionCommand = { lot_code: string; body: Omit<RequestQCIncomingFullInspectionDTO, "idempotency_key"> };

// Refusals that the server gives only after its replay check (FS12, L305; full-inspection api.md → Lost answers). A 422
// VALIDATION_ERROR can come before that check, so it is not listed.
export const FULL_INSPECTION_POST_REPLAY_CODES = ["STALE_VERSION", "QC_STATE_INVALID", "QC_FULL_INSPECTION_NOT_OFFERED"] as const;

/**
 * The move that the Incoming page owns, so its key and body outlive the dialog (FS10, FS12, L472). It changes no stock and no PO,
 * so only the Incoming and its lists refresh. It keeps no entries on the device.
 */
export function useIncomingFullInspection(slug: string): LotCommandRecovery<FullInspectionCommand> {
  return useLotCommandRecovery<FullInspectionCommand>({
    slug,
    send: (target, { body }, idempotencyKey, isCurrent) => incomingService.orderFullInspection(target, body, idempotencyKey, isCurrent),
    postReplayCodes: FULL_INSPECTION_POST_REPLAY_CODES,
    savedTitle: ({ lot_code, body }) => `${lot_code} dipindahkan ke ${FULL_INSPECTION_NAME[body.check]}`,
    draftOf: () => null,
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
