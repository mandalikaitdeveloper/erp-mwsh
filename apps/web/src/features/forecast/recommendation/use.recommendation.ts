import { useCallback, useRef, useState } from "react";
import { skipToken, useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { useStore } from "jotai";
import {
    recommendationUnitKey,
    type QueryRecommendationDraftPosDTO,
    type QueryRecommendationHistoryDTO,
    type QueryRecommendationUnitDTO,
    type RecommendationUnitRefDTO,
    type RequestRecommendationConfirmEmptyDTO,
    type RequestRecommendationRejectDTO,
    type RequestRecommendationReviseDTO,
    type RequestRecommendationSubmitDTO,
    type RequestRecommendationWorkOrderPriorityDTO,
    type ResponseRecommendationWorkOrderPriorityDTO,
} from "@erp/shared/forecast/recommendation/recommendation.schema";
import type { RequestRecommendationApproveDTO } from "@erp/shared/forecast/recommendation/recommendation-approval.schema";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { useCommandAttemptSlot, type CommandAttemptSlot, type CommandSlotAttempt } from "@/hooks/use-command-attempt-slot";
import type { ApiClientError } from "@/lib/api";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { DISCONTINUE_KEY } from "@/features/forecast/discontinue/discontinue.queries";
import { PRODEV_KEY } from "@/features/prodev/projection.queries";
import { purchasePoKeys } from "@/features/purchase/po/po.queries";
import { candidatesKeys } from "@/features/purchase/po/candidates/candidates.queries";
import { invalidateRecommendationReads, recommendationQueries, type RecommendationPurchaseTotalsUnitQuery, type RecommendationUnitsSheetQuery } from "./recommendation.queries";
import * as recommendationService from "./recommendation.service";

/* ─── READ ──────────────────────────────────────────────────────────────── */

/** The unit panel read; waits for a unit (skipToken). */
export function useRecommendationUnit(query: QueryRecommendationUnitDTO | null) {
    const options = recommendationQueries.unit(query ?? { kind: "RM_GROUP", key: "", month: 1, year: 2000 });
    return useQuery({ ...options, queryFn: query === null ? skipToken : options.queryFn });
}

/** The tab "Draft PO per WO" of the unit panel; the page lives in component state (ui.md → Panel sub-tables). */
export function useRecommendationDraftPos(query: QueryRecommendationDraftPosDTO | null) {
    const options = recommendationQueries.draftPos(query ?? { kind: "RM_GROUP", key: "", month: 1, year: 2000, page: 1, take: 20 });
    return useQuery({ ...options, queryFn: query === null ? skipToken : options.queryFn });
}

/** The tab "Riwayat" of the unit panel, newest first. */
export function useRecommendationHistory(query: QueryRecommendationHistoryDTO | null) {
    const options = recommendationQueries.history(query ?? { kind: "RM_GROUP", key: "", month: 1, year: 2000, page: 1, take: 20 });
    return useQuery({ ...options, queryFn: query === null ? skipToken : options.queryFn });
}

/** The tab "Total Pembelian" of the unit panel: append mode, 20 WO rows a page; waits for a unit (BR18). */
export function useRecommendationPurchaseTotals(query: RecommendationPurchaseTotalsUnitQuery | null) {
    const options = recommendationQueries.purchaseTotals(query ?? { kind: "RM_GROUP", key: "", month: 1, year: 2000 });
    return useInfiniteQuery({ ...options, queryFn: query === null ? skipToken : options.queryFn });
}

/** The Sheet "Persetujuan Bulan": append mode, 50 units a page; waits for its months. */
export function useRecommendationUnits(query: RecommendationUnitsSheetQuery | null) {
    const options = recommendationQueries.units(query ?? { months: [], filter: "ALL" });
    return useInfiniteQuery({ ...options, queryFn: query === null ? skipToken : options.queryFn });
}

/* ─── Refresh after a write ─────────────────────────────────────────────── */

/**
 * The factory prefixes of the three Recommendation lists that show a WO, its Priority, or its unit stage: the Forecast RM
 * list, its Work Order panel, and its WO history, the Prodev Recommendation table, and the Discontinue material table (ui.md:35). Other
 * reads of those modules (settings, model history, BOM, loss) stay valid.
 */
export const RECOMMENDATION_LIST_PREFIXES: readonly QueryKey[] = [
    [...forecastRmKeys.all, "list"],
    [...forecastRmKeys.all, "workorders"],
    // The WO history of Forecast RM reads the PRIORITY_UPDATED event (api.md:219, ui.md:143).
    [...forecastRmKeys.all, "history"],
    [PRODEV_KEY, "recommendation"],
    [DISCONTINUE_KEY, "materials"],
];

/** The PO list and detail prefixes (ui.md:35): an approve creates Draft POs, and a revise ends their links. */
export const RECOMMENDATION_PO_PREFIXES: readonly QueryKey[] = [
    [...purchasePoKeys.all, "list"],
    [...purchasePoKeys.all, "feed"],
    [...purchasePoKeys.all, "lines"],
    [...purchasePoKeys.all, "lines-feed"],
    [...purchasePoKeys.all, "detail"],
];

function invalidatePrefixes(queryClient: QueryClient, prefixes: readonly QueryKey[]): void {
    void invalidateRecommendationReads(queryClient);
    for (const queryKey of prefixes) void queryClient.invalidateQueries({ queryKey, type: "all" });
}

/* ─── ACTION: Priority (no idempotency key, api.md:77) ──────────────────── */

export function useActionRecommendationPriority() {
    const queryClient = useQueryClient();
    return useMutation<ResponseRecommendationWorkOrderPriorityDTO, ApiClientError, RequestRecommendationWorkOrderPriorityDTO>({
        mutationFn: (body) => recommendationService.setWorkOrderPriority(body),
        onSuccess: () => invalidatePrefixes(queryClient, RECOMMENDATION_LIST_PREFIXES),
    });
}

/* ─── ACTION: the five signed actions (FS12, ADR 0015) ──────────────────── */

export type RecommendationCommandKind = "submit" | "revise" | "reject" | "confirm-empty" | "approve";
export type RecommendationCommand =
    | { kind: "submit"; body: Omit<RequestRecommendationSubmitDTO, "idempotency_key"> }
    | { kind: "revise"; body: Omit<RequestRecommendationReviseDTO, "idempotency_key"> }
    | { kind: "reject"; body: Omit<RequestRecommendationRejectDTO, "idempotency_key"> }
    | { kind: "confirm-empty"; body: Omit<RequestRecommendationConfirmEmptyDTO, "idempotency_key"> }
    | { kind: "approve"; body: Omit<RequestRecommendationApproveDTO, "idempotency_key"> };
export type RecommendationCommandTarget = { kind: RecommendationCommandKind };
export type RecommendationCommandAttempt = CommandSlotAttempt<RecommendationCommand, string, RecommendationCommandTarget>;
export type RecommendationCommandSlot = CommandAttemptSlot<RecommendationCommand, string, RecommendationCommandTarget>;
/** A unit of the action with the lifecycle id that the screen read: both are part of the send check. */
export type RecommendationCommandUnit = { unit: RecommendationUnitRefDTO; lifecycle_id: string | null };

/**
 * The reads that a save refreshes. A function gets the units of the request itself (the units of the stored payload for a
 * resend), never the units that a dialog showed before the user left some out (R3-F2).
 */
export type RecommendationRefreshKeys = readonly QueryKey[] | ((units: readonly RecommendationUnitRefDTO[]) => readonly QueryKey[]);

export interface RecommendationCommandOptions {
    /** The attempt slot of the component that stays mounted (the unit panel or the Sheet), never of the dialog. */
    slot: RecommendationCommandSlot;
    units: readonly RecommendationCommandUnit[];
    /** The reads that stay mounted after the dialog closes (L547). Their failed refresh shows the saved-but-stale notice. */
    refreshQueryKeys?: RecommendationRefreshKeys;
    /** The result of the refresh of one save, with the units of that save: a later save never changes which units it judges (R3-F3). */
    onRefreshResult?: (fresh: boolean, committed: readonly RecommendationUnitRefDTO[]) => void;
    /** Runs once when the server confirmed the save, before the reads refresh. It gets the units of that save. */
    onCommitted?: (committed: readonly RecommendationUnitRefDTO[]) => void;
}

/**
 * The codes each action raises only after the server's replay check (flow.md → Order of checks, steps 4 to 7). Only
 * these unlock the dialog after a resend (L305); every other rejection keeps the outcome uncertain.
 */
export const RECOMMENDATION_POST_REPLAY_CODES: Record<RecommendationCommandKind, readonly string[]> = {
    submit: ["RECOMMENDATION_WRONG_STAGE", "SIGN_OFF_STALE", "RECOMMENDATION_EMPTY", "RECOMMENDATION_SUPPLIER_MISSING", "RECOMMENDATION_SUPPLIER_CHANGED"],
    // transaction-control BR12: the revise no longer refuses for an open PO.
    revise: ["RECOMMENDATION_WRONG_STAGE", "SIGN_OFF_STALE"],
    // T31: the batch bound is checked under the unit locks, after the replay check, so a resend can still answer it (R2-R1-F3).
    reject: ["RECOMMENDATION_WRONG_STAGE", "SIGN_OFF_STALE", "RECOMMENDATION_BATCH_TOO_LARGE"],
    "confirm-empty": ["RECOMMENDATION_WRONG_STAGE", "SIGN_OFF_STALE", "RECOMMENDATION_NOT_EMPTY", "RECOMMENDATION_BATCH_TOO_LARGE"],
    approve: [
        "RECOMMENDATION_BATCH_TOO_LARGE", "RECOMMENDATION_GROUPING_REQUIRED", "RECOMMENDATION_WRONG_STAGE", "SIGN_OFF_STALE",
        "RM_PERIOD_FINALIZED", "RECOMMENDATION_SUPPLIER_MISSING", "RECOMMENDATION_SUPPLIER_CHANGED", "RECOMMENDATION_RATE_MISSING",
        // A one-unit approve of an EMPTY entry whose WO got a quantity above 0 (flow.md:295-303, 375-379).
        "RECOMMENDATION_NOT_EMPTY",
    ],
};

export const useRecommendationCommandSlot = (): RecommendationCommandSlot =>
    useCommandAttemptSlot<RecommendationCommand, string, RecommendationCommandTarget>();

/**
 * One `idempotency_key` per dialog open (ui.md:35, PI3, FS10): the open makes it in the same render, and it stays for
 * every send of the open, also after the user picks the grouping. A closed dialog has no key (null), so no send can use
 * the key of an earlier open. A new open makes a new key.
 */
export function useRecommendationDialogKey(open: boolean): string | null {
    const [state, setState] = useState(() => ({ open, key: open ? crypto.randomUUID() : null }));
    if (state.open === open) return state.key;
    // React's "adjust state while rendering": the open and its key change together, before the render is committed.
    const next = { open, key: open ? crypto.randomUUID() : null };
    setState(next);
    return next.key;
}

/** The send check: the actor and the act-as identity (the key scope is per actor), the units, and their lifecycle ids. */
const commandIdentity = (scope: string, units: readonly RecommendationCommandUnit[]): string =>
    JSON.stringify([scope, units.map(({ unit, lifecycle_id }) => [recommendationUnitKey(unit), lifecycle_id])]);

/**
 * Once a request has left, a read of the same units can show a new `lifecycle_id` (the save may have made it), and the
 * resend must still carry the first body and key (FS12, R1-R1-F1, R2-R1-F1). So the lifecycle ids of the units that the
 * attempt holds stay those of the attempt. Another unit, a request that waits offline and has not left, and any change of
 * the session part (the actor or the act-as session, read live) still change the identity and stop the send.
 */
const heldCommandIdentity = (
    scope: string,
    held: { identity: string; left?: boolean; phase: string; replay: boolean } | undefined,
    units: readonly RecommendationCommandUnit[],
): string => {
    const current = commandIdentity(scope, units);
    // A first send that waits offline has not left: it keeps the strict identity. A resend (`replay`) already left once.
    if (held === undefined || (held.phase === "sending" && held.left !== true && !held.replay)) return current;
    const heldParts: unknown = JSON.parse(held.identity);
    const currentParts: unknown = JSON.parse(current);
    if (!Array.isArray(heldParts) || !Array.isArray(currentParts)) return current;
    const heldUnits: unknown = heldParts[1];
    const currentUnits: unknown = currentParts[1];
    if (!Array.isArray(heldUnits) || !Array.isArray(currentUnits) || heldUnits.length !== currentUnits.length) return current;
    const sameUnits = heldUnits.every((entry, index) => Array.isArray(entry) && Array.isArray(currentUnits[index]) && entry[0] === currentUnits[index][0]);
    return sameUnits ? JSON.stringify([scope, heldUnits]) : current;
};

/** The unit refs that a command names: a held attempt of another unit is told apart from the unit on screen (R1-R1-F3). */
export function recommendationCommandUnits(command: RecommendationCommand): RecommendationUnitRefDTO[] {
    switch (command.kind) {
        case "submit":
        case "revise":
            return [command.body.unit];
        case "reject":
        case "confirm-empty":
        case "approve":
            return command.body.units.map((entry) => entry.unit);
    }
}

/**
 * The answer check reads only the session part (S1-R1-F4): after the send, a parallel read can show the new lifecycle id
 * that the committed action made. The units and lifecycle ids are checked before the send.
 */
const commandSession = (identity: string): unknown => {
    const parsed: unknown = JSON.parse(identity);
    return Array.isArray(parsed) ? parsed[0] : identity;
};

type Execute<TResponse> = (command: RecommendationCommand, key: string, isCurrent: () => boolean) => Promise<TResponse>;

/** A command of another kind never reaches `execute`: `ownsAttempt` and the typed `submit` keep each hook to its kind. */
export const rejectOtherCommand = (): Promise<never> => Promise.reject(new Error("Recommendation command of another kind"));

/** The shared outcome layer of one signed action. The approve hook of purchase/po/recommendation-approval uses it too. */
export function useActionRecommendationCommand<TResponse>(kind: RecommendationCommandKind, options: RecommendationCommandOptions, execute: Execute<TResponse>) {
    const store = useStore();
    useAuthScope();
    const queryClient = useQueryClient();
    const ownsAttempt = useCallback((attempt: RecommendationCommandAttempt) => attempt.target.kind === kind, [kind]);
    // The units of the save that the server confirmed last. The slot allows one request at a time, so the commit that follows reads them.
    const committedUnits = useRef<readonly RecommendationUnitRefDTO[] | null>(null);
    const onCommit = useCallback(() => {
        // An approve and a revise change the Kandidat WO totals (ui.md:35, AC53).
        const candidates = kind === "approve" || kind === "revise" ? [candidatesKeys.all] : [];
        invalidatePrefixes(queryClient, [...RECOMMENDATION_LIST_PREFIXES, ...RECOMMENDATION_PO_PREFIXES, ...candidates]);
    }, [kind, queryClient]);
    const onCommitRefresh = () => {
        const committed = committedUnits.current ?? [];
        options.onCommitted?.(committed);
        return options.onRefreshResult ? (fresh: boolean) => options.onRefreshResult?.(fresh, committed) : undefined;
    };
    // A check ("Periksa Data") before any commit reads the units of the stored request; a refresh after the commit reads those of the save.
    const refreshKeys = options.refreshQueryKeys;
    const refreshQueryKeys = typeof refreshKeys === "function"
        ? () => {
            const held = options.slot.get();
            const heldUnits = held && ownsAttempt(held) ? recommendationCommandUnits(held.payload) : null;
            return refreshKeys(committedUnits.current ?? heldUnits ?? options.units.map(({ unit }) => unit));
        }
        : refreshKeys ?? [];
    const run: Execute<TResponse> = async (command, key, isCurrent) => {
        committedUnits.current = null;
        const response = await execute(command, key, isCurrent);
        committedUnits.current = recommendationCommandUnits(command);
        return response;
    };
    return useCommandOutcome<RecommendationCommand, TResponse, string, RecommendationCommandTarget>({
        execute: run,
        readIdentity: () => {
            const held = options.slot.get();
            return heldCommandIdentity(authScopeFromStore(store), held && ownsAttempt(held) ? held : undefined, options.units);
        },
        sessionOf: commandSession,
        ownerGuard: true,
        slot: options.slot,
        target: { kind },
        ownsAttempt,
        postReplayCodes: RECOMMENDATION_POST_REPLAY_CODES[kind],
        refreshQueryKeys,
        onCommit,
        onCommitRefresh,
    });
}

type SubmitBody = Extract<RecommendationCommand, { kind: "submit" }>["body"];
type ReviseBody = Extract<RecommendationCommand, { kind: "revise" }>["body"];
type RejectBody = Extract<RecommendationCommand, { kind: "reject" }>["body"];
type ConfirmEmptyBody = Extract<RecommendationCommand, { kind: "confirm-empty" }>["body"];

/** PPIC submit, level 1 (BR5, BR6). `key` is the key of the dialog open. */
export function useActionRecommendationSubmit(options: RecommendationCommandOptions) {
    const outcome = useActionRecommendationCommand("submit", options, (command, key, isCurrent) =>
        command.kind === "submit" ? recommendationService.submit({ ...command.body, idempotency_key: key }, isCurrent) : rejectOtherCommand());
    return { ...outcome, submit: (body: SubmitBody, key: string) => outcome.submit({ kind: "submit", body }, key) };
}

/** PPIC starts a revision of an APPROVED unit (BR15, BR16). */
export function useActionRecommendationRevise(options: RecommendationCommandOptions) {
    const outcome = useActionRecommendationCommand("revise", options, (command, key, isCurrent) =>
        command.kind === "revise" ? recommendationService.revise({ ...command.body, idempotency_key: key }, isCurrent) : rejectOtherCommand());
    return { ...outcome, submit: (body: ReviseBody, key: string) => outcome.submit({ kind: "revise", body }, key) };
}

/** Manager SC rejects units (BR13). */
export function useActionRecommendationReject(options: RecommendationCommandOptions) {
    const outcome = useActionRecommendationCommand("reject", options, (command, key, isCurrent) =>
        command.kind === "reject" ? recommendationService.reject({ ...command.body, idempotency_key: key }, isCurrent) : rejectOtherCommand());
    return { ...outcome, submit: (body: RejectBody, key: string) => outcome.submit({ kind: "reject", body }, key) };
}

/** Manager SC confirms empty units of one month (BR14). */
export function useActionRecommendationConfirmEmpty(options: RecommendationCommandOptions) {
    const outcome = useActionRecommendationCommand("confirm-empty", options, (command, key, isCurrent) =>
        command.kind === "confirm-empty" ? recommendationService.confirmEmpty({ ...command.body, idempotency_key: key }, isCurrent) : rejectOtherCommand());
    return { ...outcome, submit: (body: ConfirmEmptyBody, key: string) => outcome.submit({ kind: "confirm-empty", body }, key) };
}
