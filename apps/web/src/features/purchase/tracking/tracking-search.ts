import {
    PURCHASE_TRACKING_ACTIVE_STATUS,
    PURCHASE_TRACKING_HISTORY_STATUS,
    QueryPurchaseTrackingDeliverySchema,
    QueryPurchaseTrackingSchema,
    type QueryPurchaseTrackingDeliveryDTO,
    type QueryPurchaseTrackingDTO,
    type QueryPurchaseTrackingProductionItemDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";

const shape = QueryPurchaseTrackingSchema.shape;

const statusBelongsToTab = (tab: QueryPurchaseTrackingDTO["tab"], status: string): boolean => {
    const allowed: readonly string[] = tab === "active" ? PURCHASE_TRACKING_ACTIVE_STATUS : PURCHASE_TRACKING_HISTORY_STATUS;
    return allowed.includes(status);
};

/**
 * URL search of the list report. Each field is kept when valid and dropped otherwise, so a hand-edited link opens
 * the list with defaults instead of an error page. A status of the other tab is dropped too.
 */
export function parseTrackingSearch(search: unknown): QueryPurchaseTrackingDTO {
    const record: Record<string, unknown> = typeof search === "object" && search !== null ? { ...search } : {};
    const picked: Record<string, unknown> = {};
    for (const key of Object.keys(shape) as (keyof typeof shape)[]) {
        if (record[key] === undefined) continue;
        // The router reads `?search=123` as a number; the search term is text.
        const raw = key === "search" && typeof record[key] === "number" ? String(record[key]) : record[key];
        const result = shape[key].safeParse(raw);
        if (result.success && result.data !== undefined) picked[key] = result.data;
    }
    const tab = picked.tab === "history" ? "history" : "active";
    if (typeof picked.status === "string" && !statusBelongsToTab(tab, picked.status)) delete picked.status;
    return QueryPurchaseTrackingSchema.parse(picked);
}

/**
 * The text of the `search` parameter as it is written in the URL. The router reads a bare `?search=1e3` as the number
 * 1000, and a long number loses digits. Its own links write text as JSON (`"PO-1"` in quotes), which round-trips, so
 * only a link written by hand carries bare text. Returns undefined when the URL has no `search` parameter.
 */
export function rawSearchText(searchStr: string): string | undefined {
    const value = new URLSearchParams(searchStr).get("search");
    if (value === null) return undefined;
    try {
        const parsed: unknown = JSON.parse(value);
        if (typeof parsed === "string") return parsed;
    } catch {
        // Not JSON: the value is bare text.
    }
    return value;
}

/** The parsed search with the user's own search text from the URL, validated by the shared schema. */
export function withRawSearch<T extends { search?: string | undefined }>(parsed: T, searchStr: string): T {
    const raw = rawSearchText(searchStr);
    if (raw === undefined) return parsed;
    const result = shape.search.safeParse(raw);
    return { ...parsed, search: result.success ? result.data : undefined };
}

/** Search after the user picks a tab: the status of the previous tab is cleared and the list returns to page 1. */
export function trackingSearchForTab(current: QueryPurchaseTrackingDTO, tab: QueryPurchaseTrackingDTO["tab"]): QueryPurchaseTrackingDTO {
    return { ...current, tab, status: tab === current.tab ? current.status : undefined, page: 1 };
}

/* ─── S3: PO Tracking tabs `Produksi` and `Riwayat`, and PO Delivery (termin-tracking ui.md → Slice S3) ─────────────────
 * Both routes keep tab, category, status, and search in the URL, and never the page: the lists are infinite (BR28, FD04). */

export const TRACKING_LIST_TABS = ["production", "history"] as const;
export type TrackingListTab = (typeof TRACKING_LIST_TABS)[number];

/** URL search of `/purchase/tracking`. An absent tab means `Produksi` on the list and is decided by the PO status on a detail link. */
export type TrackingListSearch = {
    tab?: TrackingListTab;
    category?: QueryPurchaseTrackingDTO["category"];
    /** Only the tab `Riwayat` has a status filter. */
    status?: QueryPurchaseTrackingDTO["status"];
    search?: string;
};

/** URL search of `/purchase/delivery`. */
export type TrackingDeliverySearch = {
    tab: QueryPurchaseTrackingDeliveryDTO["tab"];
    category?: QueryPurchaseTrackingDeliveryDTO["category"];
    search?: string;
};

const deliveryShape = QueryPurchaseTrackingDeliverySchema.shape;

const recordOf = (search: unknown): Record<string, unknown> => (typeof search === "object" && search !== null ? { ...search } : {});

/** The search text: the router reads `?search=123` as a number, the term is text. Empty, too long, or not text: dropped. */
function searchTextOf(value: unknown): string | undefined {
    const raw = typeof value === "number" ? String(value) : value;
    const result = shape.search.safeParse(raw);
    return result.success ? result.data : undefined;
}

/** Each field is kept when valid and dropped otherwise, so a hand-edited link opens the list with defaults, not an error page. */
export function parseTrackingListSearch(search: unknown): TrackingListSearch {
    const record = recordOf(search);
    const picked: TrackingListSearch = {};
    const tab = TRACKING_LIST_TABS.find((candidate) => candidate === record.tab);
    if (tab !== undefined) picked.tab = tab;
    const category = shape.category.safeParse(record.category);
    if (category.success && category.data !== undefined) picked.category = category.data;
    const status = shape.status.safeParse(record.status);
    if (tab === "history" && status.success && status.data !== undefined && statusBelongsToTab("history", status.data)) picked.status = status.data;
    const text = searchTextOf(record.search);
    if (text !== undefined) picked.search = text;
    return picked;
}

export function parseDeliverySearch(search: unknown): TrackingDeliverySearch {
    const record = recordOf(search);
    const tab = deliveryShape.tab.safeParse(record.tab);
    const picked: TrackingDeliverySearch = { tab: tab.success ? tab.data : "in_transit" };
    const category = deliveryShape.category.safeParse(record.category);
    if (category.success && category.data !== undefined) picked.category = category.data;
    const text = searchTextOf(record.search);
    if (text !== undefined) picked.search = text;
    return picked;
}

/** Search after the user picks a tab: the status belongs to `Riwayat` only. */
export function trackingListSearchForTab(current: TrackingListSearch, tab: TrackingListTab): TrackingListSearch {
    const { status, ...rest } = current;
    return tab === "history" && status !== undefined ? { ...rest, tab, status } : { ...rest, tab };
}

/** The filters of the production feed (no tab, no status: they do not exist there). */
export function trackingProductionQuery(search: TrackingListSearch): Omit<QueryPurchaseTrackingProductionItemDTO, "page" | "take"> {
    return { ...(search.category ? { category: search.category } : {}), ...(search.search ? { search: search.search } : {}) };
}

/** The history feed is the tab `history` of the PO list. */
export function trackingHistoryQuery(search: TrackingListSearch): Omit<QueryPurchaseTrackingDTO, "page" | "take"> {
    return {
        tab: "history",
        ...(search.category ? { category: search.category } : {}),
        ...(search.status ? { status: search.status } : {}),
        ...(search.search ? { search: search.search } : {}),
    };
}

export function trackingDeliveryQuery(search: TrackingDeliverySearch): Omit<QueryPurchaseTrackingDeliveryDTO, "page" | "take"> {
    return { tab: search.tab, ...(search.category ? { category: search.category } : {}), ...(search.search ? { search: search.search } : {}) };
}
