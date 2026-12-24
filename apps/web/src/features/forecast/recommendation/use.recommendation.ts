import { useCallback, useEffect, useState } from "react";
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
import { recommendationKeys, recommendationQueries, type RecommendationUnitsSheetQuery } from "./recommendation.queries";
import * as recommendationService from "./recommendation.service";

/* ─── READ ──────────────────────────────────────────────────────────────── */

/** The unit panel read; waits for a unit (skipToken). */
export function useRecommendationUnit(query: QueryRecommendationUnitDTO | null) {
    const options = recommendationQueries.unit(query ?? { kind: "RM_GROUP", key: "", month: 1, year: 2000 });
    return useQuery({ queryKey: options.queryKey, queryFn: query === null ? skipToken : options.queryFn });
}

/** The tab "Draft PO per WO" of the unit panel; the page lives in component state (ui.md → Panel sub-tables). */
export function useRecommendationDraftPos(query: QueryRecommendationDraftPosDTO | null) {
    const options = recommendationQueries.draftPos(query ?? { kind: "RM_GROUP", key: "", month: 1, year: 2000, page: 1, take: 20 });
    return useQuery({ queryKey: options.queryKey, queryFn: query === null ? skipToken : options.queryFn });
}

/** The tab "Riwayat" of the unit panel, newest first. */
export function useRecommendationHistory(query: QueryRecommendationHistoryDTO | null) {
    const options = recommendationQueries.history(query ?? { kind: "RM_GROUP", key: "", month: 1, year: 2000, page: 1, take: 20 });
    return useQuery({ queryKey: options.queryKey, queryFn: query === null ? skipToken : options.queryFn });
}

/** The Sheet "Persetujuan Bulan": append mode, 50 units a page; waits for its months. */
export function useRecommendationUnits(query: RecommendationUnitsSheetQuery | null) {
    const options = recommendationQueries.units(query ?? { months: [], filter: "ALL" });
    return useInfiniteQuery({ ...options, queryFn: query === null ? skipToken : options.queryFn });
}

/* ─── Refresh after a write ─────────────────────────────────────────────── */

/** The roots that show a unit, its WOs, or its Priority: the Recommendation reads and the three Recommendation lists. */
const RECOMMENDATION_LIST_ROOTS: readonly QueryKey[] = [recommendationKeys.all, forecastRmKeys.all, [PRODEV_KEY], [DISCONTINUE_KEY]];

function invalidateRoots(queryClient: QueryClient, roots: readonly QueryKey[]): void {
    for (const queryKey of roots) void queryClient.invalidateQueries({ queryKey, type: "all" });
}

/* ─── ACTION: Priority (no idempotency key, api.md:77) ──────────────────── */

export function useActionRecommendationPriority() {
    const queryClient = useQueryClient();
    return useMutation<ResponseRecommendationWorkOrderPriorityDTO, ApiClientError, RequestRecommendationWorkOrderPriorityDTO>({
        mutationFn: (body) => recommendationService.setWorkOrderPriority(body),
        onSuccess: () => invalidateRoots(queryClient, RECOMMENDATION_LIST_ROOTS),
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

export interface RecommendationCommandOptions {
    /** The attempt slot of the component that stays mounted (the unit panel or the Sheet), never of the dialog. */
    slot: RecommendationCommandSlot;
    units: readonly RecommendationCommandUnit[];
    /** The reads that stay mounted after the dialog closes (L547). Their failed refresh shows the saved-but-stale notice. */
    refreshQueryKeys?: readonly QueryKey[];
    onRefreshResult?: (fresh: boolean) => void;
}

/**
 * The codes each action raises only after the server's replay check (flow.md → Order of checks, steps 4 to 7). Only
 * these unlock the dialog after a resend (L305); every other rejection keeps the outcome uncertain.
 */
export const RECOMMENDATION_POST_REPLAY_CODES: Record<RecommendationCommandKind, readonly string[]> = {
    submit: ["RECOMMENDATION_WRONG_STAGE", "SIGN_OFF_STALE", "RECOMMENDATION_EMPTY", "RECOMMENDATION_SUPPLIER_MISSING", "RECOMMENDATION_SUPPLIER_CHANGED"],
    revise: ["RECOMMENDATION_WRONG_STAGE", "SIGN_OFF_STALE", "RECOMMENDATION_HAS_OPEN_PO"],
    reject: ["RECOMMENDATION_WRONG_STAGE", "SIGN_OFF_STALE"],
    "confirm-empty": ["RECOMMENDATION_WRONG_STAGE", "SIGN_OFF_STALE", "RECOMMENDATION_NOT_EMPTY"],
    approve: [
        "RECOMMENDATION_BATCH_TOO_LARGE", "RECOMMENDATION_GROUPING_REQUIRED", "RECOMMENDATION_WRONG_STAGE", "SIGN_OFF_STALE",
        "RM_PERIOD_FINALIZED", "RECOMMENDATION_SUPPLIER_MISSING", "RECOMMENDATION_SUPPLIER_CHANGED", "RECOMMENDATION_RATE_MISSING",
    ],
};

export const useRecommendationCommandSlot = (): RecommendationCommandSlot =>
    useCommandAttemptSlot<RecommendationCommand, string, RecommendationCommandTarget>();

/**
 * One `idempotency_key` per dialog open (ui.md:35, PI3): it stays for every send of the open, also after the user picks
 * the grouping. A new open makes a new key.
 */
export function useRecommendationDialogKey(open: boolean): string {
    const [key, setKey] = useState(() => crypto.randomUUID());
    useEffect(() => {
        if (open) setKey(crypto.randomUUID());
    }, [open]);
    return key;
}

/** The send check: the actor and the act-as identity (the key scope is per actor), the units, and their lifecycle ids. */
const commandIdentity = (scope: string, units: readonly RecommendationCommandUnit[]): string =>
    JSON.stringify([scope, units.map(({ unit, lifecycle_id }) => [recommendationUnitKey(unit), lifecycle_id])]);

type Execute<TResponse> = (command: RecommendationCommand, key: string, isCurrent: () => boolean) => Promise<TResponse>;

/** A command of another kind never reaches `execute`: `ownsAttempt` and the typed `submit` keep each hook to its kind. */
export const rejectOtherCommand = (): Promise<never> => Promise.reject(new Error("Recommendation command of another kind"));

/** The shared outcome layer of one signed action. The approve hook of purchase/po/recommendation-approval uses it too. */
export function useRecommendationCommand<TResponse>(kind: RecommendationCommandKind, options: RecommendationCommandOptions, execute: Execute<TResponse>) {
    const store = useStore();
    useAuthScope();
    const queryClient = useQueryClient();
    const ownsAttempt = useCallback((attempt: RecommendationCommandAttempt) => attempt.target.kind === kind, [kind]);
    const onCommit = useCallback(() => {
        // An approve and a revise change the Kandidat WO totals (ui.md:35, AC53).
        const candidates = kind === "approve" || kind === "revise" ? [candidatesKeys.all] : [];
        invalidateRoots(queryClient, [...RECOMMENDATION_LIST_ROOTS, purchasePoKeys.all, ...candidates]);
    }, [kind, queryClient]);
    return useCommandOutcome<RecommendationCommand, TResponse, string, RecommendationCommandTarget>({
        execute,
        readIdentity: () => commandIdentity(authScopeFromStore(store), options.units),
        slot: options.slot,
        target: { kind },
        ownsAttempt,
        postReplayCodes: RECOMMENDATION_POST_REPLAY_CODES[kind],
        refreshQueryKeys: options.refreshQueryKeys ?? [],
        onCommit,
        onRefreshResult: options.onRefreshResult,
    });
}

type SubmitBody = Extract<RecommendationCommand, { kind: "submit" }>["body"];
type ReviseBody = Extract<RecommendationCommand, { kind: "revise" }>["body"];
type RejectBody = Extract<RecommendationCommand, { kind: "reject" }>["body"];
type ConfirmEmptyBody = Extract<RecommendationCommand, { kind: "confirm-empty" }>["body"];

/** PPIC submit, level 1 (BR5, BR6). `key` is the key of the dialog open. */
export function useActionRecommendationSubmit(options: RecommendationCommandOptions) {
    const outcome = useRecommendationCommand("submit", options, (command, key, isCurrent) =>
        command.kind === "submit" ? recommendationService.submit({ ...command.body, idempotency_key: key }, isCurrent) : rejectOtherCommand());
    return { ...outcome, submit: (body: SubmitBody, key: string) => outcome.submit({ kind: "submit", body }, key) };
}

/** PPIC starts a revision of an APPROVED unit (BR15, BR16). */
export function useActionRecommendationRevise(options: RecommendationCommandOptions) {
    const outcome = useRecommendationCommand("revise", options, (command, key, isCurrent) =>
        command.kind === "revise" ? recommendationService.revise({ ...command.body, idempotency_key: key }, isCurrent) : rejectOtherCommand());
    return { ...outcome, submit: (body: ReviseBody, key: string) => outcome.submit({ kind: "revise", body }, key) };
}

/** Manager SC rejects units (BR13). */
export function useActionRecommendationReject(options: RecommendationCommandOptions) {
    const outcome = useRecommendationCommand("reject", options, (command, key, isCurrent) =>
        command.kind === "reject" ? recommendationService.reject({ ...command.body, idempotency_key: key }, isCurrent) : rejectOtherCommand());
    return { ...outcome, submit: (body: RejectBody, key: string) => outcome.submit({ kind: "reject", body }, key) };
}

/** Manager SC confirms empty units of one month (BR14). */
export function useActionRecommendationConfirmEmpty(options: RecommendationCommandOptions) {
    const outcome = useRecommendationCommand("confirm-empty", options, (command, key, isCurrent) =>
        command.kind === "confirm-empty" ? recommendationService.confirmEmpty({ ...command.body, idempotency_key: key }, isCurrent) : rejectOtherCommand());
    return { ...outcome, submit: (body: ConfirmEmptyBody, key: string) => outcome.submit({ kind: "confirm-empty", body }, key) };
}
