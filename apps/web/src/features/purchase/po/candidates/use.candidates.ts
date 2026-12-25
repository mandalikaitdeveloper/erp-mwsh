import { useCallback, useEffect, useRef, useState } from "react";
import { skipToken, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useAtomValue, useSetAtom, useStore } from "jotai";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { isActAsAtom } from "@/features/auth/auth.store";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import { ApiClientError } from "@/lib/api";
import { isAllocationConflict, isLegacyClosed } from "./candidates.errors";
import { errorAtom, setNotificationAtom } from "@/shared/store";
import { usePermissions } from "@/features/auth/use.permissions";
import { poPermission } from "../po-permissions";
import { accessRefusal, sendWithLiveAccess } from "../po-command-outcome";
import {
    BULK_APPROVE_MAX_ROWS,
    bulkApproveToast,
    candidateBulkCandidate,
    candidateRowKey,
    isBulkReviewCurrent,
    summarizeBulkApprove,
    toBulkRequest,
    type BulkApproveCandidate,
    type BulkApproveReviewRow,
    type BulkApproveSkippedRow,
    type BulkApproveSummary,
} from "./candidates.bulk";
import { candidatesKeys, candidatesQueries } from "./candidates.queries";
import { isLegacyFlowRow } from "./candidates.source";
import { purchasePoKeys } from "../po.queries";
import { invalidateRecommendationReads } from "@/features/forecast/recommendation/recommendation.queries";
import * as candidatesService from "./candidates.service";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type {
    RequestPurchaseRmCandidateApproveDTO,
    RequestPurchaseRmCandidateBulkApproveDTO,
    ResponsePurchaseRmCandidateBulkApproveDTO,
    RequestPurchaseRmCandidateCorrectionDeleteDTO,
    RequestPurchaseRmCandidateCorrectionDTO,
    RequestPurchaseRmCandidateDraftActionDTO,
    ResponsePurchaseRmCandidateCorrectionDeleteDTO,
    ResponsePurchaseRmCandidateCorrectionDTO,
    ResponsePurchaseRmCandidateBucketDTO,
    ResponsePurchaseRmCandidateWorkOrderDTO,
} from "@erp/shared/purchase/po/candidates/candidates.schema";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";

/** Supplier comparison for one item; disabled until an `itemId` is selected. */
export function useRmCandidateSuppliers(scope: PurchaseOrderCategoryDTO, itemId: string | null) {
    const options = candidatesQueries.suppliers(scope, itemId ?? "");
    return useQuery({
        queryKey: options.queryKey,
        queryFn: itemId === null ? skipToken : options.queryFn,
    });
}

/**
 * The supplier reads that answered 403, per category and RM. A 403 stays until a read of that RM succeeds: a later 503 never
 * gives the access back (P2-R3-F5). The cache subscription records an answer when it arrives, before any render, so a guard
 * that runs in that window sees it; and it is keyed by the RM, so a sheet that moved to another RM reads the right one (R5-F1).
 */
export function useSupplierReadDenials() {
    const queryClient = useQueryClient();
    const denied = useRef(new Set<string>());
    const [, setVersion] = useState(0);
    const mark = useCallback((scope: string, itemId: string, isDenied: boolean) => {
        const key = `${scope}|${itemId}`;
        if (denied.current.has(key) === isDenied) return;
        if (isDenied) denied.current.add(key);
        else denied.current.delete(key);
        setVersion((version) => version + 1);
    }, []);
    useEffect(() => queryClient.getQueryCache().subscribe((event) => {
        if (event.type !== "updated") return;
        const root = candidatesKeys.all.length;
        const key = event.query.queryKey;
        const [scope, itemId] = [key[root + 1], key[root + 2]];
        if (key.length !== root + 3 || key[root] !== "suppliers" || typeof scope !== "string" || typeof itemId !== "string") return;
        if (event.action.type === "error" && event.action.error instanceof ApiClientError && event.action.error.status === 403) mark(scope, itemId, true);
        else if (event.action.type === "success") mark(scope, itemId, false);
    }), [queryClient, mark]);
    const isDenied = useCallback((scope: string, itemId: string) => denied.current.has(`${scope}|${itemId}`), []);
    return { isDenied, mark };
}

// Distributes over the currency union, so the hook adds only the key and keeps each currency's fields.
type AddToPoBody = RequestPurchaseRmCandidateDraftActionDTO extends infer Body
    ? Body extends RequestPurchaseRmCandidateDraftActionDTO ? Omit<Body, "idempotency_key"> : never
    : never;

/**
 * The whole attempt: the category, the RM and the WO it is for, the label of the row, and the body. They are captured once at the
 * confirmation, and a resend sends exactly this. The one sheet serves every row, so the command names its own row (P1-R1-F4).
 */
export type AddToPoCommand = { scope: PurchaseOrderCategoryDTO; itemId: string; workOrderId: number; label: string; body: AddToPoBody };
/** The sheet holds one attempt for every row: the row is in the command, so the target carries nothing. */
export type AddToPoTarget = { kind: "add-to-po" };
const ADD_TO_PO_TARGET: AddToPoTarget = { kind: "add-to-po" };

// The answers that prove a resend was refused. The first request did not commit either: a committed first request replays 200.
const ADD_TO_PO_POST_REPLAY_CODES = [
    "STALE_RM_WORK_ORDER",
    "STALE_PURCHASE_ORDER_VERSION",
    "WORK_ORDER_ALLOCATION_OVERFLOW",
    "RECOMMENDATION_LEGACY_CLOSED",
    "RECOMMENDATION_FLOW_UNIT",
    "RECOMMENDATION_NOT_RELEASED",
] as const;

/**
 * Add To PO through the outcome layer (P1-R1-F4, FS10, DS-M07), owned by the sheet: the attempt lasts as long as the sheet.
 * A lost answer keeps the key and the payload of the first request: "Kirim Ulang" sends them unchanged until a proving answer
 * arrives. A changed payload cannot make a new key meanwhile. `resendGuard` gets the command of the attempt (its category and RM)
 * and returns the access reason (or null). It runs before the first send and before every physical repeat, also after a wait for
 * the network and after a token refresh; a refusal sends nothing and keeps the attempt (R37, FS01).
 * A committed add refreshes the candidate, PO, and Recommendation reads (BR16, BR22).
 */
export function useActionAddRmCandidateToPo(resendGuard: (command: AddToPoCommand) => string | null) {
    const store = useStore();
    useAuthScope();
    const queryClient = useQueryClient();
    const slot = useCommandAttemptSlot<AddToPoCommand, string, AddToPoTarget>();
    const guardRef = useRef(resendGuard);
    guardRef.current = resendGuard;
    const readIdentity = useCallback(() => authScopeFromStore(store), [store]);
    // "Periksa Data" reads what a buyer compares: the candidate rows and the PO reads that a screen holds open now.
    const checkTargets = useCallback(
        () => [candidatesKeys.all, purchasePoKeys.all].flatMap((queryKey) => queryClient.getQueryCache().findAll({ queryKey, type: "active" }).map((query) => query.queryKey)),
        [queryClient],
    );
    const refreshAfterCommit = useCallback(() => {
        void Promise.all([
            queryClient.invalidateQueries({ queryKey: candidatesKeys.all, type: "all" }),
            queryClient.invalidateQueries({ queryKey: purchasePoKeys.all, type: "all" }),
            invalidateRecommendationReads(queryClient),
        ]);
    }, [queryClient]);
    const outcome = useCommandOutcome<AddToPoCommand, ResponsePurchaseOrderDTO, string, AddToPoTarget>({
        execute: (command, key, isCurrent) => {
            // The access of the attempt (its category and RM) is read before the first send, and before every physical repeat,
            // also the one after a token refresh (P1-R4-F2, R5-F1).
            // A refusal of a first send is a clean refusal (nothing left); a refusal of a resend keeps the unknown attempt (R6-F1).
            const isResend = slot.get()?.replay === true;
            const blocked = guardRef.current(command);
            if (blocked !== null) throw accessRefusal(blocked, isResend);
            return sendWithLiveAccess(
                isCurrent,
                () => guardRef.current(command),
                (guard) => candidatesService.addCandidateToDraft(command.scope, command.itemId, { ...command.body, idempotency_key: key } as RequestPurchaseRmCandidateDraftActionDTO, guard),
                (reason) => accessRefusal(reason, isResend),
            );
        },
        readIdentity,
        ownerGuard: true,
        slot,
        target: ADD_TO_PO_TARGET,
        postReplayCodes: ADD_TO_PO_POST_REPLAY_CODES,
        refreshQueryKeys: [],
        checkQueryKeys: checkTargets,
        onCommit: refreshAfterCommit,
    });
    // The WO version, its remaining quantity, and the quotes the buyer confirmed against are all stale after
    // these conflicts. Refresh them (WO rows and supplier quotes share the candidates root); the PO lists did not change.
    const refreshOnConflict = useCallback((error: unknown): void => {
        if (isLegacyClosed(error)) refreshAfterLegacyClosed(queryClient);
        else if (isAllocationConflict(error)) void queryClient.invalidateQueries({ queryKey: candidatesKeys.all, type: "all" });
    }, [queryClient]);
    const { submit: submitOutcome, resend: resendOutcome } = outcome;
    const submit = useCallback(
        (command: AddToPoCommand) => submitOutcome(command).catch((error: unknown) => { refreshOnConflict(error); throw error; }),
        [submitOutcome, refreshOnConflict],
    );
    const resend = useCallback(
        () => resendOutcome().catch((error: unknown) => { refreshOnConflict(error); throw error; }),
        [resendOutcome, refreshOnConflict],
    );
    return { ...outcome, submit, resend };
}

export type AddToPoOutcome = ReturnType<typeof useActionAddRmCandidateToPo>;

/**
 * A finished legacy unit has no old action left (PJ2, BR27). The candidate rows, the PO lists, and the PO details are
 * stale after the refusal: refresh them once. Only a query that a screen of this token holds open refetches (such a
 * screen needed the read key), and the mutation retries nothing.
 */
function refreshAfterLegacyClosed(queryClient: QueryClient): void {
    void Promise.all([
        queryClient.invalidateQueries({ queryKey: candidatesKeys.all, type: "all" }),
        queryClient.invalidateQueries({ queryKey: purchasePoKeys.all, type: "all" }),
    ]);
}

/** `onError` of an old WO action: a closed legacy unit refreshes the candidate and PO queries (PJ2); another error does nothing here. */
function useRefreshOnLegacyClosed(): (error: unknown) => void {
    const queryClient = useQueryClient();
    return (error) => {
        if (isLegacyClosed(error)) refreshAfterLegacyClosed(queryClient);
    };
}

/** Work Order state is shared with Forecast RM and the Recommendation unit, so these caches refresh after a write (BR16, BR22). */
function useInvalidateCandidateWorkOrder() {
    const queryClient = useQueryClient();
    return () => void Promise.all([
        queryClient.invalidateQueries({ queryKey: candidatesKeys.all, type: "all" }),
        queryClient.invalidateQueries({ queryKey: forecastRmKeys.all, type: "all" }),
        invalidateRecommendationReads(queryClient),
    ]);
}

export function useActionApproveCandidateWorkOrder(scope: PurchaseOrderCategoryDTO) {
    const invalidate = useInvalidateCandidateWorkOrder();
    const onLegacyClosed = useRefreshOnLegacyClosed();
    return useMutation<ResponsePurchaseRmCandidateWorkOrderDTO, ApiClientError, { itemId: string; body: RequestPurchaseRmCandidateApproveDTO }>({
        mutationFn: ({ itemId, body }) => candidatesService.approveCandidateWorkOrder(scope, itemId, body),
        onSuccess: invalidate,
        onError: onLegacyClosed,
    });
}

/**
 * Bulk Work Order approval for both screens (Recommendation and Purchase Draft). A 200 can hold failed rows,
 * so the caller reads the per-row result (`summarizeBulkApprove`); both caches refresh after any 200.
 */
export function useActionBulkApproveWorkOrders() {
    const invalidate = useInvalidateCandidateWorkOrder();
    // The category comes from the selection, so it travels with the call and not with the hook.
    return useMutation<ResponsePurchaseRmCandidateBulkApproveDTO, ApiClientError, { scope: PurchaseOrderCategoryDTO; body: RequestPurchaseRmCandidateBulkApproveDTO }>({
        mutationFn: ({ scope, body }) => candidatesService.approveCandidateWorkOrderBulk(scope, body),
        onSuccess: invalidate,
    });
}

/**
 * Approve action of a bulk WO review (AC25), shared by Recommendation and Purchase Draft: one call for the confirmed WO
 * of one category, the toast, and the per-WO notes of the last call in this view. `viewKey` drops a result of an old view.
 */
export function useBulkApproveReviewAction(viewKey: string) {
    const mutation = useActionBulkApproveWorkOrders();
    const notify = useSetAtom(setNotificationAtom);
    const setError = useSetAtom(errorAtom);
    const store = useStore();
    const pending = useRef(false);
    const [outcome, setOutcome] = useState<{ viewKey: string; summary: BulkApproveSummary }>();
    const summary = outcome?.viewKey === viewKey ? outcome.summary : undefined;

    /** Resolves the per-WO summary, or null when nothing was sent (stale or invalid confirmation) or the call failed. */
    const approve = async (
        scope: PurchaseOrderCategoryDTO,
        confirmed: readonly BulkApproveReviewRow[],
        eligible: readonly BulkApproveCandidate[],
    ): Promise<BulkApproveSummary | null> => {
        // The WO approve is `forbidActAs` (api.md:252): an act-as session that began after the review opened sends nothing (P1-R1-F6).
        if (store.get(isActAsAtom)) return null;
        if (pending.current || confirmed.length === 0 || confirmed.length > BULK_APPROVE_MAX_ROWS) return null;
        if (confirmed.some((row) => row.category !== scope) || !isBulkReviewCurrent(confirmed, eligible)) return null;
        pending.current = true;
        try {
            const response = await mutation.mutateAsync({ scope, body: toBulkRequest(new Map(confirmed.map((row) => [row.key, row]))) });
            const next = summarizeBulkApprove(response);
            setOutcome({ viewKey, summary: next });
            notify({ title: "Persetujuan Work Order", message: bulkApproveToast(response) });
            return next;
        } catch (error) {
            setError({ message: error instanceof ApiClientError ? error.message : "Gagal menyetujui Work Order" });
            return null;
        } finally {
            pending.current = false;
        }
    };

    return { summary, approve, isPending: mutation.isPending };
}

/** The single and the bulk WO approve refuse an act-as session (`forbidActAs`, api.md:252, BR19). */
export const ACT_AS_APPROVE_REASON = "Persetujuan WO tidak bisa dilakukan saat act-as";

const draftSkipReason = (row: ResponsePurchaseRmCandidateBucketDTO): string => {
    if (!isLegacyFlowRow(row)) return "Work Order disetujui di Rekomendasi";
    return row.work_order_status !== "DRAFT" ? "Work Order sudah disetujui" : "Work Order masih dalam koreksi";
};

/**
 * Bulk WO review of the Purchase Draft selection (AC24, AC25). `rows` are the selected candidates of every page; the
 * panel has one category. `onApproved` gets the approved WO ids, so the panel drops them from its selection.
 */
export function useDraftBulkApprove({ rows, category, viewKey, onApproved }: {
    rows: readonly ResponsePurchaseRmCandidateBucketDTO[];
    category: PurchaseOrderCategoryDTO;
    viewKey: string;
    onApproved: (workOrderIds: readonly number[]) => void;
}) {
    const { has } = usePermissions();
    const action = useBulkApproveReviewAction(viewKey);
    const actAs = useAtomValue(isActAsAtom);
    const canApprove = has(poPermission(category, "candidate-approve")) && !actAs;
    const eligible: BulkApproveReviewRow[] = [];
    const skipped: BulkApproveSkippedRow[] = [];
    for (const row of rows) {
        const candidate = candidateBulkCandidate(row, category);
        if (candidate && canApprove) {
            eligible.push({ ...candidate, name: row.item?.name ?? "-", code: row.item?.sku ?? null, quantity: row.work_order_quantity });
            continue;
        }
        skipped.push({ key: candidateRowKey(row), name: row.item?.name ?? "-", reason: candidate ? (actAs ? ACT_AS_APPROVE_REASON : "Anda tidak memiliki izin approve kategori ini") : draftSkipReason(row) });
    }

    /** Resolves true when the dialog may close. */
    const approve = async (scope: PurchaseOrderCategoryDTO, confirmed: readonly BulkApproveReviewRow[]): Promise<boolean> => {
        const summary = await action.approve(scope, confirmed, eligible);
        if (summary === null) return false;
        onApproved(summary.approvedIds);
        return true;
    };

    return { eligible, skipped, failures: action.summary?.failureById, approve, isPending: action.isPending };
}

export function useActionDeleteCandidateCorrection(scope: PurchaseOrderCategoryDTO) {
    const invalidate = useInvalidateCandidateWorkOrder();
    const onLegacyClosed = useRefreshOnLegacyClosed();
    return useMutation<ResponsePurchaseRmCandidateCorrectionDeleteDTO, ApiClientError, { itemId: string; body: RequestPurchaseRmCandidateCorrectionDeleteDTO }>({
        mutationFn: ({ itemId, body }) => candidatesService.deleteCandidateCorrection(scope, itemId, body),
        onSuccess: invalidate,
        onError: onLegacyClosed,
    });
}

export function useFormCandidateCorrection(scope: PurchaseOrderCategoryDTO) {
    const invalidate = useInvalidateCandidateWorkOrder();
    const onLegacyClosed = useRefreshOnLegacyClosed();
    return useMutation<ResponsePurchaseRmCandidateCorrectionDTO, ApiClientError, { itemId: string; body: RequestPurchaseRmCandidateCorrectionDTO }>({
        mutationFn: ({ itemId, body }) => candidatesService.saveCandidateCorrection(scope, itemId, body),
        onSuccess: invalidate,
        onError: onLegacyClosed,
    });
}
