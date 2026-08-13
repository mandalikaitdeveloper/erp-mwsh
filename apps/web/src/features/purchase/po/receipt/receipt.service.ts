import { apiFetch } from "@/lib/api";
import {
    ResponsePurchaseReceiptSchema,
    type RequestPurchaseReceiptDTO,
    type ResponsePurchaseReceiptDTO,
} from "@erp/shared/purchase/receipt/receipt.schema";

export const create = (
    poSlug: string,
    body: RequestPurchaseReceiptDTO,
): Promise<ResponsePurchaseReceiptDTO> =>
    apiFetch<ResponsePurchaseReceiptDTO>(
        `/purchase/po/${encodeURIComponent(poSlug)}/receipts`,
        { method: "POST", json: body },
    ).then((response) => ResponsePurchaseReceiptSchema.parse(response));

export const reverse = (
    receiptSlug: string,
    body: RequestPurchaseReceiptDTO,
): Promise<ResponsePurchaseReceiptDTO> =>
    apiFetch<ResponsePurchaseReceiptDTO>(
        `/purchase/po/receipts/${encodeURIComponent(receiptSlug)}/reverse`,
        { method: "POST", json: body },
    ).then((response) => ResponsePurchaseReceiptSchema.parse(response));