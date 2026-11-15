import { apiFetch } from "@/lib/api";
import {
    ResponsePurchaseReceiptSchema,
    type RequestPurchaseReceiptDTO,
    type ResponsePurchaseReceiptDTO,
} from "@erp/shared/purchase/receipt/receipt.schema";
import type {
    RequestPurchaseOrderGeneralReceiptDTO,
    RequestPurchaseOrderGeneralReceiptReverseDTO,
} from "@erp/shared/purchase/po/po.schema";

export const reverse = (
    receiptSlug: string,
    body: RequestPurchaseReceiptDTO,
): Promise<ResponsePurchaseReceiptDTO> =>
    apiFetch<ResponsePurchaseReceiptDTO>(
        `/purchase/po/receipts/${encodeURIComponent(receiptSlug)}/reverse`,
        { method: "POST", json: body },
    ).then((response) => ResponsePurchaseReceiptSchema.parse(response));

// IM25: general receipt. The contract has no response schema for these two endpoints, so the
// caller gets nothing back and reads the new state from the refreshed PO detail.
export const receiveGeneral = (
    poSlug: string,
    body: RequestPurchaseOrderGeneralReceiptDTO,
): Promise<void> =>
    apiFetch<unknown>(
        `/purchase/po/${encodeURIComponent(poSlug)}/general-receipts`,
        { method: "POST", json: body },
    ).then(() => undefined);

export const reverseGeneral = (
    poSlug: string,
    receiptSlug: string,
    body: RequestPurchaseOrderGeneralReceiptReverseDTO,
): Promise<void> =>
    apiFetch<unknown>(
        `/purchase/po/${encodeURIComponent(poSlug)}/general-receipts/${encodeURIComponent(receiptSlug)}/reverse`,
        { method: "POST", json: body },
    ).then(() => undefined);
