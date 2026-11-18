import { describe, expect, it, vi, beforeEach } from "vitest";
import { QueryClient } from "@tanstack/react-query";

vi.mock("@/features/purchase/tracking/tracking.service", () => ({
    list: vi.fn(),
    detail: vi.fn(),
    shipments: vi.fn(),
    shipment: vi.fn(),
    changes: vi.fn(),
}));

import * as trackingService from "@/features/purchase/tracking/tracking.service";
import { purchaseTrackingKeys, trackingQueries } from "@/features/purchase/tracking/tracking.queries";

const listMock = vi.mocked(trackingService.list);
const detailMock = vi.mocked(trackingService.detail);
const shipmentsMock = vi.mocked(trackingService.shipments);
const shipmentMock = vi.mocked(trackingService.shipment);
const changesMock = vi.mocked(trackingService.changes);

beforeEach(() => {
    for (const mock of [listMock, detailMock, shipmentsMock, shipmentMock, changesMock]) mock.mockReset();
});

describe("purchaseTrackingKeys", () => {
    it("scopes every key under the purchase-tracking root", () => {
        const query = { tab: "active" as const, page: 1, take: 25 };
        expect(purchaseTrackingKeys.list(query)).toEqual(["purchase-tracking", "list", query]);
        expect(purchaseTrackingKeys.detail("po-a")).toEqual(["purchase-tracking", "detail", "po-a"]);
        expect(purchaseTrackingKeys.shipments("po-a", { page: 1, take: 10 })).toEqual([
            "purchase-tracking", "shipments", "po-a", { page: 1, take: 10 },
        ]);
        expect(purchaseTrackingKeys.shipment("po-a", "ship-a")).toEqual(["purchase-tracking", "shipment", "po-a", "ship-a"]);
        expect(purchaseTrackingKeys.changes("po-a", { page: 2, take: 25 })).toEqual([
            "purchase-tracking", "changes", "po-a", { page: 2, take: 25 },
        ]);
    });

    it("keeps the active and history tabs in separate cache entries", () => {
        const active = purchaseTrackingKeys.list({ tab: "active", page: 1, take: 25 });
        const history = purchaseTrackingKeys.list({ tab: "history", page: 1, take: 25 });
        expect(active).not.toEqual(history);
    });
});

describe("trackingQueries", () => {
    it("builds canonical factories whose keys match the key builders", () => {
        const query = { tab: "history" as const, page: 3, take: 25 };
        expect(trackingQueries.list(query).queryKey).toEqual(purchaseTrackingKeys.list(query));
        expect(trackingQueries.detail("po-a").queryKey).toEqual(purchaseTrackingKeys.detail("po-a"));
        expect(trackingQueries.shipments("po-a", { page: 1, take: 10 }).queryKey).toEqual(
            purchaseTrackingKeys.shipments("po-a", { page: 1, take: 10 }),
        );
        expect(trackingQueries.shipment("po-a", "ship-a").queryKey).toEqual(purchaseTrackingKeys.shipment("po-a", "ship-a"));
        expect(trackingQueries.changes("po-a", { page: 1, take: 25 }).queryKey).toEqual(
            purchaseTrackingKeys.changes("po-a", { page: 1, take: 25 }),
        );
    });

    it("delegates the list to the service with the exact query", async () => {
        const page = { items: [], total: 0, page: 2, take: 25, query: { tab: "active", page: 2, take: 25 } };
        listMock.mockResolvedValueOnce(page as never);
        const qc = new QueryClient();
        const query = { tab: "active" as const, page: 2, take: 25 };
        await expect(qc.fetchQuery(trackingQueries.list(query))).resolves.toEqual(page);
        expect(listMock).toHaveBeenCalledWith(query);
    });

    it("keeps the previous list page while the next page loads", () => {
        expect(trackingQueries.list({ tab: "active", page: 1, take: 25 }).placeholderData).toBeTypeOf("function");
    });

    it("delegates detail, shipments, shipment and changes to the service", async () => {
        detailMock.mockResolvedValueOnce({ slug: "po-a" } as never);
        shipmentsMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 10 } as never);
        shipmentMock.mockResolvedValueOnce({ slug: "ship-a" } as never);
        changesMock.mockResolvedValueOnce({ items: [], total: 0, page: 1, take: 25 } as never);
        const qc = new QueryClient();
        await qc.fetchQuery(trackingQueries.detail("po-a"));
        await qc.fetchQuery(trackingQueries.shipments("po-a", { page: 1, take: 10 }));
        await qc.fetchQuery(trackingQueries.shipment("po-a", "ship-a"));
        await qc.fetchQuery(trackingQueries.changes("po-a", { page: 1, take: 25 }));
        expect(detailMock).toHaveBeenCalledWith("po-a");
        expect(shipmentsMock).toHaveBeenCalledWith("po-a", { page: 1, take: 10 });
        expect(shipmentMock).toHaveBeenCalledWith("po-a", "ship-a");
        expect(changesMock).toHaveBeenCalledWith("po-a", { page: 1, take: 25 });
    });
});
