import { useCallback, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useStore } from "jotai";
import type { RequestPurchaseOrderAmendDTO } from "@erp/shared/purchase/po/amend/amend.schema";
import type { RequestPurchaseOrderApproveDTO, RequestPurchaseOrderSubmitDTO } from "@erp/shared/purchase/approval/approval.schema";
import type { RequestPurchaseOrderCancelDTO, ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderRevisionOutcomeDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import type { CommandAttemptSlot, CommandSlotAttempt } from "@/hooks/use-command-attempt-slot";
import { ApiClientError } from "@/lib/api";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { invalidateRecommendationReads } from "@/features/forecast/recommendation/recommendation.queries";
import { candidatesKeys } from "./candidates/candidates.queries";
import { poQueries, purchasePoKeys } from "./po.queries";
import * as poService from "./po.service";

/**
 * The PO detail of a command. An amend or a cancel also holds the revision that it wrote: APPLIED with the number, or PENDING
 * (BR19, BR23). The other commands hold none.
 */
export type PurchaseOrderCommandResponse = ResponsePurchaseOrderDTO & { revision_outcome?: PurchaseOrderRevisionOutcomeDTO | null };

// The key of every command comes from the hook, one per attempt. A file has its own identity in the key (`use-command-key`): the
// same file keeps the key through a resend, and another file after a refusal gets a new one (U16).
export type PurchaseOrderCommand =
    | { kind: "amend"; body: Omit<RequestPurchaseOrderAmendDTO, "idempotency_key"> }
    // BR2: the approve always holds the signed document; the dialog keeps its button off until a file is set.
    | { kind: "approve"; body: Pick<RequestPurchaseOrderApproveDTO, "expected_version"> & { document: File } }
    // BR6: with the approval setting off the submit holds the document; with it on, no file is sent.
    | { kind: "submit"; body: Omit<RequestPurchaseOrderSubmitDTO, "idempotency_key"> & { document?: File } }
    // BR23: the cancel of the open quantity is a revision, so it carries the key of one attempt.
    | { kind: "cancel"; body: Omit<RequestPurchaseOrderCancelDTO, "idempotency_key"> };
export type PurchaseOrderCommandTarget = { slug: string; kind: PurchaseOrderCommand["kind"] };
export type PurchaseOrderCommandAttempt = CommandSlotAttempt<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>;
export type PurchaseOrderCommandSlot = CommandAttemptSlot<PurchaseOrderCommand, string, PurchaseOrderCommandTarget>;

const NUMBER_CODES = ["PURCHASE_ORDER_NUMBER_TAKEN", "PURCHASE_ORDER_NUMBER_EXHAUSTED", "PURCHASE_FRAGRANCE_PREFIX_NOT_SET"] as const;
const PUBLISH_CODES = ["PURCHASE_ORDER_INVALID_STATUS", "PO_INCOMPLETE", "WORK_ORDER_ALLOCATION_OVERFLOW", "PO_DISCOUNT_EXCEEDS_SUBTOTAL", ...NUMBER_CODES] as const;
// PU3 (BR21, AC29): a resend after a first attempt that wrote a waiting revision, or the 100th revision, answers these codes.
const REVISION_CODES = ["PO_REVISION_PENDING", "PO_REVISION_LIMIT"] as const;
export const PO_COMMAND_POST_REPLAY_CODES: Record<PurchaseOrderCommand["kind"], readonly string[]> = {
    amend: ["STALE_PURCHASE_ORDER_VERSION", ...NUMBER_CODES, "AMEND_CURRENCY_PAID_TERM_EXISTS", "AMEND_CURRENCY_REQUIRES_ALL_PRICES", "AMEND_CURRENCY_REQUIRES_CHARGES", "AMEND_PAYMENT_TERMS_REQUIRED", "AMEND_RATE_PAID_TERM_EXISTS", "AMEND_TOTAL_BELOW_PAID", "PURCHASE_EXCHANGE_RATE_CHANGED", "PURCHASE_EXCHANGE_RATE_UNAVAILABLE", "PO_DISCOUNT_EXCEEDS_SUBTOTAL", "PO_CHARGE_CHOICE_CONFLICT", "PAID_PAYMENT_TERM_LOCKED", "PAID_PAYMENT_TERM_AMOUNT_LOCKED", "PAYMENT_TERMS_TOTAL_MISMATCH", "PAYMENT_TERMS_EXCEED_TOTAL", "PAYMENT_TERM_HAS_DOCUMENTS", ...REVISION_CODES, "PO_SPLIT_QTY_EXCEEDED"],
    approve: ["STALE_PURCHASE_ORDER_VERSION", ...PUBLISH_CODES],
    submit: ["STALE_PURCHASE_ORDER_VERSION", "STALE_PURCHASE_APPROVAL_POLICY_REVISION", ...PUBLISH_CODES],
    // BR11: the version check runs before the status check, so a resend after a commit answers 409.
    cancel: ["STALE_PURCHASE_ORDER_VERSION", ...REVISION_CODES],
};

export const purchaseOrderCommandIdentity = (scope: string, slug: string): string => JSON.stringify([scope, slug]);

const lineQuantities = (po: ResponsePurchaseOrderDTO): string =>
    (po.items ?? []).map((item) => `${item.slug}:${item.open_qty}:${item.cancelled_qty}`).join("|");

/** F2-R1-F3: the PO that a check read differs from the one the sent body saw (a new version, or other line quantities). */
function purchaseOrderChanged(latest: ResponsePurchaseOrderDTO, before: ResponsePurchaseOrderDTO | undefined, expectedVersion: number | undefined): boolean {
    if (expectedVersion !== undefined && latest.version !== expectedVersion) return true;
    return before !== undefined && (latest.version !== before.version || lineQuantities(latest) !== lineQuantities(before));
}

/** The detail page owns the slot. Each dialog claims it before its request is queued. */
export function useActionPurchaseOrderCommand(options: {
    slug: string;
    kind: PurchaseOrderCommand["kind"];
    slot: PurchaseOrderCommandSlot;
    onRefreshResult?: (fresh: boolean) => void;
}) {
    const store = useStore();
    useAuthScope();
    const queryClient = useQueryClient();
    const readIdentity = useCallback(() => purchaseOrderCommandIdentity(authScopeFromStore(store), options.slug), [store, options.slug]);
    const ownsAttempt = useCallback((attempt: PurchaseOrderCommandAttempt) => attempt.target.slug === options.slug && attempt.target.kind === options.kind, [options.slug, options.kind]);
    const markOtherReadsStale = useCallback(() => {
        for (const queryKey of [purchasePoKeys.all, candidatesKeys.all, forecastRmKeys.all]) {
            void queryClient.invalidateQueries({ queryKey, type: "all", refetchType: "none" });
        }
        void queryClient.invalidateQueries({ queryKey: [...purchasePoKeys.all, "approvals"], refetchType: "active" });
        // BB15: the panel "Progres Persetujuan" of this PO is mounted on the detail. The root mark above never refetches it, and its
        // steps move with this command, so an active read of it is fetched again.
        void queryClient.invalidateQueries({ queryKey: purchasePoKeys.approvalProgress(options.slug), refetchType: "active" });
        // A committed command changes a blocker, the totals, or the history of a Recommendation unit (BR16, BR22). The
        // Kandidat WO root keeps its call above (refetchType none), so only the Recommendation reads are added.
        void invalidateRecommendationReads(queryClient);
    }, [queryClient, options.slug]);
    // The one reload of the cancel after 409 (P2-R1-F5): a read that started before the write never counts as the reload.
    const refreshDetail = useCallback(async (): Promise<ResponsePurchaseOrderDTO> => {
        await queryClient.cancelQueries({ queryKey: purchasePoKeys.detail(options.slug), exact: true });
        return queryClient.query({ ...poQueries.detail(options.slug), staleTime: 0 });
    }, [queryClient, options.slug]);
    // The reload that the last 409 started. The dialog takes it once and applies its answer (F2-R1-F1): one GET per 409.
    const conflictRefresh = useRef<Promise<ResponsePurchaseOrderDTO> | null>(null);
    const takeConflictRefresh = useCallback((): Promise<ResponsePurchaseOrderDTO> | null => {
        const pending = conflictRefresh.current;
        conflictRefresh.current = null;
        return pending;
    }, []);
    const outcome = useCommandOutcome<PurchaseOrderCommand, PurchaseOrderCommandResponse, string, PurchaseOrderCommandTarget>({
        execute: (command, key, isCurrent) => {
            switch (command.kind) {
                case "amend": return poService.amendPurchaseOrder(options.slug, { ...command.body, idempotency_key: key }, isCurrent);
                case "approve": return poService.approvePurchaseOrder(options.slug, { ...command.body, idempotency_key: key }, isCurrent);
                case "submit": return poService.submitPurchaseOrder(options.slug, { ...command.body, idempotency_key: key }, isCurrent);
                case "cancel": return poService.cancelPurchaseOrder(options.slug, { ...command.body, idempotency_key: key }, isCurrent).catch((error: unknown) => {
                    if (error instanceof ApiClientError && error.status === 409) {
                        // The stale code proves that the PO changed: the other reads of it are stale at once, whatever the GET gives
                        // (FD05, F2-R1-F3, F2-R2-F2).
                        markOtherReadsStale();
                        const refresh = refreshDetail();
                        conflictRefresh.current = refresh;
                        void refresh.catch(() => undefined);
                    }
                    throw error;
                });
            }
        },
        readIdentity,
        slot: options.slot,
        target: { slug: options.slug, kind: options.kind },
        ownsAttempt,
        postReplayCodes: (command) => PO_COMMAND_POST_REPLAY_CODES[command.kind],
        refreshQueryKeys: [purchasePoKeys.detail(options.slug)],
        onCommit: markOtherReadsStale,
        onRefreshResult: options.onRefreshResult,
    });
    /** The PO detail that the last refresh put in the cache ("Periksa Data" reads it after a fresh check). */
    const cachedDetail = useCallback(
        (): ResponsePurchaseOrderDTO | undefined => queryClient.getQueryData<ResponsePurchaseOrderDTO>(purchasePoKeys.detail(options.slug)),
        [queryClient, options.slug],
    );
    // "Periksa Data" of the cancel: when the check finds a changed PO, the PO list, Kandidat WO, and Forecast RM reads are stale
    // as after a commit (F2-R1-F3).
    const checkData = useCallback(async (): Promise<boolean> => {
        const before = cachedDetail();
        const expectedVersion = outcome.attempt?.payload.kind === "cancel" ? outcome.attempt.payload.body.expected_version : undefined;
        const fresh = await outcome.checkData();
        const latest = fresh ? cachedDetail() : undefined;
        if (options.kind === "cancel" && latest && purchaseOrderChanged(latest, before, expectedVersion)) markOtherReadsStale();
        return fresh;
    }, [outcome.checkData, outcome.attempt, cachedDetail, markOtherReadsStale, options.kind]);
    return {
        ...outcome,
        checkData,
        refreshDetail,
        takeConflictRefresh,
        cachedDetail,
        submit: (command: PurchaseOrderCommand) => command.kind === options.kind
            ? outcome.submit(command)
            : Promise.resolve({ sent: false as const, reason: "blocked" as const }),
    };
}
