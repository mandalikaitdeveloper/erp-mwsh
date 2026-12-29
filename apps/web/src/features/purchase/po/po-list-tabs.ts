import type { PurchaseOrderListTabDTO, QueryPurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { PurchaseOrderListSearchDTO } from "./po-list.schema";

/**
 * Tabs of the main PO list in purchase flow order: draft, approval, revision, ordered, cancelled (BR2, BR21).
 * UI-only: the tab is derived from the URL search, never stored. The tab "Kebutuhan WO" is removed (BR1).
 */
export const PO_LIST_TABS = [
    { value: "draft", label: "Draft" },
    { value: "waiting_approval", label: "Waiting Approval" },
    { value: "revision", label: "Revision" },
    { value: "ordered", label: "Ordered" },
    { value: "cancelled", label: "Cancelled" },
] as const satisfies readonly { value: PurchaseOrderListTabDTO; label: string }[];

export type PurchaseOrderListTab = (typeof PO_LIST_TABS)[number]["value"];
export type PurchaseOrderOpenStatus = "ORDERED" | "PARTIALLY_RECEIVED";
type OrderedStatus = "ORDERED" | "PARTIALLY_RECEIVED" | "RECEIVED";

type TabSearch = Pick<QueryPurchaseOrderDTO, "tab" | "status" | "scope">;

/**
 * Which tab a URL opens. An explicit `tab` wins. An old `status` or `scope` link lands on its matching tab: `scope=open`,
 * `scope=lifecycle`, `scope=all`, and a status after order open "Ordered". The default is "Draft" (BR2, AC21).
 */
export function purchaseOrderListTab({ tab, status, scope }: TabSearch): PurchaseOrderListTab {
    if (tab !== undefined) return tab;
    if (scope === "all" || scope === "open" || scope === "lifecycle") return "ordered";
    if (status === "PENDING_APPROVAL") return "waiting_approval";
    if (status === "ORDERED" || status === "PARTIALLY_RECEIVED" || status === "RECEIVED") return "ordered";
    if (status === "CANCELLED") return "cancelled";
    return "draft";
}

/** Document query of a tab (api.md → List query). The tab is the only key: the API derives `revision` from the approval decision. */
export function purchaseOrderTabQuery(tab: PurchaseOrderListTab): { tab: PurchaseOrderListTab } {
    return { tab };
}

/** Search patch for a tab change: the old `status` and `scope` keys are cleared so the URL never mixes them with the tab. */
export function purchaseOrderTabPatch(tab: PurchaseOrderListTab): { tab: PurchaseOrderListTab; status: TabSearch["status"]; scope: TabSearch["scope"] } {
    return { ...purchaseOrderTabQuery(tab), status: undefined, scope: undefined };
}

/** The per-item query of Ordered needs one exact open status; the document query uses the tab. */
export function purchaseOrderOpenStatus({ status }: TabSearch): PurchaseOrderOpenStatus {
    return status === "PARTIALLY_RECEIVED" ? "PARTIALLY_RECEIVED" : "ORDERED";
}

function orderedStatusFilter({ status }: TabSearch): OrderedStatus | undefined {
    return status === "ORDERED" || status === "PARTIALLY_RECEIVED" || status === "RECEIVED" ? status : undefined;
}

/**
 * Document query of the main list: the tab, the shared category, and the filters. The status filter only goes with the
 * tab "Ordered" (api.md: any other pair answers 400). It never carries page, take, scope, or a WO key (FD04).
 */
export function purchaseOrderFeedQuery(search: PurchaseOrderListSearchDTO): Omit<QueryPurchaseOrderDTO, "page" | "take"> {
    const hasPeriod = search.po_month !== undefined && search.po_year !== undefined;
    const tab = purchaseOrderListTab(search);
    const status = tab === "ordered" ? orderedStatusFilter(search) : undefined;
    return {
        ...purchaseOrderTabQuery(tab),
        ...(status === undefined ? {} : { status }),
        ...(search.category === undefined ? {} : { category: search.category }),
        ...(search.search ? { search: search.search } : {}),
        ...(search.supplier_slug === undefined ? {} : { supplier_slug: search.supplier_slug }),
        ...(search.item_id === undefined ? {} : { item_id: search.item_id }),
        ...(search.payment_status === undefined ? {} : { payment_status: search.payment_status }),
        ...(hasPeriod ? { po_month: search.po_month, po_year: search.po_year } : {}),
        sort_by: search.sort_by ?? "po_date",
        sort_order: search.sort_order ?? "desc",
    };
}
