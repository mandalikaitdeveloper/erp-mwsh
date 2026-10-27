import { apiFetch } from "@/lib/api";
import {
    ResponsePurchaseReceiptSchema,
    type RequestPurchaseReceiptDTO,
    type ResponsePurchaseReceiptDTO,
} from "@erp/shared/purchase/receipt/receipt.schema";

export const reverse = (
    receiptSlug: string,
    body: RequestPurchaseReceiptDTO,
): Promise<ResponsePurchaseReceiptDTO> =>
    apiFetch<ResponsePurchaseReceiptDTO>(
        `/purchase/po/receipts/${encodeURIComponent(receiptSlug)}/reverse`,
        { method: "POST", json: body },
    ).then((response) => ResponsePurchaseReceiptSchema.parse(response));
