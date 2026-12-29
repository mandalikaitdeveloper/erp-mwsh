import { queryOptions } from "@tanstack/react-query";
import type { RequestPurchaseOrderWorkOrderReturnPreviewDTO } from "@erp/shared/purchase/po/work-order-return/work-order-return.schema";
import * as workOrderReturnService from "./work-order-return.service";

export const WORK_ORDER_RETURN_KEY = "purchase.po.work-order-return";

export const workOrderReturnKeys = {
    all: [WORK_ORDER_RETURN_KEY] as const,
    preview: (slug: string, body: RequestPurchaseOrderWorkOrderReturnPreviewDTO) => [...workOrderReturnKeys.all, "preview", slug, body] as const,
};

export const workOrderReturnQueries = {
    // A read of the whole input (BR10): the version and the checked WO ids. Another input is another key.
    // staleTime 0: an input that was read before is read again, because the draft changes after any writer.
    preview: (slug: string, body: RequestPurchaseOrderWorkOrderReturnPreviewDTO) =>
        queryOptions({
            queryKey: workOrderReturnKeys.preview(slug, body),
            queryFn: () => workOrderReturnService.previewWorkOrderReturn(slug, body),
            staleTime: 0,
        }),
};
