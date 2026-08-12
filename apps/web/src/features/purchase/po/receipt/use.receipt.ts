import { useCallback } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ApiClientError } from "@/lib/api";
import type {
    RequestPurchaseReceiptDTO,
    ResponsePurchaseReceiptDTO,
} from "@erp/shared/purchase/receipt/receipt.schema";
import { purchasePoKeys } from "../po.queries";
import { forecastRmKeys } from "../../../forecast/rm/rm.queries";
import * as receiptService from "./receipt.service";

const invalidateReceiptAndForecast = async (queryClient: ReturnType<typeof useQueryClient>): Promise<void> => {
    await Promise.all([
        queryClient.invalidateQueries({ queryKey: purchasePoKeys.all, type: "all" }),
        queryClient.invalidateQueries({ queryKey: forecastRmKeys.all, type: "all" }),
    ]);
};

export type CreateReceiptVariables = {
    poSlug: string;
    body: RequestPurchaseReceiptDTO;
};

export type ReverseReceiptVariables = {
    receiptSlug: string;
    body: RequestPurchaseReceiptDTO;
};

/**
 * Receipt/reversal actions. The caller supplies and retains `idempotency_key`;
 * the mutation always forwards the same key so an open-cycle retry is exact.
 */
export function useActionPurchaseReceipt() {
    const queryClient = useQueryClient();
    const invalidate = useCallback(() => invalidateReceiptAndForecast(queryClient), [queryClient]);

    const create = useMutation<ResponsePurchaseReceiptDTO, ApiClientError, CreateReceiptVariables>({
        mutationFn: ({ poSlug, body }) => receiptService.create(poSlug, body),
        onSuccess: () => void invalidate(),
    });
    const reverse = useMutation<ResponsePurchaseReceiptDTO, ApiClientError, ReverseReceiptVariables>({
        mutationFn: ({ receiptSlug, body }) => receiptService.reverse(receiptSlug, body),
        onSuccess: () => void invalidate(),
    });

    return { create, reverse };
}