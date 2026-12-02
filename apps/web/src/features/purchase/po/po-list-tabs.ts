import type { QueryPurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { currentPeriodMonth } from "@erp/shared/lib/period-month";
import type { PurchaseOrderListSearchDTO } from "./po-list.schema";

/**
 * Tabs of the main PO list in purchase flow order: WO need, draft, approval, open, done. UI-only: the tab is
 * derived from the URL search, never stored. User decision 2026-12-02: Kebutuhan WO and Draf are separate tabs.
 */
export const PO_LIST_TABS = [
    { value: "wo", label: "Kebutuhan WO" },
    { value: "draft", label: "Draf" },
    { value: "pending", label: "Menunggu Persetujuan" },
    { value: "open", label: "Terbuka" },
    { value: "received", label: "Selesai" },
    { value: "cancelled", label: "Dibatalkan" },
    { value: "all", label: "Semua" },
] as const;

export type PurchaseOrderListTab = (typeof PO_LIST_TABS)[number]["value"];
export type PurchaseOrderOpenStatus = "ORDERED" | "PARTIALLY_RECEIVED";

type TabSearch = Pick<QueryPurchaseOrderDTO, "status" | "scope">;

/** Which tab a URL opens. Old `status` and `scope` links land on their matching tab; the default is Kebutuhan WO. */
export function purchaseOrderListTab({ status, scope }: TabSearch): PurchaseOrderListTab {
    if (scope === "all") return "all";
    if (scope === "open" || scope === "lifecycle") return "open";
    if (status === "PENDING_APPROVAL") return "pending";
    if (status === "ORDERED" || status === "PARTIALLY_RECEIVED") return "open";
    if (status === "RECEIVED") return "received";
    if (status === "CANCELLED") return "cancelled";
    if (status === "DRAFT" || scope === "draft") return "draft";
    return "wo";
}

/** Document query of a tab (api.md → Status mapping). Kebutuhan WO lists WOs, not PO documents, so it has no key. */
export function purchaseOrderTabQuery(tab: PurchaseOrderListTab): TabSearch {
    switch (tab) {
        case "wo": return {};
        case "draft": return { status: "DRAFT" };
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

/** Document query of the main list: the tab query, the shared category, and the filters. Never carries page, take or WO keys (FD04). */
export function purchaseOrderFeedQuery(search: PurchaseOrderListSearchDTO): Omit<QueryPurchaseOrderDTO, "page" | "take"> {
    const hasPeriod = search.po_month !== undefined && search.po_year !== undefined;
    return {
        ...purchaseOrderTabQuery(purchaseOrderListTab(search)),
        ...(search.category === undefined ? {} : { category: search.category }),
        ...(search.search ? { search: search.search } : {}),
        ...(search.supplier_slug === undefined ? {} : { supplier_slug: search.supplier_slug }),
        ...(search.rm_slug === undefined ? {} : { rm_slug: search.rm_slug }),
        ...(search.payment_status === undefined ? {} : { payment_status: search.payment_status }),
        ...(hasPeriod ? { po_month: search.po_month, po_year: search.po_year } : {}),
        sort_by: search.sort_by ?? "po_date",
        sort_order: search.sort_order ?? "desc",
    };
}

/**
 * The period of the "Kebutuhan dari WO" card. Without a full URL period it is the ERP business month
 * (Asia/Jakarta), the same month the API picks when the query has none.
 */
export function workOrderPeriod(search: PurchaseOrderListSearchDTO, now: Date = new Date()): { month: number; year: number } {
    if (search.wo_month !== undefined && search.wo_year !== undefined) return { month: search.wo_month, year: search.wo_year };
    const [year, month] = currentPeriodMonth(now).split("-").map(Number) as [number, number];
    return { month, year };
}
