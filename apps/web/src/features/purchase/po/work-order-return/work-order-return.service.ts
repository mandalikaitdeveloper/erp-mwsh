import {
    ResponsePurchaseOrderWorkOrderReturnSchema,
    type RequestPurchaseOrderWorkOrderReturnDTO,
    type RequestPurchaseOrderWorkOrderReturnPreviewDTO,
    type ResponsePurchaseOrderWorkOrderReturnDTO,
    type ResponsePurchaseOrderWorkOrderReturnPreviewDTO,
} from "@erp/shared/purchase/po/work-order-return/work-order-return.schema";
import { apiFetch } from "@/lib/api";

// transaction-control api.md → Work order return. The write stays on the PO resource that owns the invariant.
const BASE = "/purchase/po";

/** Read-only impact of a return (BR10). A POST because the body holds up to 100 WO ids; it writes nothing. */
export const previewWorkOrderReturn = (slug: string, body: RequestPurchaseOrderWorkOrderReturnPreviewDTO): Promise<ResponsePurchaseOrderWorkOrderReturnPreviewDTO> =>
    apiFetch<ResponsePurchaseOrderWorkOrderReturnPreviewDTO>(`${BASE}/${encodeURIComponent(slug)}/work-order-returns/preview`, { method: "POST", json: body });

// A signed action (S11): the identity guard and the lost-answer error (FS12); an unreadable answer stays uncertain.
export const returnWorkOrders = (slug: string, body: RequestPurchaseOrderWorkOrderReturnDTO, isCurrent?: () => boolean): Promise<ResponsePurchaseOrderWorkOrderReturnDTO> =>
    apiFetch<unknown>(`${BASE}/${encodeURIComponent(slug)}/work-order-returns`, { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true })
        .then((response) => ResponsePurchaseOrderWorkOrderReturnSchema.parse(response));
