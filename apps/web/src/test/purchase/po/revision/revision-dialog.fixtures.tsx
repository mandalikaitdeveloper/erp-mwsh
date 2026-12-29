import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createStore, Provider } from "jotai";
import type { PurchaseOrderPendingRevisionDTO, ResponsePurchaseOrderRevisionDetailDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import type { PurchaseOrderRevisionTypeDTO } from "@erp/shared/enums";
import { ApiClientError } from "@/lib/api";

/** One revision detail (PU3 T58): a waiting row with three changed fields and the totals before and after. */
export const buildRevisionDetail = (over: Partial<ResponsePurchaseOrderRevisionDetailDTO> & { type?: PurchaseOrderRevisionTypeDTO } = {}): ResponsePurchaseOrderRevisionDetailDTO => ({
    slug: "rev-1",
    type: "AMEND",
    status: "PENDING",
    revision_no: null,
    reason: "Salah input harga",
    requested_by: "budi@example.test",
    requested_by_name: "Budi",
    requested_at: new Date("2026-12-30T02:10:00.000Z"),
    decided_by: null,
    decided_by_name: null,
    decided_at: null,
    close_reason: null,
    child_po: null,
    changes: [
        { group: "HEADER", key: "expected_delivery_date", label: "ETA", line_slug: null, before: "2027-02-01", after: "2027-02-10" },
        { group: "LINE", key: "unit_price", label: "Botol 30 ml · Harga", line_slug: "poi-a", before: 10000, after: 9500 },
        { group: "HEADER", key: "total_amount", label: "Total", line_slug: null, before: 100000000, after: 95000000 },
    ],
    proposed: null,
    split: null,
    viewer_can_decide: true,
    viewer_can_withdraw: true,
    ...over,
});

export const buildPendingRevision = (over: Partial<PurchaseOrderPendingRevisionDTO> = {}): PurchaseOrderPendingRevisionDTO => ({
    slug: "rev-1",
    type: "AMEND",
    reason: "Salah input harga",
    requested_by: "budi@example.test",
    requested_by_name: "Budi",
    requested_at: new Date("2026-12-30T02:10:00.000Z"),
    viewer_can_decide: true,
    viewer_can_withdraw: true,
    ...over,
});

/** A server refusal as `apiFetch` throws it: status, message, and the `{ code, details }` body. */
export const refusal = (status: number, code: string, message = "Ditolak", details?: unknown): ApiClientError =>
    new ApiClientError(status, message, { success: false, code, message, details });

export function wrapper(store = createStore()) {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } } });
    return function Wrapper({ children }: { children: ReactNode }) {
        return <Provider store={store}><QueryClientProvider client={client}>{children}</QueryClientProvider></Provider>;
    };
}
