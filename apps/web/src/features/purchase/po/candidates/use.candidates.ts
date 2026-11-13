import { useCallback, useEffect, useRef, useState } from "react";
import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSetAtom } from "jotai";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import { ApiClientError } from "@/lib/api";
import { errorAtom, setNotificationAtom } from "@/shared/store";
import { usePermissions } from "@/features/auth/use.permissions";
import { poPermission } from "../po-permissions";
import {
    BULK_APPROVE_MAX_ROWS,
    EMPTY_BULK_SELECTION,
    bulkApproveToast,
    candidateBulkCandidate,
    candidateRowKey,
    isBulkReviewCurrent,
    bulkSelectionCategory,
    deselectRows,
    reconcileBulkSelection,
    BULK_VERSION_CHANGED_NOTE,
    retainFailedRows,
    selectEligibleRows,
    summarizeBulkApprove,
    toBulkRequest,
    toggleBulkRow,
    type BulkApproveCandidate,
    type BulkApproveReviewRow,
    type BulkApproveSkippedRow,
    type BulkApproveSummary,
    type BulkSelection,
} from "./candidates.bulk";
import { candidatesKeys, candidatesQueries } from "./candidates.queries";
import { purchasePoKeys } from "../po.queries";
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

/** Supplier comparison for one RM; disabled until an `rmSlug` is selected. */
export function useRmCandidateSuppliers(scope: PurchaseOrderCategoryDTO, rmSlug: string | null) {
    const options = candidatesQueries.suppliers(scope, rmSlug ?? "");
    return useQuery({
        queryKey: options.queryKey,
        queryFn: rmSlug === null ? skipToken : options.queryFn,
    });
}

// Distributes over the currency union, so the hook adds only the key and keeps each currency's fields.
type AddToPoBody = RequestPurchaseRmCandidateDraftActionDTO extends infer Body
    ? Body extends RequestPurchaseRmCandidateDraftActionDTO ? Omit<Body, "idempotency_key"> : never
    : never;

/**
 * Add To PO with one idempotency key per dialog open (FS10): a retry of the same payload reuses the key, so the
 * server replays the first draft instead of adding the qty again; a changed payload or a success gets a new key.
 */
export function useActionAddRmCandidateToPo(scope: PurchaseOrderCategoryDTO, open: boolean) {
    const queryClient = useQueryClient();
    const keyRef = useRef<string>(crypto.randomUUID());
    const lastPayloadRef = useRef<string | null>(null);
    const resetKey = useCallback(() => {
        keyRef.current = crypto.randomUUID();
        lastPayloadRef.current = null;
    }, []);
    useEffect(() => {
        if (open) resetKey();
    }, [open, resetKey]);
    return useMutation<ResponsePurchaseOrderDTO, ApiClientError, { rmSlug: string; body: AddToPoBody }>({
        mutationFn: ({ rmSlug, body }) => {
            const payload = JSON.stringify({ rmSlug, body });
            if (lastPayloadRef.current !== null && lastPayloadRef.current !== payload) keyRef.current = crypto.randomUUID();
            lastPayloadRef.current = payload;
            return candidatesService.addCandidateToDraft(scope, rmSlug, { ...body, idempotency_key: keyRef.current });
        },
        onSuccess: () => {
            resetKey();
            void Promise.all([
                queryClient.invalidateQueries({ queryKey: candidatesKeys.all, type: "all" }),
                queryClient.invalidateQueries({ queryKey: purchasePoKeys.all, type: "all" }),
            ]);
        },
    });
}

/** Work Order state is shared with Forecast RM, so both caches refresh after a write. */
function useInvalidateCandidateWorkOrder() {
    const queryClient = useQueryClient();
    return () => void Promise.all([
        queryClient.invalidateQueries({ queryKey: candidatesKeys.all, type: "all" }),
        queryClient.invalidateQueries({ queryKey: forecastRmKeys.all, type: "all" }),
    ]);
}

export function useActionApproveCandidateWorkOrder(scope: PurchaseOrderCategoryDTO) {
    const invalidate = useInvalidateCandidateWorkOrder();
    return useMutation<ResponsePurchaseRmCandidateWorkOrderDTO, ApiClientError, { rmSlug: string; body: RequestPurchaseRmCandidateApproveDTO }>({
        mutationFn: ({ rmSlug, body }) => candidatesService.approveCandidateWorkOrder(scope, rmSlug, body),
        onSuccess: invalidate,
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
 * Selection state of the bulk approve on one screen (AC24, AC25): ticked rows, the per-row failure notes of the last
 * call, and the approve action. Approved rows leave the selection; failed rows keep their checkbox with their note.
 */
export function useBulkApproveSelection(viewKey: string, eligible?: readonly BulkApproveCandidate[]) {
    const mutation = useActionBulkApproveWorkOrders();
    const setNotification = useSetAtom(setNotificationAtom);
    const setError = useSetAtom(errorAtom);
    const [selection, setSelection] = useState<BulkSelection>(EMPTY_BULK_SELECTION);
    const [failures, setFailures] = useState<ReadonlyMap<number, string>>(new Map());
    // Bumped when the view changes or the selection is cleared: a response of an older call must not touch the new selection.
    const generationRef = useRef(0);
    const pendingRef = useRef(false);

    // Checkboxes freeze while a call is pending, so the sent selection and the shown one stay the same.
    const toggle = useCallback((candidate: BulkApproveCandidate) => {
        if (!pendingRef.current) setSelection((current) => toggleBulkRow(current, candidate));
    }, []);
    const selectAll = useCallback((candidates: readonly BulkApproveCandidate[]) => {
        if (!pendingRef.current) setSelection((current) => selectEligibleRows(current, candidates));
    }, []);
    const deselect = useCallback((candidates: readonly BulkApproveCandidate[]) => {
        if (!pendingRef.current) setSelection((current) => deselectRows(current, candidates));
    }, []);
    const clear = useCallback(() => {
        generationRef.current += 1;
        setSelection(EMPTY_BULK_SELECTION);
        setFailures(new Map());
    }, []);
    // A view change resets during render, before any effect runs (React: adjust state when a prop changes). The
    // reconcile effect below then sees the empty selection, never a snapshot of the old view (fe r3 F5).
    const [selectionView, setSelectionView] = useState(viewKey);
    if (selectionView !== viewKey) {
        setSelectionView(viewKey);
        setSelection(EMPTY_BULK_SELECTION);
        setFailures(new Map());
    }
    // A response of a call sent in the old view must not touch the new selection (s2-F2); refs change only in effects.
    useEffect(() => { generationRef.current += 1; }, [viewKey]);
    // The refetch after a call brings new versions: reconcile when the eligible rows change, never mid-call.
    // A row with a new version leaves the selection with a note; the user ticks it again (fe r2 F1).
    useEffect(() => {
        if (eligible === undefined || mutation.isPending) return;
        const result = reconcileBulkSelection(selection, eligible);
        if (result.selection === selection) return;
        setSelection(result.selection);
        if (result.changedIds.length > 0) {
            setFailures((current) => new Map([...current, ...result.changedIds.map((id) => [id, BULK_VERSION_CHANGED_NOTE] as const)]));
        }
    }, [eligible, mutation.isPending, selection]);

    const approve = async (): Promise<void> => {
        const scope = bulkSelectionCategory(selection);
        if (scope === null || pendingRef.current) return;
        const generation = generationRef.current;
        pendingRef.current = true;
        try {
            const response = await mutation.mutateAsync({ scope, body: toBulkRequest(selection) });
            const summary = summarizeBulkApprove(response);
            setNotification({ title: "Approve Work Order", message: bulkApproveToast(response) });
            if (generation !== generationRef.current) return;
            setSelection(retainFailedRows(selection, summary.failedIds));
            setFailures(summary.failureById);
        } catch (error) {
            setError({ message: error instanceof ApiClientError ? error.message : "Gagal menyetujui Work Order" });
        } finally {
            pendingRef.current = false;
        }
    };

    return { selection, failures, isPending: mutation.isPending, toggle, selectAll, deselect, clear, approve };
}

/**
 * Approve action of a bulk WO review (AC25), shared by Recommendation and Purchase Draft: one call for the confirmed WO
 * of one category, the toast, and the per-WO notes of the last call in this view. `viewKey` drops a result of an old view.
 */
export function useBulkApproveReviewAction(viewKey: string) {
    const mutation = useActionBulkApproveWorkOrders();
    const notify = useSetAtom(setNotificationAtom);
    const setError = useSetAtom(errorAtom);
    const pending = useRef(false);
    const [outcome, setOutcome] = useState<{ viewKey: string; summary: BulkApproveSummary }>();
    const summary = outcome?.viewKey === viewKey ? outcome.summary : undefined;

    /** Resolves the per-WO summary, or null when nothing was sent (stale or invalid confirmation) or the call failed. */
    const approve = async (
        scope: PurchaseOrderCategoryDTO,
        confirmed: readonly BulkApproveReviewRow[],
        eligible: readonly BulkApproveCandidate[],
    ): Promise<BulkApproveSummary | null> => {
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

const draftSkipReason = (row: ResponsePurchaseRmCandidateBucketDTO): string =>
    row.work_order_status !== "DRAFT" ? "Work Order sudah disetujui" : "Work Order masih dalam koreksi";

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
    const canApprove = has(poPermission(category, "candidate-approve"));
    const eligible: BulkApproveReviewRow[] = [];
    const skipped: BulkApproveSkippedRow[] = [];
    for (const row of rows) {
        const candidate = candidateBulkCandidate(row, category);
        if (candidate && canApprove) {
            eligible.push({ ...candidate, name: row.rm_name, code: row.rm_code, quantity: row.work_order_quantity });
            continue;
        }
        skipped.push({ key: candidateRowKey(row), name: row.rm_name, reason: candidate ? "Anda tidak memiliki izin approve kategori ini" : draftSkipReason(row) });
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
    return useMutation<ResponsePurchaseRmCandidateCorrectionDeleteDTO, ApiClientError, { rmSlug: string; body: RequestPurchaseRmCandidateCorrectionDeleteDTO }>({
        mutationFn: ({ rmSlug, body }) => candidatesService.deleteCandidateCorrection(scope, rmSlug, body),
        onSuccess: invalidate,
    });
}

export function useFormCandidateCorrection(scope: PurchaseOrderCategoryDTO) {
    const invalidate = useInvalidateCandidateWorkOrder();
    return useMutation<ResponsePurchaseRmCandidateCorrectionDTO, ApiClientError, { rmSlug: string; body: RequestPurchaseRmCandidateCorrectionDTO }>({
        mutationFn: ({ rmSlug, body }) => candidatesService.saveCandidateCorrection(scope, rmSlug, body),
        onSuccess: invalidate,
    });
}
