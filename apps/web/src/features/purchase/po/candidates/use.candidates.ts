import { useCallback, useEffect, useRef } from "react";
import { skipToken, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { PurchaseOrderCategoryDTO } from "@erp/shared";
import type { ApiClientError } from "@/lib/api";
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
export function useActionBulkApproveWorkOrders(scope: PurchaseOrderCategoryDTO) {
    const invalidate = useInvalidateCandidateWorkOrder();
    return useMutation<ResponsePurchaseRmCandidateBulkApproveDTO, ApiClientError, RequestPurchaseRmCandidateBulkApproveDTO>({
        mutationFn: (body) => candidatesService.approveCandidateWorkOrderBulk(scope, body),
        onSuccess: invalidate,
    });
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
