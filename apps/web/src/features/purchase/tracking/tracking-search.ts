import {
    PURCHASE_TRACKING_ACTIVE_STATUS,
    PURCHASE_TRACKING_HISTORY_STATUS,
    QueryPurchaseTrackingSchema,
    type QueryPurchaseTrackingDTO,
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
export function withRawSearch(parsed: QueryPurchaseTrackingDTO, searchStr: string): QueryPurchaseTrackingDTO {
    const raw = rawSearchText(searchStr);
    if (raw === undefined) return parsed;
    const result = shape.search.safeParse(raw);
    return { ...parsed, search: result.success ? result.data : undefined };
}

/** Search after the user picks a tab: the status of the previous tab is cleared and the list returns to page 1. */
export function trackingSearchForTab(current: QueryPurchaseTrackingDTO, tab: QueryPurchaseTrackingDTO["tab"]): QueryPurchaseTrackingDTO {
    return { ...current, tab, status: tab === current.tab ? current.status : undefined, page: 1 };
}
