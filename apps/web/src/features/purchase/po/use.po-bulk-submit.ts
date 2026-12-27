import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PURCHASE_ORDER_ERROR_CODE } from "@erp/shared/purchase/po/po.schema";
import type { RequestPurchaseOrderBulkSubmitDTO, ResponsePurchaseOrderBulkSubmitDTO } from "@erp/shared/purchase/po/po-draft.schema";
import { apiErrorCode, type ApiClientError } from "@/lib/api";
import * as poService from "./po.service";
import { invalidatePurchaseAndForecast, useDecisionIdempotencyKey } from "./use.po";

/**
 * "Ajukan Persetujuan" for the selected drafts of the list (BR12). One idempotency key per dialog open (FS10): a retry
 * of the same selection reuses it; a changed selection, a success, a 409 `IDEMPOTENCY_CONFLICT`, or a new open gets a
 * new key. A result with failed drafts is still a 200: the dialog lists each draft with its outcome and cause.
 */
export function useActionBulkSubmitPurchaseOrders(open: boolean) {
    const queryClient = useQueryClient();
    const { keyFor, reset } = useDecisionIdempotencyKey(open);

    return useMutation<ResponsePurchaseOrderBulkSubmitDTO, ApiClientError, Omit<RequestPurchaseOrderBulkSubmitDTO, "idempotency_key">>({
        mutationFn: (body) => poService.bulkSubmit({ ...body, idempotency_key: keyFor(JSON.stringify(body)) }),
        onSuccess: () => {
            reset();
            void invalidatePurchaseAndForecast(queryClient);
        },
        onError: (error) => {
            // The server stored this key for another body; the next run must be a new request.
            if (error.status === 409 && apiErrorCode(error) === PURCHASE_ORDER_ERROR_CODE.IDEMPOTENCY_CONFLICT) reset();
        },
    });
}
