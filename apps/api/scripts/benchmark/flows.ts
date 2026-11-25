/**
 * The four measured flows of the large-data benchmark (ADR 0014 §5, BR9). Each case is one request
 * shape. A case builds its own requests; a posting always gets a new UUID key (S11). Only the replay
 * flow reuses a key.
 */
export const TAKE = 20;
/** The deepest activity log page inside the list window: 500 × 20 = 10,000 (BR4, ADR 0013). */
export const DEEPEST_ACTIVITY_PAGE = 500;

export type FlowId = "activity-log" | "stock-write" | "fg-stock-read" | "idempotency-replay";

export type PlannedRequest = {
    method: "GET" | "POST";
    path: string;
    body?: Record<string, unknown>;
};

export type FlowCase = {
    flow: FlowId;
    /** `<flow-prefix>:<case>`; the report and the tests address a case by this id. */
    id: string;
    title: string;
    kind: "read" | "write";
    /** Request number `index`; the index never repeats inside one case. */
    request(index: number): PlannedRequest;
    /** Sent once before the case runs, outside the timing (the replay flow posts its first request here). */
    setup?: PlannedRequest;
};

export type CaseContext = {
    fg_count: number;
    hot: { fg_slug: string; location_slug: string };
    current_month: string;
};

const ADJUST_PATH = "/api/app/inventory/fg/stock/adjust";

function adjust(fgSlug: string, locationSlug: string, key: string, reason: string): PlannedRequest {
    return {
        method: "POST", path: ADJUST_PATH,
        body: { fg_slug: fgSlug, location_slug: locationSlug, mode: "IN", qty: 1, reason, idempotency_key: key },
    };
}

const list = (path: string, query: Record<string, string | number>): PlannedRequest => ({
    method: "GET", path: `${path}?${new URLSearchParams(Object.entries(query).map(([k, v]) => [k, String(v)]))}`,
});

/** The item slug of the distinct-items posting `index`. Item 0 is the hot item, so it stays out of this range. */
function distinctSlug(index: number, fgCount: number): string {
    const slot = fgCount > 1 ? 1 + (index % (fgCount - 1)) : 0;
    return `bench-fg-${String(slot).padStart(4, "0")}`;
}

export function buildCases(context: CaseContext): FlowCase[] {
    const activity = "/api/app/activity-logs";
    const stock = "/api/app/inventory/fg/stock";
    const lastFgPage = Math.ceil(context.fg_count / TAKE);
    const month = { period_month: context.current_month };
    const replayKey = crypto.randomUUID();
    const replayRequest = adjust(context.hot.fg_slug, context.hot.location_slug, replayKey, "bench replay");
    return [
        { flow: "activity-log", id: "activity-log:page-1", title: "Activity log, page 1", kind: "read", request: () => list(activity, { take: TAKE, page: 1 }) },
        { flow: "activity-log", id: "activity-log:page-500", title: `Activity log, page ${DEEPEST_ACTIVITY_PAGE} (deepest in the window)`, kind: "read", request: () => list(activity, { take: TAKE, page: DEEPEST_ACTIVITY_PAGE }) },
        { flow: "activity-log", id: "activity-log:search-description", title: "Activity log, search in description", kind: "read", request: () => list(activity, { take: TAKE, page: 1, search: "invoice" }) },
        { flow: "activity-log", id: "activity-log:search-email", title: "Activity log, search in email", kind: "read", request: () => list(activity, { take: TAKE, page: 1, email: "account-0010@" }) },
        {
            flow: "stock-write", id: "stock-write:hot-item", title: "Stock posting, parallel on one hot item", kind: "write",
            request: () => adjust(context.hot.fg_slug, context.hot.location_slug, crypto.randomUUID(), "bench hot item"),
        },
        {
            flow: "stock-write", id: "stock-write:distinct-items", title: "Stock posting, distinct items", kind: "write",
            request: (index) => adjust(distinctSlug(index, context.fg_count), context.hot.location_slug, crypto.randomUUID(), "bench distinct items"),
        },
        { flow: "fg-stock-read", id: "fg-stock:list-page-1", title: "FG stock list, page 1", kind: "read", request: () => list(stock, { take: TAKE, page: 1, ...month }) },
        { flow: "fg-stock-read", id: "fg-stock:list-last", title: `FG stock list, page ${lastFgPage} (last non-empty)`, kind: "read", request: () => list(stock, { take: TAKE, page: lastFgPage, ...month }) },
        { flow: "fg-stock-read", id: "fg-stock:summary-page-1", title: "FG stock summary, page 1", kind: "read", request: () => list(`${stock}/summary`, { take: TAKE, page: 1, ...month }) },
        { flow: "fg-stock-read", id: "fg-stock:summary-last", title: `FG stock summary, page ${lastFgPage} (last non-empty)`, kind: "read", request: () => list(`${stock}/summary`, { take: TAKE, page: lastFgPage, ...month }) },
        {
            flow: "idempotency-replay", id: "idempotency-replay:replay", title: "Idempotency replay lookup", kind: "write",
            setup: replayRequest, request: () => replayRequest,
        },
    ];
}
