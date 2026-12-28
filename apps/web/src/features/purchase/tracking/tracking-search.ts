import {
    PURCHASE_TRACKING_HISTORY_STATUS,
    PURCHASE_TRACKING_PO_ACTIVE_STATUS,
    PURCHASE_TRACKING_PO_HISTORY_STATUS,
    QueryPurchaseTrackingDeliverySchema,
    QueryPurchaseTrackingSchema,
    type QueryPurchaseTrackingDeliveryDTO,
    type QueryPurchaseTrackingDTO,
    type QueryPurchaseTrackingProductionItemDTO,
} from "@erp/shared/purchase/tracking/tracking.schema";
import { StockSlugSchema } from "@erp/shared/warehouse/stock/stock-condition.schema";

const shape = QueryPurchaseTrackingSchema.shape;

/** The `status` key of the URL belongs to `Riwayat` only (older links). */
const isHistoryStatus = (status: string): boolean => {
    const allowed: readonly string[] = PURCHASE_TRACKING_HISTORY_STATUS;
    return allowed.includes(status);
};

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

/* ─── S3: PO Tracking tabs `Produksi` and `Riwayat`, and PO Delivery (termin-tracking ui.md → Slice S3) ─────────────────
 * Both routes keep tab, category, status, and search in the URL, and never the page: the lists are infinite (BR28, FD04). */

export const TRACKING_LIST_TABS = ["open", "production", "history"] as const;
export type TrackingListTab = (typeof TRACKING_LIST_TABS)[number];

/**
 * URL search of `/purchase/tracking`. The list parser always sets the tab: no tab and the old tab `active` open
 * `PO Terbuka` (PU4 AC30). A detail link may carry no tab; the back link then decides it by the PO status.
 */
export type TrackingListSearch = {
    tab?: TrackingListTab;
    category?: QueryPurchaseTrackingDTO["category"];
    /** Only the tab `Riwayat` has a status filter. */
    status?: QueryPurchaseTrackingDTO["status"];
    /** Card filter (PU4 BR4): an active status on `PO Terbuka`, `COMPLETED` or `CANCELLED` on `Riwayat`. */
    tracking_status?: QueryPurchaseTrackingDTO["tracking_status"];
    /** Card filter on `PO Terbuka` only. */
    indicator?: QueryPurchaseTrackingDTO["indicator"];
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

/** The tab of a URL: the old tab `active` is `open`. Anything else that is not a tab is absent. */
function tabOf(value: unknown): TrackingListTab | undefined {
    if (value === "active") return "open";
    return TRACKING_LIST_TABS.find((candidate) => candidate === value);
}

const ACTIVE_CARD_STATUS: readonly string[] = PURCHASE_TRACKING_PO_ACTIVE_STATUS;
const HISTORY_CARD_STATUS: readonly string[] = PURCHASE_TRACKING_PO_HISTORY_STATUS;

/** Each filter is kept when valid for its tab and dropped otherwise. An absent tab validates as `open`. The tab stays absent. */
function pickListSearch(record: Record<string, unknown>): TrackingListSearch {
    const picked: TrackingListSearch = {};
    const tab = tabOf(record.tab);
    if (tab !== undefined) picked.tab = tab;
    const effective = tab ?? "open";
    const category = shape.category.safeParse(record.category);
    if (category.success && category.data !== undefined) picked.category = category.data;
    const status = shape.status.safeParse(record.status);
    if (effective === "history" && status.success && status.data !== undefined && isHistoryStatus(status.data)) picked.status = status.data;
    const trackingStatus = shape.tracking_status.safeParse(record.tracking_status);
    const allowedStatus = effective === "open" ? ACTIVE_CARD_STATUS : effective === "history" ? HISTORY_CARD_STATUS : [];
    if (trackingStatus.success && trackingStatus.data !== undefined && allowedStatus.includes(trackingStatus.data)) picked.tracking_status = trackingStatus.data;
    const indicator = shape.indicator.safeParse(record.indicator);
    if (effective === "open" && indicator.success && indicator.data !== undefined) picked.indicator = indicator.data;
    const text = searchTextOf(record.search);
    if (text !== undefined) picked.search = text;
    return picked;
}

/** Each field is kept when valid and dropped otherwise, so a hand-edited link opens the list with defaults, not an error page. */
export function parseTrackingListSearch(search: unknown): TrackingListSearch {
    return { tab: "open", ...pickListSearch(recordOf(search)) };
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

/** Search after the user picks a tab: a tab change clears the card filter and the status; the same tab keeps them (ui.md → List state in URL). */
export function trackingListSearchForTab(current: TrackingListSearch, tab: TrackingListTab): TrackingListSearch {
    if (tab === (current.tab ?? "open")) return { ...current, tab };
    return { tab, ...(current.category ? { category: current.category } : {}), ...(current.search ? { search: current.search } : {}) };
}

/** The `PO Terbuka` feed: the tab `active` of the PO list with the card filter. The status filter belongs to `Riwayat`. */
export function trackingOpenQuery(search: TrackingListSearch): Omit<QueryPurchaseTrackingDTO, "page" | "take"> {
    return {
        tab: "active",
        ...(search.category ? { category: search.category } : {}),
        ...(search.tracking_status ? { tracking_status: search.tracking_status } : {}),
        ...(search.indicator ? { indicator: search.indicator } : {}),
        ...(search.search ? { search: search.search } : {}),
    };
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
        ...(search.tracking_status ? { tracking_status: search.tracking_status } : {}),
        ...(search.search ? { search: search.search } : {}),
    };
}

export function trackingDeliveryQuery(search: TrackingDeliverySearch): Omit<QueryPurchaseTrackingDeliveryDTO, "page" | "take"> {
    return { tab: search.tab, ...(search.category ? { category: search.category } : {}), ...(search.search ? { search: search.search } : {}) };
}

/**
 * Search of the tracking detail route. Links outside this feature (the PO detail, the QC incoming hint) still send the
 * older list search: the tab `active` and a page. The route accepts it and maps it to the S3 list search, so those links
 * keep working and "Kembali ke daftar" opens the tab `Produksi`.
 */
export type TrackingDetailSearch = Omit<TrackingListSearch, "tab"> & {
    tab?: TrackingListTab | "active";
    page?: number;
    take?: number;
};

/** An old link with `from=delivery` (before the PO Delivery detail page) keeps working: the key is dropped and the back link goes to PO Tracking. */
export function parseTrackingDetailSearch(search: unknown): TrackingDetailSearch {
    // The tab stays absent when the link has none: the back link decides it by the PO status. The old tab `active` is `open`.
    return pickListSearch(recordOf(search));
}

/** The list search that the links back to the list use: the detail search without the old tab `active` and without a page. */
export function trackingListSearchOfDetail(search: TrackingDetailSearch): TrackingListSearch {
    return pickListSearch(recordOf(search));
}

/** URL search of `/purchase/delivery/$poSlug`: the delivery list search of the visit, and the item whose shipment form opens. */
export type TrackingDeliveryDetailSearch = TrackingDeliverySearch & {
    /** Slug of the PO item that the `PO Delivery` button of PO Tracking sends. The shipment form opens for it when the user may ship it. */
    item?: string;
};

/** Each field is kept when valid and dropped otherwise, like the list search. The item is a slug, never a path. */
export function parseDeliveryDetailSearch(search: unknown): TrackingDeliveryDetailSearch {
    const record = recordOf(search);
    const picked: TrackingDeliveryDetailSearch = parseDeliverySearch(record);
    const item = StockSlugSchema.safeParse(record.item);
    if (item.success) picked.item = item.data;
    return picked;
}

/** The PO Delivery detail search of a `PO Delivery` button: the item, and the category of the list the user came from. */
export function deliveryDetailSearchForItem(itemSlug: string | undefined, category: TrackingDeliverySearch["category"]): TrackingDeliveryDetailSearch {
    return { tab: "in_transit", ...(category ? { category } : {}), ...(itemSlug ? { item: itemSlug } : {}) };
}
