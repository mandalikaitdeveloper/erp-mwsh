import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { QueryClient } from "@tanstack/react-query";

vi.mock("@/features/purchase/tracking/tracking.service", () => ({
    list: vi.fn(),
    detail: vi.fn(),
    shipments: vi.fn(),
    shipment: vi.fn(),
    changes: vi.fn(),
}));

import * as trackingService from "@/features/purchase/tracking/tracking.service";
import { TRACKING_PO_STALE_MS, loadTrackingRoute, purchaseTrackingKeys, trackingQueries } from "@/features/purchase/tracking/tracking.queries";
import { ApiClientError } from "@/lib/api";

const listMock = vi.mocked(trackingService.list);
const detailMock = vi.mocked(trackingService.detail);
const shipmentsMock = vi.mocked(trackingService.shipments);
const shipmentMock = vi.mocked(trackingService.shipment);
const changesMock = vi.mocked(trackingService.changes);

const SCOPE = "u1.own.0.abc";
const OTHER = "u2.own.0.xyz";
const ACTIVE = { tab: "active" as const, page: 1, take: 25 };

beforeEach(() => {
    for (const mock of [listMock, detailMock, shipmentsMock, shipmentMock, changesMock]) mock.mockReset();
});
afterEach(() => {
    vi.useRealTimers();
});

describe("purchaseTrackingKeys", () => {
    it("puts the authorization scope right after the root of every key", () => {
        expect(purchaseTrackingKeys.list(SCOPE, ACTIVE)).toEqual(["purchase-tracking", SCOPE, "list", ACTIVE]);
        expect(purchaseTrackingKeys.detail(SCOPE, "po-a")).toEqual(["purchase-tracking", SCOPE, "detail", "po-a"]);
        expect(purchaseTrackingKeys.shipments(SCOPE, "po-a", { page: 1, take: 10 })).toEqual(["purchase-tracking", SCOPE, "shipments", "po-a", { page: 1, take: 10 }]);
        expect(purchaseTrackingKeys.shipment(SCOPE, "po-a", "ship-a")).toEqual(["purchase-tracking", SCOPE, "shipment", "po-a", "ship-a"]);
        expect(purchaseTrackingKeys.changes(SCOPE, "po-a", { page: 2, take: 25 })).toEqual(["purchase-tracking", SCOPE, "changes", "po-a", { page: 2, take: 25 }]);
    });

    it("keeps accounts, tabs and POs in separate cache entries", () => {
        expect(purchaseTrackingKeys.list(SCOPE, ACTIVE)).not.toEqual(purchaseTrackingKeys.list(OTHER, ACTIVE));
        expect(purchaseTrackingKeys.list(SCOPE, ACTIVE)).not.toEqual(purchaseTrackingKeys.list(SCOPE, { ...ACTIVE, tab: "history" }));
        expect(purchaseTrackingKeys.shipments(SCOPE, "po-a", { page: 1, take: 10 })).not.toEqual(purchaseTrackingKeys.shipments(SCOPE, "po-b", { page: 1, take: 10 }));
    });
});

describe("trackingQueries", () => {
    it("builds factories whose keys match the key builders", () => {
        expect(trackingQueries.list(SCOPE, ACTIVE).queryKey).toEqual(purchaseTrackingKeys.list(SCOPE, ACTIVE));
        expect(trackingQueries.detail(SCOPE, "po-a").queryKey).toEqual(purchaseTrackingKeys.detail(SCOPE, "po-a"));
        expect(trackingQueries.shipments(SCOPE, "po-a", { page: 1, take: 10 }).queryKey).toEqual(purchaseTrackingKeys.shipments(SCOPE, "po-a", { page: 1, take: 10 }));
        expect(trackingQueries.shipment(SCOPE, "po-a", "ship-a").queryKey).toEqual(purchaseTrackingKeys.shipment(SCOPE, "po-a", "ship-a"));
        expect(trackingQueries.changes(SCOPE, "po-a", { page: 1, take: 25 }).queryKey).toEqual(purchaseTrackingKeys.changes(SCOPE, "po-a", { page: 1, take: 25 }));
    });

    it("never reuses rows of the previous request as placeholder", () => {
        expect(trackingQueries.list(SCOPE, ACTIVE).placeholderData).toBeUndefined();
        expect(trackingQueries.shipments(SCOPE, "po-a", { page: 1, take: 10 }).placeholderData).toBeUndefined();
        expect(trackingQueries.changes(SCOPE, "po-a", { page: 1, take: 25 }).placeholderData).toBeUndefined();
    });

    it("delegates every read to the service with the exact arguments, one call each", async () => {
        listMock.mockResolvedValueOnce({ items: [], total: 0, page: 2, take: 25, query: { tab: "active", page: 2, take: 25 } } as never);
        detailMock.mockResolvedValueOnce({ slug: "po-a" } as never);
        shipmentsMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 10 } as never);
        shipmentMock.mockResolvedValueOnce({ slug: "ship-a" } as never);
        changesMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25 } as never);
        const qc = new QueryClient();
        await qc.fetchQuery(trackingQueries.list(SCOPE, { ...ACTIVE, page: 2 }));
        await qc.fetchQuery(trackingQueries.detail(SCOPE, "po-a"));
        await qc.fetchQuery(trackingQueries.shipments(SCOPE, "po-a", { page: 1, take: 10 }));
        await qc.fetchQuery(trackingQueries.shipment(SCOPE, "po-a", "ship-a"));
        await qc.fetchQuery(trackingQueries.changes(SCOPE, "po-a", { page: 1, take: 25 }));
        expect(listMock.mock.calls).toEqual([[{ ...ACTIVE, page: 2 }]]);
        expect(detailMock.mock.calls).toEqual([["po-a"]]);
        expect(shipmentsMock.mock.calls).toEqual([["po-a", { page: 1, take: 10 }]]);
        expect(shipmentMock.mock.calls).toEqual([["po-a", "ship-a"]]);
        expect(changesMock.mock.calls).toEqual([["po-a", { page: 1, take: 25 }]]);
    });

    it("stays idle without a session scope and without a shipment slug", () => {
        for (const options of [
            trackingQueries.list("", ACTIVE),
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
        await qc.query(trackingQueries.list(SCOPE, ACTIVE));
        await qc.query(trackingQueries.list(OTHER, ACTIVE));
        expect(listMock).toHaveBeenCalledTimes(2);
    });

    it("refetches a PO list and detail on re-entry after the short stale window (AC9, AC39)", async () => {
        vi.useFakeTimers();
        listMock.mockResolvedValue({ items: [], total: 0, page: 1, take: 25, query: ACTIVE } as never);
        detailMock.mockResolvedValue({ slug: "po-a" } as never);
        const qc = new QueryClient();
        await qc.query(trackingQueries.list(SCOPE, ACTIVE));
        await qc.query(trackingQueries.detail(SCOPE, "po-a"));
        // Loader and component mount together: still fresh, no second request.
        await qc.query(trackingQueries.list(SCOPE, ACTIVE));
        await qc.query(trackingQueries.detail(SCOPE, "po-a"));
        expect(listMock).toHaveBeenCalledTimes(1);
        expect(detailMock).toHaveBeenCalledTimes(1);
        // A later visit, after a receipt reversal or a payment, reads the server again.
        vi.advanceTimersByTime(TRACKING_PO_STALE_MS + 1);
        await qc.query(trackingQueries.list(SCOPE, ACTIVE));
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
