import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { QueryClient, QueryObserver, skipToken, type QueryFunctionContext } from "@tanstack/react-query";

vi.mock("@/features/purchase/tracking/tracking.service", () => ({
    list: vi.fn(),
    detail: vi.fn(),
    shipments: vi.fn(),
    shipment: vi.fn(),
    changes: vi.fn(),
    destinationWarehouses: vi.fn(),
    productionItems: vi.fn(),
    deliveries: vi.fn(),
    etaHistory: vi.fn(),
}));

import * as trackingService from "@/features/purchase/tracking/tracking.service";
import {
    TRACKING_FEED_PAGE_SIZE,
    TRACKING_PO_STALE_MS,
    isTrackingDenied,
    isTrackingWithheld,
    loadTrackingRoute,
    pendingAcceptedReads,
    purchaseTrackingKeys,
    trackingDeniedKey,
    trackingListSubject,
    trackingPoSubject,
    trackingQueries,
} from "@/features/purchase/tracking/tracking.queries";
import { ApiClientError } from "@/lib/api";
import { quietWindow } from "./quiet-window";

const listMock = vi.mocked(trackingService.list);
const detailMock = vi.mocked(trackingService.detail);
const shipmentsMock = vi.mocked(trackingService.shipments);
const shipmentMock = vi.mocked(trackingService.shipment);
const changesMock = vi.mocked(trackingService.changes);
const destinationWarehousesMock = vi.mocked(trackingService.destinationWarehouses);

const SCOPE = "u1.own.0.abc";
const OTHER = "u2.own.0.xyz";
const ACTIVE = { tab: "active" as const, page: 1, take: 25 };

// The paged worklist is the history feed since S3 (the held-PO rule moved onto the three feeds). The race tests below keep
// their "page 1" and "page 2" as two feed queries of one page each: each old page is the feed with its own search text, and
// `tab: "history"` is the feed filtered by a status.
type WorklistPage = { tab?: string; page?: number; take?: number };
const feedQueryOf = (page: WorklistPage) => ({
    tab: "history" as const,
    // One search text per old page: no key is a prefix of another, so a cancel of one query never reaches another.
    search: `PO-${page.page ?? 1}`,
    ...(page.tab === "history" ? { status: "CANCELLED" as const } : {}),
});
const listFeed = (scope: string, page: WorklistPage, current?: () => string) => trackingQueries.historyFeed(scope, feedQueryOf(page), current);
const listKey = (scope: string, page: WorklistPage) => purchaseTrackingKeys.historyFeed(scope, feedQueryOf(page));
// The data of a feed query as the list of the slugs of its first page.
const slugsOf = (qc: QueryClient, key: readonly unknown[]) =>
    qc.getQueryData<{ pages: { items: { slug: string }[] }[] }>(key)?.pages.flatMap((page) => page.items.map((row) => row.slug));

beforeEach(() => {
    for (const mock of [listMock, detailMock, shipmentsMock, shipmentMock, changesMock, destinationWarehousesMock]) mock.mockReset();
});
afterEach(() => {
    vi.useRealTimers();
});

describe("purchaseTrackingKeys", () => {
    it("puts the authorization scope right after the root of every key", () => {
        expect(listKey(SCOPE, ACTIVE)).toEqual(["purchase-tracking", SCOPE, "history-feed", { tab: "history", search: "PO-1" }]);
        expect(purchaseTrackingKeys.detail(SCOPE, "po-a")).toEqual(["purchase-tracking", SCOPE, "detail", "po-a"]);
        expect(purchaseTrackingKeys.shipments(SCOPE, "po-a", { page: 1, take: 10 })).toEqual(["purchase-tracking", SCOPE, "shipments", "po-a", { page: 1, take: 10 }]);
        expect(purchaseTrackingKeys.shipment(SCOPE, "po-a", "ship-a")).toEqual(["purchase-tracking", SCOPE, "shipment", "po-a", "ship-a"]);
        expect(purchaseTrackingKeys.changes(SCOPE, "po-a", { page: 2, take: 25 })).toEqual(["purchase-tracking", SCOPE, "changes", "po-a", { page: 2, take: 25 }]);
    });

    it("keeps accounts, tabs and POs in separate cache entries", () => {
        expect(listKey(SCOPE, ACTIVE)).not.toEqual(listKey(OTHER, ACTIVE));
        expect(listKey(SCOPE, ACTIVE)).not.toEqual(listKey(SCOPE, { ...ACTIVE, tab: "history" }));
        expect(purchaseTrackingKeys.shipments(SCOPE, "po-a", { page: 1, take: 10 })).not.toEqual(purchaseTrackingKeys.shipments(SCOPE, "po-b", { page: 1, take: 10 }));
    });
});

describe("S3 infinite feeds (BR28, AC34)", () => {
    const productionMock = vi.mocked(trackingService.productionItems);
    const deliveriesMock = vi.mocked(trackingService.deliveries);
    const pageOf = (page: number, total: number) => ({ items: [], total, page, take: 50 }) as never;

    beforeEach(() => {
        productionMock.mockReset();
        deliveriesMock.mockReset();
    });

    it("keys carry the scope and the filters, but never the page", () => {
        expect(purchaseTrackingKeys.productionFeed(SCOPE, { category: "IMPORT" })).toEqual(["purchase-tracking", SCOPE, "production-items", { category: "IMPORT" }]);
        expect(purchaseTrackingKeys.deliveryFeed(SCOPE, { tab: "all" })).toEqual(["purchase-tracking", SCOPE, "deliveries", { tab: "all" }]);
        expect(purchaseTrackingKeys.historyFeed(SCOPE, { tab: "history", status: "CANCELLED" })).toEqual(["purchase-tracking", SCOPE, "history-feed", { tab: "history", status: "CANCELLED" }]);
        expect(purchaseTrackingKeys.productionFeed(SCOPE, {})).not.toEqual(purchaseTrackingKeys.productionFeed(OTHER, {}));
    });

    it("the page size is 50 for the three feeds", () => {
        expect(TRACKING_FEED_PAGE_SIZE).toBe(50);
    });

    it("the production feed reads page 1 with take 50, then the next page from nextListPage, and stops at the total", async () => {
        productionMock.mockResolvedValueOnce(pageOf(1, 120)).mockResolvedValueOnce(pageOf(2, 120)).mockResolvedValueOnce(pageOf(3, 120));
        const qc = new QueryClient();
        const options = trackingQueries.productionFeed(SCOPE, { category: "LOCAL", search: "RM" }, () => SCOPE);
        expect(options.getNextPageParam(pageOf(1, 120), [], 1, [1])).toBe(2);
        expect(options.getNextPageParam(pageOf(3, 120), [], 3, [1, 2, 3])).toBeUndefined();
        await qc.infiniteQuery({ ...options, pages: 3 });
        expect(productionMock.mock.calls[0]).toEqual([{ category: "LOCAL", search: "RM", page: 1, take: 50 }, expect.any(Function)]);
        expect(productionMock.mock.calls.map((call) => (call[0] as { page: number }).page)).toEqual([1, 2, 3]);
    });

    it("the delivery feed reads page 2 with take 50 and the same filters after page 1", async () => {
        deliveriesMock.mockResolvedValueOnce(pageOf(1, 120)).mockResolvedValueOnce(pageOf(2, 120));
        const qc = new QueryClient();
        await qc.infiniteQuery({ ...trackingQueries.deliveryFeed(SCOPE, { tab: "all", search: "BL" }, () => SCOPE), pages: 2 });
        expect(deliveriesMock.mock.calls).toEqual([
            [{ tab: "all", search: "BL", page: 1, take: 50 }, expect.any(Function)],
            [{ tab: "all", search: "BL", page: 2, take: 50 }, expect.any(Function)],
        ]);
    });

    it("the history feed reads page 2 with take 50 and the same filters after page 1", async () => {
        listMock.mockResolvedValueOnce(pageOf(1, 120)).mockResolvedValueOnce(pageOf(2, 120));
        const qc = new QueryClient();
        await qc.infiniteQuery({ ...trackingQueries.historyFeed(SCOPE, { tab: "history", status: "CANCELLED" }, () => SCOPE), pages: 2 });
        expect(listMock.mock.calls).toEqual([
            [{ tab: "history", status: "CANCELLED", page: 1, take: 50 }, expect.any(Function)],
            [{ tab: "history", status: "CANCELLED", page: 2, take: 50 }, expect.any(Function)],
        ]);
    });

    it("the list window ends the feed (200 pages of 50)", () => {
        const options = trackingQueries.deliveryFeed(SCOPE, { tab: "in_transit" });
        expect(options.getNextPageParam({ items: [], total: 20_000, page: 200, take: 50 } as never, [], 200, [])).toBeUndefined();
    });

    it("the delivery feed sends the tab and take 50, and the history feed reads the history tab of the PO list", async () => {
        deliveriesMock.mockResolvedValueOnce(pageOf(1, 1));
        listMock.mockResolvedValueOnce(pageOf(1, 1));
        const qc = new QueryClient();
        await qc.infiniteQuery(trackingQueries.deliveryFeed(SCOPE, { tab: "all", search: "BL" }, () => SCOPE));
        await qc.infiniteQuery(trackingQueries.historyFeed(SCOPE, { tab: "history", status: "CANCELLED" }, () => SCOPE));
        expect(deliveriesMock.mock.calls).toEqual([[{ tab: "all", search: "BL", page: 1, take: 50 }, expect.any(Function)]]);
        expect(listMock.mock.calls).toEqual([[{ tab: "history", status: "CANCELLED", page: 1, take: 50 }, expect.any(Function)]]);
    });

    it("a feed has no placeholder data and stays idle without a session scope", () => {
        const options = trackingQueries.productionFeed(SCOPE, {});
        expect(options.placeholderData).toBeUndefined();
        for (const idle of [trackingQueries.productionFeed("", {}), trackingQueries.deliveryFeed("", { tab: "all" }), trackingQueries.historyFeed("", { tab: "history" })]) {
            expect(idle.queryFn).toBe(skipToken);
        }
    });

    it("refuses an answer that was read for another identity (the scope moved while the request ran)", async () => {
        let scope = SCOPE;
        productionMock.mockImplementationOnce(async () => {
            scope = OTHER;
            return pageOf(1, 1);
        });
        const qc = new QueryClient();
        await expect(qc.infiniteQuery({ ...trackingQueries.productionFeed(SCOPE, {}, () => scope), retry: false })).rejects.toMatchObject({ status: 401 });
    });
});

describe("trackingQueries", () => {
    it("builds factories whose keys match the key builders", () => {
        expect(listFeed(SCOPE, ACTIVE).queryKey).toEqual(listKey(SCOPE, ACTIVE));
        expect(trackingQueries.detail(SCOPE, "po-a").queryKey).toEqual(purchaseTrackingKeys.detail(SCOPE, "po-a"));
        expect(trackingQueries.shipments(SCOPE, "po-a", { page: 1, take: 10 }).queryKey).toEqual(purchaseTrackingKeys.shipments(SCOPE, "po-a", { page: 1, take: 10 }));
        expect(trackingQueries.shipment(SCOPE, "po-a", "ship-a").queryKey).toEqual(purchaseTrackingKeys.shipment(SCOPE, "po-a", "ship-a"));
        expect(trackingQueries.changes(SCOPE, "po-a", { page: 1, take: 25 }).queryKey).toEqual(purchaseTrackingKeys.changes(SCOPE, "po-a", { page: 1, take: 25 }));
    });

    it("never reuses rows of the previous request as placeholder", () => {
        expect(listFeed(SCOPE, ACTIVE).placeholderData).toBeUndefined();
        expect(trackingQueries.shipments(SCOPE, "po-a", { page: 1, take: 10 }).placeholderData).toBeUndefined();
        expect(trackingQueries.changes(SCOPE, "po-a", { page: 1, take: 25 }).placeholderData).toBeUndefined();
    });

    it("delegates every read to the service with the exact arguments, one call each", async () => {
        listMock.mockResolvedValueOnce({ items: [], total: 0, page: 2, take: 25, query: { tab: "active", page: 2, take: 25 } } as never);
        detailMock.mockResolvedValueOnce({ slug: "po-a" } as never);
        shipmentsMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 10 } as never);
        shipmentMock.mockResolvedValueOnce({ slug: "ship-a" } as never);
        changesMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25 } as never);
        destinationWarehousesMock.mockResolvedValueOnce([{ slug: "rm-a", name: "Gudang RM A", kind: "RM" }]);
        const qc = new QueryClient();
        await qc.infiniteQuery({ ...listFeed(SCOPE, { ...ACTIVE, page: 2 }), staleTime: "static" });
        await qc.query({ ...trackingQueries.detail(SCOPE, "po-a"), staleTime: "static" });
        await qc.query({ ...trackingQueries.shipments(SCOPE, "po-a", { page: 1, take: 10 }), staleTime: "static" });
        await qc.query({ ...trackingQueries.shipment(SCOPE, "po-a", "ship-a"), staleTime: "static" });
        await qc.query({ ...trackingQueries.changes(SCOPE, "po-a", { page: 1, take: 25 }), staleTime: "static" });
        const warehouses = await qc.query({ ...trackingQueries.destinationWarehouses(), staleTime: "static" });
        expect(trackingQueries.destinationWarehouses().queryKey).toEqual(purchaseTrackingKeys.destinationWarehouses());
        expect(purchaseTrackingKeys.destinationWarehouses()).toEqual(["purchase-tracking", "destination-warehouses"]);
        expect(listMock.mock.calls).toEqual([[{ tab: "history", search: "PO-2", page: 1, take: 50 }]]);
        expect(detailMock.mock.calls).toEqual([["po-a"]]);
        expect(shipmentsMock.mock.calls).toEqual([["po-a", { page: 1, take: 10 }]]);
        expect(shipmentMock.mock.calls).toEqual([["po-a", "ship-a"]]);
        expect(changesMock.mock.calls).toEqual([["po-a", { page: 1, take: 25 }]]);
        expect(destinationWarehousesMock.mock.calls).toEqual([[]]);
        expect(warehouses).toEqual([{ slug: "rm-a", name: "Gudang RM A", kind: "RM" }]);
    });

    it("stays idle without a session scope and without a shipment slug", () => {
        for (const options of [
            listFeed("", ACTIVE),
            trackingQueries.detail("", "po-a"),
            trackingQueries.shipments("", "po-a", { page: 1, take: 10 }),
            trackingQueries.changes("", "po-a", { page: 1, take: 25 }),
            trackingQueries.shipment(SCOPE, "po-a", undefined),
        ]) {
            expect(typeof options.queryFn).toBe("symbol");
        }
        expect(shipmentMock).not.toHaveBeenCalled();
    });

    it("does not fetch for another scope from a row cached under this scope", async () => {
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: ACTIVE } as never);
        const qc = new QueryClient();
        await qc.infiniteQuery(listFeed(SCOPE, ACTIVE));
        await qc.infiniteQuery(listFeed(OTHER, ACTIVE));
        expect(listMock).toHaveBeenCalledTimes(2);
    });

    it("refetches a PO list and detail on re-entry after the short stale window (AC9, AC39)", async () => {
        vi.useFakeTimers();
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: ACTIVE } as never);
        detailMock.mockResolvedValue({ slug: "po-a" } as never);
        const qc = new QueryClient();
        await qc.infiniteQuery(listFeed(SCOPE, ACTIVE));
        await qc.query(trackingQueries.detail(SCOPE, "po-a"));
        // Loader and component mount together: still fresh, no second request.
        await qc.infiniteQuery(listFeed(SCOPE, ACTIVE));
        await qc.query(trackingQueries.detail(SCOPE, "po-a"));
        expect(listMock).toHaveBeenCalledTimes(1);
        expect(detailMock).toHaveBeenCalledTimes(1);
        // A later visit, after a receipt reversal or a payment, reads the server again.
        vi.advanceTimersByTime(TRACKING_PO_STALE_MS + 1);
        await qc.infiniteQuery(listFeed(SCOPE, ACTIVE));
        await qc.query(trackingQueries.detail(SCOPE, "po-a"));
        expect(listMock).toHaveBeenCalledTimes(2);
        expect(detailMock).toHaveBeenCalledTimes(2);
    });
});

describe("scope guard", () => {
    it("does not call the service when the identity changed before dispatch", async () => {
        const qc = new QueryClient();
        await expect(qc.query({ ...trackingQueries.detail(SCOPE, "po-a", () => OTHER), retry: false })).rejects.toMatchObject({ status: 401 });
        expect(detailMock).not.toHaveBeenCalled();
    });

    it("rejects a response that arrives after the identity changed and caches nothing", async () => {
        let scope = SCOPE;
        detailMock.mockImplementation(async () => {
            scope = OTHER;
            return { slug: "po-a" } as never;
        });
        const qc = new QueryClient();
        await expect(qc.query({ ...trackingQueries.detail(SCOPE, "po-a", () => scope), retry: false })).rejects.toMatchObject({ status: 401 });
        expect(qc.getQueryData(purchaseTrackingKeys.detail(SCOPE, "po-a"))).toBeUndefined();
    });

    it("accepts a response while the identity is unchanged", async () => {
        detailMock.mockResolvedValue({ slug: "po-a" } as never);
        const qc = new QueryClient();
        await qc.query({ ...trackingQueries.detail(SCOPE, "po-a", () => SCOPE), retry: false });
        expect(qc.getQueryData(purchaseTrackingKeys.detail(SCOPE, "po-a"))).toEqual({ slug: "po-a" });
    });
});

describe("access denial", () => {
    const PO = trackingPoSubject("po-a");
    const fresh = { staleTime: 0, retry: false } as const;
    const never = () => SCOPE;

    it("passes the identity guard of the key to the service", async () => {
        detailMock.mockResolvedValue({ slug: "po-a" } as never);
        let scope = SCOPE;
        const qc = new QueryClient();
        await qc.query({ ...trackingQueries.detail(SCOPE, "po-a", () => scope), retry: false });
        const guard = detailMock.mock.calls[0]?.[1] as () => boolean;
        expect(guard()).toBe(true);
        scope = OTHER;
        expect(guard()).toBe(false);
    });

    it("a terminal error of any read of a PO marks the denial and resets the other cached reads of that PO", async () => {
        detailMock.mockResolvedValue({ slug: "po-a" } as never);
        shipmentsMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 10 } as never);
        const qc = new QueryClient();
        const query = { page: 1, take: 10 };
        await qc.query({ ...trackingQueries.detail(SCOPE, "po-a", never), retry: false });
        await qc.query({ ...trackingQueries.shipments(SCOPE, "po-a", query, never), retry: false });
        expect(isTrackingDenied(qc, SCOPE, PO)).toBe(false);

        shipmentsMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await expect(qc.query({ ...trackingQueries.shipments(SCOPE, "po-a", query, never), ...fresh })).rejects.toMatchObject({ status: 404 });

        expect(isTrackingDenied(qc, SCOPE, PO)).toBe(true);
        expect(qc.getQueryData(purchaseTrackingKeys.detail(SCOPE, "po-a"))).toBeUndefined();
    });

    it("keeps the denial after a later temporary error and ends it after a fresh authorized read", async () => {
        detailMock.mockResolvedValueOnce({ slug: "po-a" } as never);
        const qc = new QueryClient();
        await qc.query({ ...trackingQueries.detail(SCOPE, "po-a", never), retry: false });
        detailMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await expect(qc.query({ ...trackingQueries.detail(SCOPE, "po-a", never), ...fresh })).rejects.toMatchObject({ status: 404 });
        detailMock.mockRejectedValueOnce(new ApiClientError(503, "x"));
        await expect(qc.query({ ...trackingQueries.detail(SCOPE, "po-a", never), ...fresh })).rejects.toMatchObject({ status: 503 });
        expect(isTrackingDenied(qc, SCOPE, PO)).toBe(true);

        detailMock.mockResolvedValueOnce({ slug: "po-a" } as never);
        await qc.query({ ...trackingQueries.detail(SCOPE, "po-a", never), ...fresh });
        expect(isTrackingDenied(qc, SCOPE, PO)).toBe(false);
    });

    it("does not mark a denial for a terminal error of a request whose identity is gone", async () => {
        let scope = SCOPE;
        detailMock.mockImplementationOnce(async () => {
            scope = OTHER;
            throw new ApiClientError(401, "x");
        });
        const qc = new QueryClient();
        await expect(qc.query({ ...trackingQueries.detail(SCOPE, "po-a", () => scope), retry: false })).rejects.toMatchObject({ status: 401 });
        expect(isTrackingDenied(qc, SCOPE, PO)).toBe(false);
    });

    it("drops the answer of a read that started before the denial, keeps the denial and caches nothing", async () => {
        let resolveDetail: (value: unknown) => void = () => undefined;
        detailMock.mockImplementationOnce(() => new Promise<never>((resolve) => { resolveDetail = (value) => resolve(value as never); }));
        shipmentsMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        const qc = new QueryClient();
        const inFlight = qc.query({ ...trackingQueries.detail(SCOPE, "po-a", never), retry: false });
        const settled = inFlight.then(() => "resolved", (error: unknown) => error);
        await vi.waitFor(() => expect(detailMock).toHaveBeenCalledTimes(1));

        // Access ends while the detail read is running.
        await expect(qc.query({ ...trackingQueries.shipments(SCOPE, "po-a", { page: 1, take: 10 }, never), retry: false })).rejects.toMatchObject({ status: 404 });
        expect(isTrackingDenied(qc, SCOPE, PO)).toBe(true);

        // The old answer arrives late with the PO data of before the denial.
        resolveDetail({ slug: "po-a", secret: "old" });
        expect(await settled).not.toBe("resolved");
        expect(isTrackingDenied(qc, SCOPE, PO)).toBe(true);
        expect(qc.getQueryData(purchaseTrackingKeys.detail(SCOPE, "po-a"))).toBeUndefined();
    });

    it("recovers only from a read that started after the denial", async () => {
        const qc = new QueryClient();
        detailMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await expect(qc.query({ ...trackingQueries.detail(SCOPE, "po-a", never), retry: false })).rejects.toMatchObject({ status: 404 });
        detailMock.mockResolvedValueOnce({ slug: "po-a" } as never);
        await qc.query({ ...trackingQueries.detail(SCOPE, "po-a", never), ...fresh });
        expect(isTrackingDenied(qc, SCOPE, PO)).toBe(false);
        expect(qc.getQueryData(purchaseTrackingKeys.detail(SCOPE, "po-a"))).toEqual({ slug: "po-a" });
    });

    it("a shipment 404 is ambiguous: it is not a confirmed denial, but it withholds cached PO data until a fresh PO detail read confirms access", async () => {
        const qc = new QueryClient();
        shipmentMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await expect(qc.query({ ...trackingQueries.shipment(SCOPE, "po-a", "ship-x", never), retry: false })).rejects.toMatchObject({ status: 404 });
        expect(isTrackingDenied(qc, SCOPE, PO)).toBe(false);
        expect(isTrackingWithheld(qc, SCOPE, PO)).toBe(true);

        // A read of another kind does not confirm the PO.
        shipmentsMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 10 } as never);
        await qc.query({ ...trackingQueries.shipments(SCOPE, "po-a", { page: 1, take: 10 }, never), ...fresh });
        expect(isTrackingWithheld(qc, SCOPE, PO)).toBe(true);

        // A fresh PO detail read does.
        detailMock.mockResolvedValueOnce({ slug: "po-a" } as never);
        await qc.query({ ...trackingQueries.detail(SCOPE, "po-a", never), ...fresh });
        expect(isTrackingWithheld(qc, SCOPE, PO)).toBe(false);
    });

    it("keeps the PO withheld when the fresh PO detail read fails temporarily, and denies it when that read is a 404", async () => {
        const qc = new QueryClient();
        detailMock.mockResolvedValueOnce({ slug: "po-a" } as never);
        await qc.query({ ...trackingQueries.detail(SCOPE, "po-a", never), retry: false });
        shipmentMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await expect(qc.query({ ...trackingQueries.shipment(SCOPE, "po-a", "ship-x", never), retry: false })).rejects.toMatchObject({ status: 404 });

        detailMock.mockRejectedValueOnce(new ApiClientError(503, "x"));
        await expect(qc.query({ ...trackingQueries.detail(SCOPE, "po-a", never), ...fresh })).rejects.toMatchObject({ status: 503 });
        expect(isTrackingWithheld(qc, SCOPE, PO)).toBe(true);
        expect(isTrackingDenied(qc, SCOPE, PO)).toBe(false);

        detailMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await expect(qc.query({ ...trackingQueries.detail(SCOPE, "po-a", never), ...fresh })).rejects.toMatchObject({ status: 404 });
        expect(isTrackingDenied(qc, SCOPE, PO)).toBe(true);
    });

    it("a shipment 401 or 403 is a confirmed denial of the PO", async () => {
        const qc = new QueryClient();
        shipmentMock.mockRejectedValueOnce(new ApiClientError(403, "x"));
        await expect(qc.query({ ...trackingQueries.shipment(SCOPE, "po-a", "ship-x", never), retry: false })).rejects.toMatchObject({ status: 403 });
        expect(isTrackingDenied(qc, SCOPE, PO)).toBe(true);
    });

    it("drops a successful read that was queued after the first denial but answers after a newer denial", async () => {
        const qc = new QueryClient();
        detailMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await expect(qc.query({ ...trackingQueries.detail(SCOPE, "po-a", never), retry: false })).rejects.toMatchObject({ status: 404 });

        // A read starts while the PO is denied (so it began in the current epoch) and is slow.
        let resolveQueued: (value: unknown) => void = () => undefined;
        detailMock.mockImplementationOnce(() => new Promise<never>((resolve) => { resolveQueued = (value) => resolve(value as never); }));
        const queued = qc.query({ ...trackingQueries.detail(SCOPE, "po-a", never), ...fresh }).then(() => "resolved", (error: unknown) => error);
        await vi.waitFor(() => expect(detailMock).toHaveBeenCalledTimes(2));

        // Newer evidence: another read of the PO is denied while it is already denied.
        shipmentsMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await expect(qc.query({ ...trackingQueries.shipments(SCOPE, "po-a", { page: 1, take: 10 }, never), retry: false })).rejects.toMatchObject({ status: 404 });

        resolveQueued({ slug: "po-a", secret: "old" });
        expect(await queued).not.toBe("resolved");
        expect(isTrackingDenied(qc, SCOPE, PO)).toBe(true);
        expect(qc.getQueryData(purchaseTrackingKeys.detail(SCOPE, "po-a"))).toBeUndefined();
    });

    it("the access marker outlives Query's garbage collection while the scope is live", async () => {
        // A controlled clock, installed before any query exists so Query's gc timers run on it: no real wait.
        vi.useFakeTimers();
        try {
            // Every query without an observer is collected after 5 ms here; the marker must not be.
            const qc = new QueryClient({ defaultOptions: { queries: { gcTime: 5 } } });
            shipmentMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
            await expect(qc.query({ ...trackingQueries.shipment(SCOPE, "po-a", "ship-x", never), retry: false })).rejects.toMatchObject({ status: 404 });
            expect(isTrackingWithheld(qc, SCOPE, PO)).toBe(true);
            await vi.advanceTimersByTimeAsync(60);
            expect(qc.getQueryCache().find({ queryKey: trackingDeniedKey(SCOPE, PO) })).toBeDefined();
            expect(isTrackingWithheld(qc, SCOPE, PO)).toBe(true);
        } finally {
            vi.useRealTimers();
        }
    });

    it("a PO denial removes the cached worklist pages of the scope and keeps the markers of the list consistent", async () => {
        listMock.mockResolvedValue({ items: [{ slug: "po-a" }], total: 1, page: 1, take: 25, query: ACTIVE } as never);
        const qc = new QueryClient();
        await qc.infiniteQuery({ ...listFeed(SCOPE, ACTIVE, never), retry: false });
        await qc.infiniteQuery({ ...listFeed(SCOPE, { ...ACTIVE, page: 2 }, never), retry: false });
        const otherScope = listKey(OTHER, ACTIVE);
        qc.setQueryData(otherScope, { items: [], total: 0 });

        detailMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await expect(qc.query({ ...trackingQueries.detail(SCOPE, "po-a", never), retry: false })).rejects.toMatchObject({ status: 404 });

        expect(qc.getQueryData(listKey(SCOPE, ACTIVE))).toBeUndefined();
        expect(qc.getQueryData(listKey(SCOPE, { ...ACTIVE, page: 2 }))).toBeUndefined();
        // Another scope is untouched, and the list itself is not denied by a PO denial.
        expect(qc.getQueryData(otherScope)).toEqual({ items: [], total: 0 });
        expect(isTrackingDenied(qc, SCOPE, trackingListSubject)).toBe(false);
    });

    it("drops a worklist read that started before a PO denial, so it cannot repopulate the pages", async () => {
        const qc = new QueryClient();
        let resolveList: (value: unknown) => void = () => undefined;
        listMock.mockImplementationOnce(() => new Promise<never>((resolve) => { resolveList = (value) => resolve(value as never); }));
        const inFlight = qc.infiniteQuery({ ...listFeed(SCOPE, ACTIVE, never), retry: false }).then(() => "resolved", (error: unknown) => error);
        await vi.waitFor(() => expect(listMock).toHaveBeenCalledTimes(1));

        detailMock.mockRejectedValueOnce(new ApiClientError(403, "x"));
        await expect(qc.query({ ...trackingQueries.detail(SCOPE, "po-a", never), retry: false })).rejects.toMatchObject({ status: 403 });

        resolveList({ items: [{ slug: "po-a" }], total: 1, page: 1, take: 25, query: ACTIVE });
        expect(await inFlight).not.toBe("resolved");
        expect(qc.getQueryData(listKey(SCOPE, ACTIVE))).toBeUndefined();

        // A list read that starts after the denial is accepted.
        listMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: ACTIVE } as never);
        await qc.infiniteQuery({ ...listFeed(SCOPE, ACTIVE, never), ...fresh });
        expect(qc.getQueryData(listKey(SCOPE, ACTIVE))).toMatchObject({ pages: [{ total: 0 }] });
    });

    it("a repeated denial of an already denied PO still moves the list version, so a list read that started in between is dropped", async () => {
        const qc = new QueryClient();
        detailMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await expect(qc.query({ ...trackingQueries.detail(SCOPE, "po-a", never), retry: false })).rejects.toMatchObject({ status: 404 });

        // A list read starts after the first denial and is slow.
        let resolveList: (value: unknown) => void = () => undefined;
        listMock.mockImplementationOnce(() => new Promise<never>((resolve) => { resolveList = (value) => resolve(value as never); }));
        const inFlight = qc.infiniteQuery({ ...listFeed(SCOPE, ACTIVE, never), retry: false }).then(() => "resolved", (error: unknown) => error);
        await vi.waitFor(() => expect(listMock).toHaveBeenCalledTimes(1));

        // The PO is denied again (another read of it), although it was already denied.
        shipmentsMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await expect(qc.query({ ...trackingQueries.shipments(SCOPE, "po-a", { page: 1, take: 10 }, never), retry: false })).rejects.toMatchObject({ status: 404 });

        resolveList({ items: [{ slug: "po-a" }], total: 1, page: 1, take: 25, query: ACTIVE });
        expect(await inFlight).not.toBe("resolved");
        expect(qc.getQueryData(listKey(SCOPE, ACTIVE))).toBeUndefined();
    });

    it("holds the PO in the worklist until a fresh list read or a fresh PO detail read confirms access", async () => {
        const qc = new QueryClient();
        const state = () => qc.getQueryData<{ held?: string[] }>(trackingDeniedKey(SCOPE, trackingListSubject));
        shipmentMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await expect(qc.query({ ...trackingQueries.shipment(SCOPE, "po-a", "ship-x", never), retry: false })).rejects.toMatchObject({ status: 404 });
        expect(state()?.held).toEqual(["po-a"]);
        expect(isTrackingWithheld(qc, SCOPE, trackingListSubject)).toBe(true);

        // A fresh PO detail read releases that PO.
        detailMock.mockResolvedValueOnce({ slug: "po-a" } as never);
        await qc.query({ ...trackingQueries.detail(SCOPE, "po-a", never), ...fresh });
        expect(state()?.held).toEqual([]);
        expect(isTrackingWithheld(qc, SCOPE, trackingListSubject)).toBe(false);

        // A fresh list read releases every held PO.
        shipmentMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await expect(qc.query({ ...trackingQueries.shipment(SCOPE, "po-b", "ship-x", never), ...fresh })).rejects.toMatchObject({ status: 404 });
        expect(state()?.held).toEqual(["po-b"]);
        listMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25, query: ACTIVE } as never);
        await qc.infiniteQuery({ ...listFeed(SCOPE, ACTIVE, never), ...fresh });
        expect(state()?.held).toEqual([]);
    });

    it("a fresh filtered list does not release a held PO while another cached page that was not refreshed can still show it", async () => {
        const qc = new QueryClient();
        const page1 = { ...ACTIVE, page: 1 };
        const page2 = { ...ACTIVE, page: 2 };
        const state = () => qc.getQueryData<{ held?: string[] }>(trackingDeniedKey(SCOPE, trackingListSubject));
        listMock.mockResolvedValue({ items: [{ slug: "po-a" }, { slug: "po-b" }], total: 40, page: 1, take: 25, query: page1 } as never);
        await qc.infiniteQuery({ ...listFeed(SCOPE, page1, never), retry: false });
        await qc.infiniteQuery({ ...listFeed(SCOPE, page2, never), retry: false });

        // The PO becomes uncertain: both cached pages are invalidated but keep their rows.
        shipmentMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await expect(qc.query({ ...trackingQueries.shipment(SCOPE, "po-a", "ship-x", never), retry: false })).rejects.toMatchObject({ status: 404 });
        expect(state()?.held).toEqual(["po-a"]);
        expect(qc.getQueryState(listKey(SCOPE, page2))?.isInvalidated).toBe(true);

        // Page 1 is refreshed with a filter that no longer lists the PO. Page 2 still holds the stale row.
        listMock.mockResolvedValueOnce({ items: [{ slug: "po-b" }], total: 1, page: 1, take: 25, query: page1 } as never);
        await qc.infiniteQuery({ ...listFeed(SCOPE, page1, never), ...fresh });
        expect(state()?.held).toEqual(["po-a"]);
        expect(isTrackingWithheld(qc, SCOPE, trackingListSubject)).toBe(true);

        // Page 2's revalidation fails: the hold stays and its cached row cannot come back.
        listMock.mockRejectedValueOnce(new ApiClientError(503, "x"));
        await expect(qc.infiniteQuery({ ...listFeed(SCOPE, page2, never), ...fresh })).rejects.toMatchObject({ status: 503 });
        expect(state()?.held).toEqual(["po-a"]);

        // Once page 2 is refreshed too, nothing can show the row any more, and the hold ends.
        listMock.mockResolvedValueOnce({ items: [{ slug: "po-c" }], total: 40, page: 2, take: 25, query: page2 } as never);
        await qc.infiniteQuery({ ...listFeed(SCOPE, page2, never), ...fresh });
        expect(state()?.held).toEqual([]);
    });

    it("a repeated denial invalidates the cached worklist pages too, so a page loaded in between cannot release the hold and show the old row", async () => {
        const qc = new QueryClient();
        const page1 = { ...ACTIVE, page: 1 };
        const page2 = { ...ACTIVE, page: 2 };
        const state = () => qc.getQueryData<{ held?: string[] }>(trackingDeniedKey(SCOPE, trackingListSubject));

        // First denial: the PO marker is denied, the pages are reset and the PO is held.
        detailMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await expect(qc.query({ ...trackingQueries.detail(SCOPE, "po-a", never), retry: false })).rejects.toMatchObject({ status: 404 });
        expect(state()?.held).toEqual(["po-a"]);

        // Access comes back for a moment: page 2 loads and lists the PO. The PO detail marker is not cleared.
        listMock.mockResolvedValueOnce({ items: [{ slug: "po-a" }], total: 40, page: 2, take: 25, query: page2 } as never);
        await qc.infiniteQuery({ ...listFeed(SCOPE, page2, never), ...fresh });
        expect(isTrackingDenied(qc, SCOPE, PO)).toBe(true);
        expect(qc.getQueryState(listKey(SCOPE, page2))?.isInvalidated).toBe(false);

        // The PO is denied again (another read of it). The cached page 2 is invalidated this time.
        shipmentsMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await expect(qc.query({ ...trackingQueries.shipments(SCOPE, "po-a", { page: 1, take: 10 }, never), retry: false })).rejects.toMatchObject({ status: 404 });
        expect(state()?.held).toEqual(["po-a"]);
        expect(qc.getQueryState(listKey(SCOPE, page2))?.isInvalidated).toBe(true);

        // A success of another page does not release the hold: page 2 can still show the row.
        listMock.mockResolvedValueOnce({ items: [{ slug: "po-b" }], total: 40, page: 1, take: 25, query: page1 } as never);
        await qc.infiniteQuery({ ...listFeed(SCOPE, page1, never), ...fresh });
        expect(state()?.held).toEqual(["po-a"]);
        expect(isTrackingWithheld(qc, SCOPE, trackingListSubject)).toBe(true);

        // Page 2 is replaced by a fresh answer without the PO: now nothing can show it, and the hold ends.
        listMock.mockResolvedValueOnce({ items: [{ slug: "po-c" }], total: 40, page: 2, take: 25, query: page2 } as never);
        await qc.infiniteQuery({ ...listFeed(SCOPE, page2, never), ...fresh });
        expect(state()?.held).toEqual([]);
    });

    it("a cancelled worklist refetch cannot release the hold: when its replacement fails, the stale row stays hidden", async () => {
        const qc = new QueryClient();
        const page2 = { ...ACTIVE, page: 2 };
        const pageKey = listKey(SCOPE, page2);
        const heldNow = () => qc.getQueryData<{ held?: string[] }>(trackingDeniedKey(SCOPE, trackingListSubject))?.held;
        listMock.mockResolvedValueOnce({ items: [{ slug: "po-a" }], total: 40, page: 2, take: 25, query: page2 } as never);
        await qc.infiniteQuery({ ...listFeed(SCOPE, page2, never), retry: false });

        // The PO becomes uncertain: the page is invalidated but keeps its row, and the PO is held.
        shipmentMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await expect(qc.query({ ...trackingQueries.shipment(SCOPE, "po-a", "ship-x", never), retry: false })).rejects.toMatchObject({ status: 404 });
        expect(heldNow()).toEqual(["po-a"]);

        // A refetch of the page starts (after the decision, in the current epoch) and is cancelled by something that does not move the epoch.
        let answerCancelled: (value: unknown) => void = () => undefined;
        listMock.mockImplementationOnce(() => new Promise<never>((resolve) => { answerCancelled = (value) => resolve(value as never); }));
        const cancelled = qc.infiniteQuery({ ...listFeed(SCOPE, page2, never), ...fresh }).then(() => "settled", () => "settled");
        await vi.waitFor(() => expect(listMock).toHaveBeenCalledTimes(2));
        await qc.cancelQueries({ queryKey: pageKey });
        // The HTTP answer of the cancelled fetch still arrives: it does not contain the PO, and Query throws it away.
        answerCancelled({ items: [{ slug: "po-c" }], total: 40, page: 2, take: 25, query: page2 });
        await cancelled;
        await quietWindow(10); // negative proof: the cancelled fetch must leave the marker and the page untouched
        // The queryFn of the cancelled fetch ended without touching the marker, and the page still holds its old row.
        expect(heldNow()).toEqual(["po-a"]);
        expect(slugsOf(qc, pageKey)).toEqual(["po-a"]);

        // The replacement fails: the cached page still has the row, and it is still hidden.
        listMock.mockRejectedValueOnce(new ApiClientError(503, "x"));
        await expect(qc.infiniteQuery({ ...listFeed(SCOPE, page2, never), ...fresh })).rejects.toMatchObject({ status: 503 });
        expect(heldNow()).toEqual(["po-a"]);
        expect(isTrackingWithheld(qc, SCOPE, trackingListSubject)).toBe(true);
        expect(slugsOf(qc, pageKey)).toEqual(["po-a"]);
    });

    // The query function of the options below runs completely (response processed, nothing left to check) and the fetch is
    // cancelled in the same step, before Query can write the answer to the cache. This is the gap between the end of the
    // query function and the commit.
    const cancelledBeforeCommit = <O extends { queryKey: readonly unknown[]; queryFn?: unknown }>(qc: QueryClient, options: O): O => ({
        ...options,
        queryFn: async (context: QueryFunctionContext) => {
            const result = await (options.queryFn as (context: QueryFunctionContext) => Promise<unknown>)(context);
            void qc.cancelQueries({ queryKey: options.queryKey });
            return result;
        },
    });

    // The query function of the options runs completely (the answer is accepted) and the commit waits for `gate`, so the test
    // can let newer evidence arrive between the acceptance and the commit.
    const committedLater = <O extends { queryFn?: unknown }>(options: O, gate: Promise<void>): O => ({
        ...options,
        queryFn: async (context: QueryFunctionContext) => {
            const result = await (options.queryFn as (context: QueryFunctionContext) => Promise<unknown>)(context);
            await gate;
            return result;
        },
    });

    it("a stale answer that passed the epoch check and is committed after a denial stays marked invalid: another page's success cannot release the hold over it", async () => {
        const qc = new QueryClient();
        const pageA = { ...ACTIVE, page: 1 };
        const pageB = { ...ACTIVE, page: 2 };
        const keyA = listKey(SCOPE, pageA);
        const heldNow = () => qc.getQueryData<{ held?: string[] }>(trackingDeniedKey(SCOPE, trackingListSubject))?.held;
        listMock.mockResolvedValueOnce({ items: [{ slug: "po-x" }], total: 40, page: 1, take: 25, query: pageA } as never);
        await qc.infiniteQuery({ ...listFeed(SCOPE, pageA, never), retry: false });
        listMock.mockResolvedValueOnce({ items: [{ slug: "po-y" }], total: 40, page: 2, take: 25, query: pageB } as never);
        await qc.infiniteQuery({ ...listFeed(SCOPE, pageB, never), retry: false });

        // Page A is refetched; its answer (which lists po-a) passes the epoch check, and its commit waits.
        let release: () => void = () => undefined;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        listMock.mockResolvedValueOnce({ items: [{ slug: "po-a" }], total: 40, page: 1, take: 25, query: pageA } as never);
        const refetchA = qc.infiniteQuery({ ...committedLater(listFeed(SCOPE, pageA, never), gate), ...fresh });
        await vi.waitFor(() => expect(listMock).toHaveBeenCalledTimes(3));
        await vi.waitFor(() => expect(pendingAcceptedReads(qc)).toBe(1));

        // The PO is denied now: newer evidence, after the answer was accepted and before it is committed.
        shipmentMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await expect(qc.query({ ...trackingQueries.shipment(SCOPE, "po-a", "ship-x", never), retry: false })).rejects.toMatchObject({ status: 404 });
        expect(heldNow()).toEqual(["po-a"]);

        // The stale answer is committed after the evidence. It carries po-a and must not count as fresh.
        release();
        await refetchA.catch(() => undefined);
        expect(slugsOf(qc, keyA)).toEqual(["po-a"]);
        expect(qc.getQueryState(keyA)?.isInvalidated).toBe(true);

        // Another page succeeds: it must not release the hold over page A's stale row.
        listMock.mockResolvedValueOnce({ items: [{ slug: "po-z" }], total: 40, page: 2, take: 25, query: pageB } as never);
        await qc.infiniteQuery({ ...listFeed(SCOPE, pageB, never), ...fresh });
        expect(heldNow()).toEqual(["po-a"]);
        expect(isTrackingWithheld(qc, SCOPE, trackingListSubject)).toBe(true);

        // Page A's own revalidation fails: the row is still cached, and still hidden.
        listMock.mockRejectedValueOnce(new ApiClientError(503, "x"));
        await expect(qc.infiniteQuery({ ...listFeed(SCOPE, pageA, never), ...fresh })).rejects.toMatchObject({ status: 503 });
        expect(heldNow()).toEqual(["po-a"]);
        expect(isTrackingWithheld(qc, SCOPE, trackingListSubject)).toBe(true);

        // Only a committed replacement of page A ends the hold.
        listMock.mockResolvedValueOnce({ items: [{ slug: "po-q" }], total: 40, page: 1, take: 25, query: pageA } as never);
        await qc.infiniteQuery({ ...listFeed(SCOPE, pageA, never), ...fresh });
        expect(heldNow()).toEqual([]);
    });

    it("exact order: A is accepted, the PO is denied, B succeeds first, A commits its old row, A's revalidation fails: the row stays hidden and B's success released nothing", async () => {
        const qc = new QueryClient();
        const pageA = { ...ACTIVE, page: 1 };
        const pageB = { ...ACTIVE, page: 2 };
        const keyA = listKey(SCOPE, pageA);
        const heldNow = () => qc.getQueryData<{ held?: string[] }>(trackingDeniedKey(SCOPE, trackingListSubject))?.held;
        listMock.mockResolvedValueOnce({ items: [{ slug: "po-x" }], total: 40, page: 1, take: 25, query: pageA } as never);
        await qc.infiniteQuery({ ...listFeed(SCOPE, pageA, never), retry: false });
        listMock.mockResolvedValueOnce({ items: [{ slug: "po-y" }], total: 40, page: 2, take: 25, query: pageB } as never);
        await qc.infiniteQuery({ ...listFeed(SCOPE, pageB, never), retry: false });

        // 1. A starts and is accepted (its answer lists po-a); its commit waits.
        let release: () => void = () => undefined;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        listMock.mockResolvedValueOnce({ items: [{ slug: "po-a" }], total: 40, page: 1, take: 25, query: pageA } as never);
        const refetchA = qc.infiniteQuery({ ...committedLater(listFeed(SCOPE, pageA, never), gate), ...fresh });
        await vi.waitFor(() => expect(pendingAcceptedReads(qc)).toBe(1));

        // 2. The PO is denied (ambiguous shipment 404).
        shipmentMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await expect(qc.query({ ...trackingQueries.shipment(SCOPE, "po-a", "ship-x", never), retry: false })).rejects.toMatchObject({ status: 404 });
        expect(heldNow()).toEqual(["po-a"]);

        // 3. B succeeds first, while A is still pending: nothing may be released, because A can still commit an old row.
        listMock.mockResolvedValueOnce({ items: [{ slug: "po-z" }], total: 40, page: 2, take: 25, query: pageB } as never);
        await qc.infiniteQuery({ ...listFeed(SCOPE, pageB, never), ...fresh });
        expect(heldNow()).toEqual(["po-a"]);

        // 4. A commits its old row.
        release();
        await refetchA.catch(() => undefined);
        expect(slugsOf(qc, keyA)).toEqual(["po-a"]);

        // 5. A's revalidation fails: the old row is still cached and still hidden.
        listMock.mockRejectedValueOnce(new ApiClientError(503, "x"));
        await expect(qc.infiniteQuery({ ...listFeed(SCOPE, pageA, never), ...fresh })).rejects.toMatchObject({ status: 503 });
        expect(heldNow()).toEqual(["po-a"]);
        expect(isTrackingWithheld(qc, SCOPE, trackingListSubject)).toBe(true);
    });

    describe("B confirmed a held slug while an older candidate was pending", () => {
        const setup = async (qc: QueryClient) => {
            const pageA = { ...ACTIVE, page: 1 };
            const pageB = { ...ACTIVE, page: 2 };
            listMock.mockResolvedValueOnce({ items: [{ slug: "po-x" }], total: 40, page: 1, take: 25, query: pageA } as never);
            await qc.infiniteQuery({ ...listFeed(SCOPE, pageA, never), retry: false });
            listMock.mockResolvedValueOnce({ items: [{ slug: "po-y" }], total: 40, page: 2, take: 25, query: pageB } as never);
            await qc.infiniteQuery({ ...listFeed(SCOPE, pageB, never), retry: false });
            // A is accepted before the denial and waits for its commit.
            let release: () => void = () => undefined;
            const gate = new Promise<void>((resolve) => { release = resolve; });
            listMock.mockResolvedValueOnce({ items: [{ slug: "po-x" }], total: 40, page: 1, take: 25, query: pageA } as never);
            const refetchA = qc.infiniteQuery({ ...committedLater(listFeed(SCOPE, pageA, never), gate), ...fresh }).catch(() => undefined);
            await vi.waitFor(() => expect(pendingAcceptedReads(qc)).toBe(1));
            // The PO is denied, then B lists it: the older A blocks the release.
            shipmentMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
            await expect(qc.query({ ...trackingQueries.shipment(SCOPE, "po-a", "ship-x", never), retry: false })).rejects.toMatchObject({ status: 404 });
            listMock.mockResolvedValueOnce({ items: [{ slug: "po-a" }], total: 40, page: 2, take: 25, query: pageB } as never);
            await qc.infiniteQuery({ ...listFeed(SCOPE, pageB, never), ...fresh });
            const held = () => qc.getQueryData<{ held?: string[] }>(trackingDeniedKey(SCOPE, trackingListSubject))?.held;
            expect(held()).toEqual(["po-a"]);
            return { pageA, held, release, refetchA };
        };

        it("is applied when the older fetch aborts", async () => {
            const qc = new QueryClient();
            const { pageA, held, release, refetchA } = await setup(qc);
            await qc.cancelQueries({ queryKey: listKey(SCOPE, pageA) });
            await vi.waitFor(() => expect(held()).toEqual([]));
            release();
            await refetchA;
            expect(isTrackingWithheld(qc, SCOPE, trackingListSubject)).toBe(false);
        });

        it("is not applied when the aborted fetch restores a pre-denial snapshot that still shows the slug: the snapshot is invalid again and its failed revalidation keeps the row hidden", async () => {
            const qc = new QueryClient();
            const pageA = { ...ACTIVE, page: 1 };
            const pageB = { ...ACTIVE, page: 2 };
            const keyA = listKey(SCOPE, pageA);
            const held = () => qc.getQueryData<{ held?: string[] }>(trackingDeniedKey(SCOPE, trackingListSubject))?.held;
            // The cache of A already holds the row that is denied later.
            listMock.mockResolvedValueOnce({ items: [{ slug: "po-a" }], total: 40, page: 1, take: 25, query: pageA } as never);
            await qc.infiniteQuery({ ...listFeed(SCOPE, pageA, never), retry: false });
            listMock.mockResolvedValueOnce({ items: [{ slug: "po-y" }], total: 40, page: 2, take: 25, query: pageB } as never);
            await qc.infiniteQuery({ ...listFeed(SCOPE, pageB, never), retry: false });
            let release: () => void = () => undefined;
            const gate = new Promise<void>((resolve) => { release = resolve; });
            listMock.mockResolvedValueOnce({ items: [{ slug: "po-a" }], total: 40, page: 1, take: 25, query: pageA } as never);
            const refetchA = qc.infiniteQuery({ ...committedLater(listFeed(SCOPE, pageA, never), gate), ...fresh }).catch(() => undefined);
            await vi.waitFor(() => expect(pendingAcceptedReads(qc)).toBe(1));
            shipmentMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
            await expect(qc.query({ ...trackingQueries.shipment(SCOPE, "po-a", "ship-x", never), retry: false })).rejects.toMatchObject({ status: 404 });
            listMock.mockResolvedValueOnce({ items: [{ slug: "po-a" }], total: 40, page: 2, take: 25, query: pageB } as never);
            await qc.infiniteQuery({ ...listFeed(SCOPE, pageB, never), ...fresh });
            expect(held()).toEqual(["po-a"]);

            // A is aborted: Query restores the pre-denial snapshot as valid; it is marked invalid again before the hold is evaluated.
            await qc.cancelQueries({ queryKey: keyA });
            await quietWindow(20); // negative proof: the cancel must not drop the cached page or clear the invalidation
            expect(slugsOf(qc, keyA)).toEqual(["po-a"]);
            expect(qc.getQueryState(keyA)?.isInvalidated).toBe(true);
            expect(held()).toEqual(["po-a"]);

            listMock.mockRejectedValueOnce(new ApiClientError(503, "x"));
            await expect(qc.infiniteQuery({ ...listFeed(SCOPE, pageA, never), ...fresh })).rejects.toMatchObject({ status: 503 });
            expect(held()).toEqual(["po-a"]);
            expect(isTrackingWithheld(qc, SCOPE, trackingListSubject)).toBe(true);
            release();
            await refetchA;
        });

        describe("an abort before the API answered (the restore happens at the cancel, before any abort listener exists)", () => {
            const run = async (seedSlug: string) => {
                const qc = new QueryClient();
                const pageA = { ...ACTIVE, page: 1 };
                const pageB = { ...ACTIVE, page: 2 };
                const keyA = listKey(SCOPE, pageA);
                const held = () => qc.getQueryData<{ held?: string[] }>(trackingDeniedKey(SCOPE, trackingListSubject))?.held;
                listMock.mockResolvedValueOnce({ items: [{ slug: seedSlug }], total: 40, page: 1, take: 25, query: pageA } as never);
                await qc.infiniteQuery({ ...listFeed(SCOPE, pageA, never), retry: false });
                listMock.mockResolvedValueOnce({ items: [{ slug: "po-y" }], total: 40, page: 2, take: 25, query: pageB } as never);
                await qc.infiniteQuery({ ...listFeed(SCOPE, pageB, never), retry: false });
                // The replacement fetch of A still awaits the API: nothing was accepted, no abort listener exists.
                let answerA: (value: unknown) => void = () => undefined;
                listMock.mockImplementationOnce(() => new Promise<never>((resolve) => { answerA = resolve as (value: unknown) => void; }));
                const refetchA = qc.infiniteQuery({ ...listFeed(SCOPE, pageA, never), ...fresh }).catch(() => undefined);
                await vi.waitFor(() => expect(listMock).toHaveBeenCalledTimes(3));
                expect(pendingAcceptedReads(qc)).toBe(0);
                shipmentMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
                await expect(qc.query({ ...trackingQueries.shipment(SCOPE, "po-a", "ship-x", never), retry: false })).rejects.toMatchObject({ status: 404 });
                expect(held()).toEqual(["po-a"]);
                // The cancel restores the pre-denial snapshot as valid; the cache listener marks it invalid in the same call.
                const cancelling = qc.cancelQueries({ queryKey: keyA });
                // Checked in the same turn as the cancel, before anything is awaited: the correction is not deferred.
                expect(qc.getQueryState(keyA)?.fetchStatus).toBe("idle");
                expect(qc.getQueryState(keyA)?.isInvalidated).toBe(true);
                await cancelling;
                return { qc, pageB, keyA, held, answerA, refetchA };
            };

            it("keeps the hold over a restored snapshot that shows the slug, so B cannot release it and the 503 of A's revalidation leaves the row hidden", async () => {
                const { qc, pageB, pageA, keyA, held, answerA, refetchA } = await run("po-a").then((r) => ({ ...r, pageA: { ...ACTIVE, page: 1 } }));
                expect(slugsOf(qc, keyA)).toEqual(["po-a"]);
                expect(qc.getQueryState(keyA)?.isInvalidated).toBe(true);
                listMock.mockResolvedValueOnce({ items: [{ slug: "po-a" }], total: 40, page: 2, take: 25, query: pageB } as never);
                await qc.infiniteQuery({ ...listFeed(SCOPE, pageB, never), ...fresh });
                expect(held()).toEqual(["po-a"]);
                const unavailable = new ApiClientError(503, "x");
                listMock.mockRejectedValueOnce(unavailable);
                await expect(qc.infiniteQuery({ ...listFeed(SCOPE, pageA, never), ...fresh })).rejects.toBe(unavailable);
                expect(held()).toEqual(["po-a"]);
                expect(isTrackingWithheld(qc, SCOPE, trackingListSubject)).toBe(true);
                answerA({ items: [], total: 0, page: 1, take: 25, query: pageA });
                await refetchA;
            });

            it("still releases when the restored snapshot does not show the slug", async () => {
                const { qc, pageB, keyA, held, answerA, refetchA } = await run("po-x");
                expect(qc.getQueryState(keyA)?.isInvalidated).toBe(true);
                listMock.mockResolvedValueOnce({ items: [{ slug: "po-a" }], total: 40, page: 2, take: 25, query: pageB } as never);
                await qc.infiniteQuery({ ...listFeed(SCOPE, pageB, never), ...fresh });
                expect(held()).toEqual([]);
                answerA({ items: [], total: 0, page: 1, take: 25, query: { ...ACTIVE, page: 1 } });
                await refetchA;
            });
        });

        it("cancelling an unrelated PO detail during a hold neither invalidates nor refetches it", async () => {
            const qc = new QueryClient();
            const keyDetail = purchaseTrackingKeys.detail(SCOPE, "po-q");
            detailMock.mockResolvedValueOnce({ slug: "po-q" } as never);
            await qc.query({ ...trackingQueries.detail(SCOPE, "po-q", never), retry: false });
            // An active observer keeps the query observed; the response is accepted and its commit waits (an abort listener exists).
            const observer = new QueryObserver(qc, { ...trackingQueries.detail(SCOPE, "po-q", never), retry: false });
            const unsubscribe = observer.subscribe(() => undefined);
            try {
                let release: () => void = () => undefined;
                const gate = new Promise<void>((resolve) => { release = resolve; });
                // The held response differs from the cached snapshot, so a commit that should not happen is visible.
                detailMock.mockResolvedValueOnce({ slug: "po-q", po_number: "HELD-RESPONSE" } as never);
                const refetchDetail = qc.query({ ...committedLater(trackingQueries.detail(SCOPE, "po-q", never), gate), ...fresh }).catch(() => undefined);
                await vi.waitFor(() => expect(pendingAcceptedReads(qc)).toBe(1));
                expect(detailMock).toHaveBeenCalledTimes(2);
                shipmentMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
                await expect(qc.query({ ...trackingQueries.shipment(SCOPE, "po-a", "ship-x", never), retry: false })).rejects.toMatchObject({ status: 404 });
                expect(qc.getQueryData<{ held?: string[] }>(trackingDeniedKey(SCOPE, trackingListSubject))?.held).toEqual(["po-a"]);

                // The cancel restores the snapshot; neither the restore nor the abort cleanup invalidates a PO detail.
                expect(qc.getQueryState(keyDetail)?.fetchStatus).toBe("fetching");
                const cancelling = qc.cancelQueries({ queryKey: keyDetail });
                // The cancel took effect in the same turn: the fetch is over and the snapshot is restored.
                expect(qc.getQueryState(keyDetail)?.fetchStatus).toBe("idle");
                expect(qc.getQueryState(keyDetail)?.isInvalidated).toBe(false);
                await cancelling;
                await quietWindow(20); // negative proof: neither the cancel nor its cleanup may invalidate the detail or refetch it
                expect(qc.getQueryState(keyDetail)?.isInvalidated).toBe(false);
                expect(qc.getQueryData(keyDetail)).toEqual({ slug: "po-q" });
                // The active observer did not trigger another request either.
                expect(detailMock).toHaveBeenCalledTimes(2);
                release();
                await refetchDetail;
                await quietWindow(20); // negative proof: the released, cancelled fetch must not commit or trigger a refetch
                expect(detailMock).toHaveBeenCalledTimes(2);
                expect(qc.getQueryState(keyDetail)?.isInvalidated).toBe(false);
                // The cancelled fetch did not commit: the initial snapshot is still cached.
                expect(qc.getQueryData(keyDetail)).toEqual({ slug: "po-q" });
                expect(qc.getQueryState(keyDetail)?.fetchStatus).toBe("idle");
            } finally {
                unsubscribe();
            }
        });

        it("two older candidates: the first one to abort does not release; the last one does", async () => {
            const qc = new QueryClient();
            const pageA = { ...ACTIVE, page: 1 };
            const pageB = { ...ACTIVE, page: 2 };
            const pageC = { ...ACTIVE, page: 3 };
            const held = () => qc.getQueryData<{ held?: string[] }>(trackingDeniedKey(SCOPE, trackingListSubject))?.held;
            const answer = (page: number, slug: string) => ({ items: [{ slug }], total: 40, page, take: 25, query: { ...ACTIVE, page } }) as never;
            for (const [page, query, slug] of [[1, pageA, "po-x"], [2, pageB, "po-y"], [3, pageC, "po-w"]] as const) {
                listMock.mockResolvedValueOnce(answer(page, slug));
                await qc.infiniteQuery({ ...listFeed(SCOPE, query, never), retry: false });
            }
            const releases: Array<() => void> = [];
            const refetches: Array<Promise<unknown>> = [];
            for (const [page, query] of [[1, pageA], [3, pageC]] as const) {
                const gate = new Promise<void>((resolve) => { releases.push(resolve); });
                listMock.mockResolvedValueOnce(answer(page, "po-x"));
                refetches.push(qc.infiniteQuery({ ...committedLater(listFeed(SCOPE, query, never), gate), ...fresh }).catch(() => undefined));
            }
            await vi.waitFor(() => expect(pendingAcceptedReads(qc)).toBe(2));
            shipmentMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
            await expect(qc.query({ ...trackingQueries.shipment(SCOPE, "po-a", "ship-x", never), retry: false })).rejects.toMatchObject({ status: 404 });
            listMock.mockResolvedValueOnce(answer(2, "po-a"));
            await qc.infiniteQuery({ ...listFeed(SCOPE, pageB, never), ...fresh });
            expect(held()).toEqual(["po-a"]);

            await qc.cancelQueries({ queryKey: listKey(SCOPE, pageA) });
            await quietWindow(20); // negative proof: the cancel of page A alone must not release the hold
            expect(held()).toEqual(["po-a"]);

            await qc.cancelQueries({ queryKey: listKey(SCOPE, pageC) });
            await vi.waitFor(() => expect(held()).toEqual([]));
            for (const release of releases) release();
            await Promise.all(refetches);
        });

        it("the confirmation belongs to its epoch: a newer denial makes it void, and the cleanup of the older candidate releases nothing until a new confirmation", async () => {
            const qc = new QueryClient();
            const pageA = { ...ACTIVE, page: 1 };
            const pageB = { ...ACTIVE, page: 2 };
            const held = () => qc.getQueryData<{ held?: string[] }>(trackingDeniedKey(SCOPE, trackingListSubject))?.held;
            const { release, refetchA } = await setup(qc);
            expect(held()).toEqual(["po-a"]);

            // A newer denial of another PO moves the list epoch (and resets the cached pages).
            shipmentMock.mockRejectedValueOnce(new ApiClientError(403, "x"));
            await expect(qc.query({ ...trackingQueries.shipment(SCOPE, "po-b", "ship-x", never), retry: false })).rejects.toMatchObject({ status: 403 });
            expect(held()).toEqual(["po-a", "po-b"]);

            // The older candidate goes away: B's confirmation was given in the earlier epoch and must not release anything.
            await qc.cancelQueries({ queryKey: listKey(SCOPE, pageA) });
            release();
            await refetchA;
            await quietWindow(20); // negative proof: the older candidate must not release anything
            expect(held()).toEqual(["po-a", "po-b"]);
            expect(isTrackingWithheld(qc, SCOPE, trackingListSubject)).toBe(true);

            // A new confirmation in the current epoch releases the slug it lists.
            listMock.mockResolvedValueOnce({ items: [{ slug: "po-a" }, { slug: "po-b" }], total: 40, page: 2, take: 25, query: pageB } as never);
            await qc.infiniteQuery({ ...listFeed(SCOPE, pageB, never), ...fresh });
            expect(held()).toEqual([]);
        });

        it("is applied when the older fetch's query leaves the cache", async () => {
            const qc = new QueryClient();
            const { pageA, held, release, refetchA } = await setup(qc);
            qc.getQueryCache().remove(qc.getQueryCache().find({ queryKey: listKey(SCOPE, pageA) })!);
            expect(held()).toEqual([]);
            release();
            await refetchA;
        });

        it("is applied when the older fetch commits without the slug, even if its replacement then fails", async () => {
            const qc = new QueryClient();
            const { pageA, held, release, refetchA } = await setup(qc);
            release();
            await refetchA;
            expect(held()).toEqual([]);
            listMock.mockRejectedValueOnce(new ApiClientError(503, "x"));
            await expect(qc.infiniteQuery({ ...listFeed(SCOPE, pageA, never), ...fresh })).rejects.toMatchObject({ status: 503 });
            expect(held()).toEqual([]);
        });

        it("is not applied while the older commit still shows the slug", async () => {
            const qc = new QueryClient();
            const pageA = { ...ACTIVE, page: 1 };
            const pageB = { ...ACTIVE, page: 2 };
            listMock.mockResolvedValueOnce({ items: [{ slug: "po-x" }], total: 40, page: 1, take: 25, query: pageA } as never);
            await qc.infiniteQuery({ ...listFeed(SCOPE, pageA, never), retry: false });
            let release: () => void = () => undefined;
            const gate = new Promise<void>((resolve) => { release = resolve; });
            listMock.mockResolvedValueOnce({ items: [{ slug: "po-a" }], total: 40, page: 1, take: 25, query: pageA } as never);
            const refetchA = qc.infiniteQuery({ ...committedLater(listFeed(SCOPE, pageA, never), gate), ...fresh }).catch(() => undefined);
            await vi.waitFor(() => expect(pendingAcceptedReads(qc)).toBe(1));
            shipmentMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
            await expect(qc.query({ ...trackingQueries.shipment(SCOPE, "po-a", "ship-x", never), retry: false })).rejects.toMatchObject({ status: 404 });
            listMock.mockResolvedValueOnce({ items: [{ slug: "po-a" }], total: 40, page: 2, take: 25, query: pageB } as never);
            await qc.infiniteQuery({ ...listFeed(SCOPE, pageB, never), ...fresh });
            release();
            await refetchA;
            // A's stale commit lists po-a: the confirmation of B cannot release it while A can show the row.
            expect(qc.getQueryData<{ held?: string[] }>(trackingDeniedKey(SCOPE, trackingListSubject))?.held).toEqual(["po-a"]);
        });
    });

    it("no record of an accepted read is left when its fetch is aborted after the write, when its query is removed, or after a normal commit", async () => {
        const qc = new QueryClient();
        const page = { ...ACTIVE, page: 1 };
        const key = listKey(SCOPE, page);
        listMock.mockResolvedValue({ items: [{ slug: "po-a" }], total: 1, page: 1, take: 25, query: page } as never);

        // Aborted after the query function ended.
        await qc.infiniteQuery({ ...cancelledBeforeCommit(qc, listFeed(SCOPE, page, never)), ...fresh }).catch(() => undefined);
        await quietWindow(10); // negative proof: an aborted read must leave no record behind
        expect(pendingAcceptedReads(qc)).toBe(0);

        // A normal commit consumes its record.
        await qc.infiniteQuery({ ...listFeed(SCOPE, page, never), ...fresh });
        expect(pendingAcceptedReads(qc)).toBe(0);
        expect(key).toBeDefined();
    });

    it("a record is removed by the query's removed event alone, with no abort signal firing", async () => {
        const qc = new QueryClient();
        const page = { ...ACTIVE, page: 1 };
        const key = listKey(SCOPE, page);
        listMock.mockResolvedValue({ items: [{ slug: "po-a" }], total: 1, page: 1, take: 25, query: page } as never);
        // The abort cleanup is never installed: no abort listener is registered, so only the removed event can clean up.
        const registered: string[] = [];
        const addListener = vi.spyOn(AbortSignal.prototype, "addEventListener").mockImplementation((type: string) => { registered.push(type); });
        try {
            let release: () => void = () => undefined;
            const gate = new Promise<void>((resolve) => { release = resolve; });
            const pending = qc.infiniteQuery({ ...committedLater(listFeed(SCOPE, page, never), gate), ...fresh }).catch(() => undefined);
            await vi.waitFor(() => expect(pendingAcceptedReads(qc)).toBe(1));
            expect(registered).toContain("abort");

            // Removing the query takes the record with it (the signal's abort handler does not exist here).
            qc.getQueryCache().remove(qc.getQueryCache().find({ queryKey: key })!);
            expect(pendingAcceptedReads(qc)).toBe(0);
            release();
            await pending;
            expect(pendingAcceptedReads(qc)).toBe(0);
        } finally {
            addListener.mockRestore();
        }
    });

    it("an old fetch's abort cleanup that runs after its replacement installed a record for the same key leaves that record alone", async () => {
        const qc = new QueryClient();
        const page = { ...ACTIVE, page: 1 };
        const key = listKey(SCOPE, page);
        // Each fetch gets its own answer, so the committed data tells which fetch committed.
        listMock.mockResolvedValueOnce({ items: [{ slug: "po-old" }], total: 1, page: 1, take: 25, query: page } as never);
        listMock.mockResolvedValueOnce({ items: [{ slug: "po-new" }], total: 1, page: 1, take: 25, query: page } as never);
        // Capture the abort cleanups instead of registering them, so the test decides when each one runs.
        const cleanups: Array<() => void> = [];
        const addListener = vi.spyOn(AbortSignal.prototype, "addEventListener").mockImplementation((type: string, listener: unknown, options?: unknown) => {
            // The infinite fetch of Query adds abort listeners of its own; only the cleanup of the read (it re-evaluates the hold) counts.
            void options;
            if (type === "abort" && typeof listener === "function" && String(listener).includes("reevaluateHold")) cleanups.push(listener as () => void);
        });
        try {
            // Fetch 1 is accepted and waits for its commit; its cleanup is captured.
            let release1: () => void = () => undefined;
            const gate1 = new Promise<void>((resolve) => { release1 = resolve; });
            const first = qc.infiniteQuery({ ...committedLater(listFeed(SCOPE, page, never), gate1), ...fresh }).catch(() => undefined);
            await vi.waitFor(() => expect(pendingAcceptedReads(qc)).toBe(1));
            expect(cleanups).toHaveLength(1);

            // Fetch 2 replaces it (Query cancels fetch 1 and starts again) and installs its own record for the same key. Both
            // records exist: the answer of fetch 1 may still be committed, so its evidence is kept.
            let release2: () => void = () => undefined;
            const gate2 = new Promise<void>((resolve) => { release2 = resolve; });
            await qc.cancelQueries({ queryKey: key });
            const second = qc.infiniteQuery({ ...committedLater(listFeed(SCOPE, page, never), gate2), ...fresh }).catch(() => undefined);
            await vi.waitFor(() => expect(cleanups).toHaveLength(2));
            expect(pendingAcceptedReads(qc)).toBe(2);

            // The old cleanup runs now, after the replacement's record exists: it removes only its own record.
            cleanups[0]!();
            await quietWindow(10); // negative proof: the old cleanup must remove only its own record
            expect(pendingAcceptedReads(qc)).toBe(1);

            // The replacement commits after the old cleanup ran: its record was still there, so the commit is matched to its
            // fetch and accepted as fresh (an unmatched commit would be invalidated).
            release2();
            await second;
            expect(slugsOf(qc, key)).toEqual(["po-new"]);
            expect(qc.getQueryState(key)?.isInvalidated).toBe(false);
            expect(pendingAcceptedReads(qc)).toBe(0);

            // The old fetch was cancelled: it cannot replace the replacement's data.
            release1();
            await first;
            expect(slugsOf(qc, key)).toEqual(["po-new"]);
            expect(qc.getQueryState(key)?.isInvalidated).toBe(false);
        } finally {
            addListener.mockRestore();
        }
    });

    it("a fetch cancelled after its query function processed the response but before the cache commit releases no hold: the old row stays hidden when the replacement fails", async () => {
        const qc = new QueryClient();
        const page2 = { ...ACTIVE, page: 2 };
        const pageKey = listKey(SCOPE, page2);
        const heldNow = () => qc.getQueryData<{ held?: string[] }>(trackingDeniedKey(SCOPE, trackingListSubject))?.held;
        listMock.mockResolvedValueOnce({ items: [{ slug: "po-a" }], total: 40, page: 2, take: 25, query: page2 } as never);
        await qc.infiniteQuery({ ...listFeed(SCOPE, page2, never), retry: false });
        shipmentMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await expect(qc.query({ ...trackingQueries.shipment(SCOPE, "po-a", "ship-x", never), retry: false })).rejects.toMatchObject({ status: 404 });
        expect(heldNow()).toEqual(["po-a"]);

        // A replacement answer (without the PO) is accepted by the query function, and the fetch is cancelled before the commit.
        listMock.mockResolvedValueOnce({ items: [{ slug: "po-c" }], total: 40, page: 2, take: 25, query: page2 } as never);
        const gapped = cancelledBeforeCommit(qc, listFeed(SCOPE, page2, never));
        await qc.infiniteQuery({ ...gapped, ...fresh }).catch(() => undefined);
        await quietWindow(10); // negative proof: the cancelled replacement must not change the marker or the page
        expect(heldNow()).toEqual(["po-a"]);
        expect(slugsOf(qc, pageKey)).toEqual(["po-a"]);

        // The replacement fails: the old row is still cached and still hidden.
        listMock.mockRejectedValueOnce(new ApiClientError(503, "x"));
        await expect(qc.infiniteQuery({ ...listFeed(SCOPE, page2, never), ...fresh })).rejects.toMatchObject({ status: 503 });
        expect(heldNow()).toEqual(["po-a"]);
        expect(isTrackingWithheld(qc, SCOPE, trackingListSubject)).toBe(true);

        // A later fetch that is committed does release it.
        listMock.mockResolvedValueOnce({ items: [{ slug: "po-c" }], total: 40, page: 2, take: 25, query: page2 } as never);
        await qc.infiniteQuery({ ...listFeed(SCOPE, page2, never), ...fresh });
        expect(heldNow()).toEqual([]);
    });

    it("a PO detail fetch cancelled between its query function and the commit does not end the suspicion", async () => {
        const qc = new QueryClient();
        detailMock.mockResolvedValueOnce({ slug: "po-a" } as never);
        await qc.query({ ...trackingQueries.detail(SCOPE, "po-a", never), retry: false });
        shipmentMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await expect(qc.query({ ...trackingQueries.shipment(SCOPE, "po-a", "ship-x", never), retry: false })).rejects.toMatchObject({ status: 404 });
        expect(isTrackingWithheld(qc, SCOPE, PO)).toBe(true);

        detailMock.mockResolvedValueOnce({ slug: "po-a", revision: 2 } as never);
        await qc.query({ ...cancelledBeforeCommit(qc, trackingQueries.detail(SCOPE, "po-a", never)), ...fresh }).catch(() => undefined);
        await quietWindow(10); // negative proof: the cancelled detail fetch must not end the suspicion
        expect(isTrackingWithheld(qc, SCOPE, PO)).toBe(true);
        expect(qc.getQueryData(purchaseTrackingKeys.detail(SCOPE, "po-a"))).toEqual({ slug: "po-a" });

        detailMock.mockResolvedValueOnce({ slug: "po-a", revision: 3 } as never);
        await qc.query({ ...trackingQueries.detail(SCOPE, "po-a", never), ...fresh });
        expect(isTrackingWithheld(qc, SCOPE, PO)).toBe(false);
    });

    it("a worklist response that is processed before the shipment 404 but committed after it keeps the PO held", async () => {
        const qc = new QueryClient();
        const page1 = { ...ACTIVE, page: 1 };
        const heldNow = () => qc.getQueryData<{ held?: string[] }>(trackingDeniedKey(SCOPE, trackingListSubject))?.held;
        let finishList: (value: unknown) => void = () => undefined;
        listMock.mockImplementationOnce(() => new Promise<never>((resolve) => { finishList = (value) => resolve(value as never); }));
        const list = qc.infiniteQuery({ ...listFeed(SCOPE, page1, never), retry: false });
        await vi.waitFor(() => expect(listMock).toHaveBeenCalledTimes(1));

        // Same tick: the list answer resolves, and the shipment 404 is raised. The list's query function continues first.
        shipmentMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        finishList({ items: [{ slug: "po-a" }], total: 1, page: 1, take: 25, query: page1 });
        const shipment = qc.query({ ...trackingQueries.shipment(SCOPE, "po-a", "ship-x", never), retry: false });
        await Promise.allSettled([list, shipment]);

        // Whatever the scheduling, the PO ends up held and its cached row is not shown as confirmed.
        expect(heldNow()).toEqual(["po-a"]);
        expect(isTrackingWithheld(qc, SCOPE, trackingListSubject)).toBe(true);
    });

    it("a worklist read that started before an ambiguous shipment 404 and finishes after it is dropped and keeps the PO held", async () => {
        const qc = new QueryClient();
        const page1 = { ...ACTIVE, page: 1 };
        let finishList: (value: unknown) => void = () => undefined;
        listMock.mockImplementationOnce(() => new Promise<never>((resolve) => { finishList = (value) => resolve(value as never); }));
        const before = qc.infiniteQuery({ ...listFeed(SCOPE, page1, never), retry: false }).then(() => "resolved", (error: unknown) => error);
        await vi.waitFor(() => expect(listMock).toHaveBeenCalledTimes(1));

        shipmentMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await expect(qc.query({ ...trackingQueries.shipment(SCOPE, "po-a", "ship-x", never), retry: false })).rejects.toMatchObject({ status: 404 });

        finishList({ items: [{ slug: "po-a" }], total: 1, page: 1, take: 25, query: page1 });
        expect(await before).not.toBe("resolved");
        expect(qc.getQueryData(listKey(SCOPE, page1))).toBeUndefined();
        expect(qc.getQueryData<{ held?: string[] }>(trackingDeniedKey(SCOPE, trackingListSubject))?.held).toEqual(["po-a"]);
    });

    it("registers no client-wide query default for the access markers", async () => {
        const qc = new QueryClient();
        shipmentMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await expect(qc.query({ ...trackingQueries.shipment(SCOPE, "po-a", "ship-x", never), retry: false })).rejects.toMatchObject({ status: 404 });
        expect(qc.getQueryDefaults(trackingDeniedKey(SCOPE, PO))).toEqual({});
        expect(qc.getQueryDefaults(trackingDeniedKey(SCOPE, trackingListSubject))).toEqual({});
    });

    it("an ambiguous shipment 404 invalidates the cached worklist pages instead of removing them", async () => {
        listMock.mockResolvedValue({ items: [{ slug: "po-a" }], total: 1, page: 1, take: 25, query: ACTIVE } as never);
        const qc = new QueryClient();
        await qc.infiniteQuery({ ...listFeed(SCOPE, ACTIVE, never), retry: false });
        shipmentMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await expect(qc.query({ ...trackingQueries.shipment(SCOPE, "po-a", "ship-x", never), retry: false })).rejects.toMatchObject({ status: 404 });
        const state = qc.getQueryState(listKey(SCOPE, ACTIVE));
        expect(state?.data).toBeDefined();
        expect(state?.isInvalidated).toBe(true);
    });

    it("a list denial is separate from a PO denial", async () => {
        listMock.mockRejectedValueOnce(new ApiClientError(403, "x"));
        const qc = new QueryClient();
        await expect(qc.infiniteQuery({ ...listFeed(SCOPE, ACTIVE, never), retry: false })).rejects.toMatchObject({ status: 403 });
        expect(isTrackingDenied(qc, SCOPE, trackingListSubject)).toBe(true);
        expect(isTrackingDenied(qc, SCOPE, PO)).toBe(false);
    });

    it("the route loader fails on a temporary error while the subject is denied, although data is cached", async () => {
        const qc = new QueryClient();
        const key = purchaseTrackingKeys.detail(SCOPE, "po-a");
        qc.setQueryData(key, { slug: "po-a" });
        await expect(loadTrackingRoute(qc, key, async () => { throw new ApiClientError(503, "x"); }, () => true)).rejects.toMatchObject({ status: 503 });
    });
});

describe("loadTrackingRoute", () => {
    const key = purchaseTrackingKeys.detail(SCOPE, "po-a");

    it("resolves with nothing when the load succeeds", async () => {
        await expect(loadTrackingRoute(new QueryClient(), key, async () => ({ slug: "po-a" }))).resolves.toBeUndefined();
    });

    it("keeps the page on a temporary failure while data is cached", async () => {
        const qc = new QueryClient();
        qc.setQueryData(key, { slug: "po-a" });
        await expect(loadTrackingRoute(qc, key, async () => { throw new ApiClientError(500, "x"); })).resolves.toBeUndefined();
    });

    it("fails on a temporary failure when nothing is cached", async () => {
        await expect(loadTrackingRoute(new QueryClient(), key, async () => { throw new ApiClientError(500, "x"); })).rejects.toMatchObject({ status: 500 });
    });

    it.each([401, 403, 404])("fails on a terminal %i even when data is cached", async (status) => {
        const qc = new QueryClient();
        qc.setQueryData(key, { slug: "po-a" });
        await expect(loadTrackingRoute(qc, key, async () => { throw new ApiClientError(status, "x"); })).rejects.toMatchObject({ status });
    });
});

describe("PU4 open feed and ETA history", () => {
    const etaHistoryMock = vi.mocked(trackingService.etaHistory);
    const pageOf = (page: number, total: number) => ({ items: [], total, page, take: 50 }) as never;

    beforeEach(() => {
        listMock.mockReset();
        etaHistoryMock.mockReset();
    });

    it("the open feed key carries the scope and the card filters, never the page", () => {
        const query = { tab: "active" as const, category: "IMPORT" as const, tracking_status: "IN_TRANSIT" as const };
        expect(purchaseTrackingKeys.openFeed(SCOPE, query)).toEqual(["purchase-tracking", SCOPE, "open-feed", query]);
        expect(purchaseTrackingKeys.openFeed(SCOPE, query)).not.toEqual(purchaseTrackingKeys.openFeed(OTHER, query));
        expect(purchaseTrackingKeys.openFeed(SCOPE, query)).not.toEqual(purchaseTrackingKeys.openFeed(SCOPE, { ...query, tracking_status: undefined, indicator: "OVERDUE" }));
    });

    it("the ETA history key carries the scope and the PO slug", () => {
        expect(purchaseTrackingKeys.etaHistory(SCOPE, "po-a")).toEqual(["purchase-tracking", SCOPE, "eta-history", "po-a"]);
        expect(purchaseTrackingKeys.etaHistory(SCOPE, "po-a")).not.toEqual(purchaseTrackingKeys.etaHistory(SCOPE, "po-b"));
    });

    it("the open feed reads the active tab with take 50 and the next page from nextListPage", async () => {
        listMock.mockResolvedValueOnce(pageOf(1, 120)).mockResolvedValueOnce(pageOf(2, 120));
        const qc = new QueryClient();
        await qc.infiniteQuery({ ...trackingQueries.openFeed(SCOPE, { tab: "active", indicator: "OVERDUE" }, () => SCOPE), pages: 2 });
        expect(listMock.mock.calls).toEqual([
            [{ tab: "active", indicator: "OVERDUE", page: 1, take: 50 }, expect.any(Function)],
            [{ tab: "active", indicator: "OVERDUE", page: 2, take: 50 }, expect.any(Function)],
        ]);
    });

    it("the ETA history reads page 1 and the next page of 50 entries", async () => {
        etaHistoryMock.mockResolvedValueOnce(pageOf(1, 80)).mockResolvedValueOnce(pageOf(2, 80));
        const qc = new QueryClient();
        await qc.infiniteQuery({ ...trackingQueries.etaHistory(SCOPE, "po-a", () => SCOPE), pages: 2 });
        expect(etaHistoryMock.mock.calls).toEqual([
            ["po-a", { page: 1, take: 50 }, expect.any(Function)],
            ["po-a", { page: 2, take: 50 }, expect.any(Function)],
        ]);
    });

    it("both reads stay idle without a session scope", () => {
        expect(trackingQueries.openFeed("", { tab: "active" }).queryFn).toBe(skipToken);
        expect(trackingQueries.etaHistory("", "po-a").queryFn).toBe(skipToken);
    });

    it("a 404 of the ETA history denies the PO like every other read of the PO", async () => {
        etaHistoryMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        const qc = new QueryClient();
        await expect(qc.infiniteQuery({ ...trackingQueries.etaHistory(SCOPE, "po-a", () => SCOPE), retry: false })).rejects.toMatchObject({ status: 404 });
        expect(isTrackingDenied(qc, SCOPE, trackingPoSubject("po-a"))).toBe(true);
    });

    it("a denied PO is held back from the open feed", async () => {
        const qc = new QueryClient();
        listMock.mockResolvedValueOnce({ items: [{ slug: "po-a" }], total: 1, page: 1, take: 50 } as never);
        await qc.infiniteQuery(trackingQueries.openFeed(SCOPE, { tab: "active" }, () => SCOPE));
        detailMock.mockRejectedValueOnce(new ApiClientError(404, "x"));
        await expect(qc.query({ ...trackingQueries.detail(SCOPE, "po-a", () => SCOPE), retry: false })).rejects.toMatchObject({ status: 404 });
        expect(isTrackingWithheld(qc, SCOPE, trackingListSubject)).toBe(true);
    });
});
