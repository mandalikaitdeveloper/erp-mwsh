import type { QueryPurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { QueryPurchaseReadyWorkOrderDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";

/** Tabs of the main PO list in design order. UI-only: the tab is derived from the URL search, never stored. */
export const PO_LIST_TABS = [
    { value: "draft-wo", label: "Draf & WO" },
    { value: "pending", label: "Menunggu Persetujuan" },
    { value: "open", label: "Terbuka" },
    { value: "received", label: "Selesai" },
    { value: "cancelled", label: "Dibatalkan" },
    { value: "all", label: "Semua" },
] as const;

export type PurchaseOrderListTab = (typeof PO_LIST_TABS)[number]["value"];
export type PurchaseOrderOpenStatus = "ORDERED" | "PARTIALLY_RECEIVED";

type TabSearch = Pick<QueryPurchaseOrderDTO, "status" | "scope">;

/** Which tab a URL opens. Old `status` and `scope` links land on their matching tab; the default is Draf & WO. */
export function purchaseOrderListTab({ status, scope }: TabSearch): PurchaseOrderListTab {
    if (scope === "all") return "all";
    if (scope === "open" || scope === "lifecycle") return "open";
    if (status === "PENDING_APPROVAL") return "pending";
    if (status === "ORDERED" || status === "PARTIALLY_RECEIVED") return "open";
    if (status === "RECEIVED") return "received";
    if (status === "CANCELLED") return "cancelled";
    return "draft-wo";
}

/** Document query of a tab (api.md → Status mapping). */
export function purchaseOrderTabQuery(tab: PurchaseOrderListTab): TabSearch {
    switch (tab) {
        case "draft-wo": return { status: "DRAFT" };
        case "pending": return { status: "PENDING_APPROVAL" };
        case "open": return { scope: "open" };
        case "received": return { status: "RECEIVED" };
        case "cancelled": return { status: "CANCELLED" };
        case "all": return { scope: "all" };
    }
}

/** Search patch for a tab change: the key of the other query form is cleared so the URL never mixes them. */
export function purchaseOrderTabPatch(tab: PurchaseOrderListTab): { status: TabSearch["status"]; scope: TabSearch["scope"] } {
    const query = purchaseOrderTabQuery(tab);
    return { status: query.status, scope: query.scope };
}

/** The per-item query of Terbuka needs one exact lifecycle status; the document query uses the open scope. */
export function purchaseOrderOpenStatus({ status }: TabSearch): PurchaseOrderOpenStatus {
    return status === "PARTIALLY_RECEIVED" ? "PARTIALLY_RECEIVED" : "ORDERED";
}

export type PurchaseOrderListSearch = Pick<QueryPurchaseOrderDTO, "category" | "search"> & {
    wo_search?: string | undefined;
    wo_month?: number | undefined;
    wo_year?: number | undefined;
    wo_page?: number | undefined;
};

const READY_WORK_ORDER_PAGE_SIZE = 25;

/** The WO section shares the list category and keeps its own search, period and page (AC29, AC30). */
export function readyWorkOrderQuery(search: PurchaseOrderListSearch): QueryPurchaseReadyWorkOrderDTO {
    return {
        ...(search.category === undefined ? {} : { category: search.category }),
        ...(search.wo_search === undefined ? {} : { search: search.wo_search }),
        ...(search.wo_month === undefined || search.wo_year === undefined ? {} : { month: search.wo_month, year: search.wo_year }),
        page: search.wo_page ?? 1,
        take: READY_WORK_ORDER_PAGE_SIZE,
    };
}
