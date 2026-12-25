import { useCallback, useRef, useState } from "react";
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
import { PURCHASE_ORDER_CATEGORY_LABELS } from "../po.labels";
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

// Distributes over the currency union, so the hook adds only the key and keeps each currency's fields.
type AddToPoBody = RequestPurchaseRmCandidateDraftActionDTO extends infer Body
    ? Body extends RequestPurchaseRmCandidateDraftActionDTO ? Omit<Body, "idempotency_key"> : never
    : never;

/**
 * The whole attempt: the category, the RM and the WO it is for, the label that other screens show, and the body. A resend sends
 * exactly this. The page holds the attempt, so the command names its own row (P1-R1-F4, P1-R2-F1).
 */
export type AddToPoCommand = { scope: PurchaseOrderCategoryDTO; itemId: string; workOrderId: number; label: string; body: AddToPoBody };
/** The page holds one attempt for every row: the row is in the command, so the target carries nothing. */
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
 * Add To PO through the outcome layer (P1-R1-F4, FS10, DS-M07). The hook owns one attempt slot. The PO list page holds it
 * (`AddToPoProvider`), so the attempt outlives the sheet, the row, and the category. A lost answer keeps the key and the
 * payload of the first request: "Kirim Ulang" sends them unchanged until a proving answer arrives. A changed payload cannot
 * make a new key meanwhile. A committed add refreshes the candidate, PO, and Recommendation reads (BR16, BR22), and a reread
 * that fails shows as `status === "refresh-failed"` (P1-R2-F6).
 */
export function useActionAddRmCandidateToPo() {
    const store = useStore();
    useAuthScope();
    const queryClient = useQueryClient();
    const slot = useCommandAttemptSlot<AddToPoCommand, string, AddToPoTarget>();
    const readIdentity = useCallback(() => authScopeFromStore(store), [store]);
    // "Periksa Data" reads what a buyer compares: the candidate rows and the PO reads that a screen holds open now.
    const checkTargets = useCallback(
        () => [candidatesKeys.all, purchasePoKeys.all].flatMap((queryKey) => queryClient.getQueryCache().findAll({ queryKey, type: "active" }).map((query) => query.queryKey)),
        [queryClient],
    );
    // The invalidations below refetch the active reads once (T20 counts them). When one of those reads ends in an error, the
    // add is saved but the screen is stale: the hook reports it as `refresh-failed` (P1-R2-F6, P2-R2-F9).
    const [refreshFailed, setRefreshFailed] = useState(false);
    const refreshAfterCommit = useCallback(() => {
        setRefreshFailed(false);
        void Promise.all([
            queryClient.invalidateQueries({ queryKey: candidatesKeys.all, type: "all" }),
            queryClient.invalidateQueries({ queryKey: purchasePoKeys.all, type: "all" }),
            invalidateRecommendationReads(queryClient),
        ]).then(() => {
            const failed = [candidatesKeys.all, purchasePoKeys.all].some((queryKey) =>
                queryClient.getQueryCache().findAll({ queryKey, type: "active" }).some((query) => query.state.status === "error"));
            setRefreshFailed(failed);
        });
    }, [queryClient]);
    const outcome = useCommandOutcome<AddToPoCommand, ResponsePurchaseOrderDTO, string, AddToPoTarget>({
        execute: (command, key, isCurrent) =>
            candidatesService.addCandidateToDraft(command.scope, command.itemId, { ...command.body, idempotency_key: key } as RequestPurchaseRmCandidateDraftActionDTO, isCurrent),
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
    const { checkData: checkOutcome } = outcome;
    /** "Periksa Data" and "Muat Ulang": read the targets again; a fresh read ends the `refresh-failed` state. */
    const checkData = useCallback(async (): Promise<boolean> => {
        const fresh = await checkOutcome();
        if (fresh) setRefreshFailed(false);
        return fresh;
    }, [checkOutcome]);
    const status = refreshFailed && outcome.attempt === null && outcome.status !== "saving" ? ("refresh-failed" as const) : outcome.status;
    return { ...outcome, status, submit, resend, checkData };
}

export type AddToPoOutcome = ReturnType<typeof useActionAddRmCandidateToPo>;

/**
 * Whether this session may send the held attempt again now (R37, FS01): the read and the write access of its category, and no
 * 403 on the supplier read of its RM. Otherwise "Kirim Ulang" is blocked, the attempt stays for the check, and `reason` says
 * why. The read access comes first. The supplier query here only reads the cache (`enabled: false`): it never fetches.
 */
export function useAddToPoAccess(command: Pick<AddToPoCommand, "scope" | "itemId"> | null): { allowed: boolean; reason: string | null } {
    const { has } = usePermissions();
    const scope = command?.scope ?? "LOCAL";
    const supplier = useQuery({ ...candidatesQueries.suppliers(scope, command?.itemId ?? ""), enabled: false });
    if (command === null) return { allowed: true, reason: null };
    const label = PURCHASE_ORDER_CATEGORY_LABELS[scope];
    const supplierDenied = supplier.error instanceof ApiClientError && supplier.error.status === 403;
    if (!has(poPermission(scope, "read")) || supplierDenied) return { allowed: false, reason: `Perlu akses baca PO ${label}` };
    if (!has(poPermission(scope, "write"))) return { allowed: false, reason: `Perlu akses tulis PO ${label}` };
    return { allowed: true, reason: null };
}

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
