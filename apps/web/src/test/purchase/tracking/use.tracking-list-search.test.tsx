/** @vitest-environment jsdom */
import { describe, test, expect, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { deliveryDetailSearchForItem, parseDeliveryDetailSearch, parseTrackingDetailSearch } from "@/features/purchase/tracking/tracking-search";

const router = vi.hoisted(() => ({ searchStr: "" }));

vi.mock("@tanstack/react-router", () => ({
    getRouteApi: () => ({ useSearch: vi.fn(), useNavigate: vi.fn() }),
    useRouter: vi.fn(),
    useRouterState: ({ select }: { select: (state: { location: { searchStr: string } }) => unknown }) => select({ location: { searchStr: router.searchStr } }),
}));

import { useTrackingListSearch } from "@/features/purchase/tracking/use.tracking";

describe("useTrackingListSearch", () => {
    test("a hand-written ?search=1e3 on a detail route keeps the text for the link back to the list", () => {
        router.searchStr = "?search=1e3";
        const { result } = renderHook(() => useTrackingListSearch({ search: "1000" }));
        expect(result.current.search).toBe("1e3");
    });

    test("a URL without a search parameter leaves the parsed search unchanged", () => {
        router.searchStr = "?tab=history";
        const parsed = { tab: "history" } as const;
        const { result } = renderHook(() => useTrackingListSearch(parsed));
        expect(result.current).toEqual(parsed);
    });

    test("a detail link without a tab keeps the tab absent: the back link decides it by the PO status", () => {
        router.searchStr = "";
        const { result } = renderHook(() => useTrackingListSearch({}));
        expect(result.current).toEqual({});
    });

    test("a link from outside the feature with the older list search (tab active, a page) opens the tab PO Terbuka without a page", () => {
        router.searchStr = "";
        const parsed = parseTrackingDetailSearch({ tab: "active", page: 1, take: 25 });
        const { result } = renderHook(() => useTrackingListSearch(parsed));
        expect(result.current).toEqual({ tab: "open" });
    });
});

describe("parseTrackingDetailSearch (links from the PO detail and the QC incoming)", () => {
    test("maps the old tab active to PO Terbuka and drops the page and the page size", () => {
        expect(parseTrackingDetailSearch({ tab: "active", page: 3, take: 25 })).toEqual({ tab: "open" });
    });

    test("keeps history and the filters", () => {
        expect(parseTrackingDetailSearch({ tab: "history", category: "LOCAL", status: "CANCELLED", page: 2 })).toEqual({ tab: "history", category: "LOCAL", status: "CANCELLED" });
    });

    test("an empty search stays empty: the back link decides the tab by the PO status", () => {
        expect(parseTrackingDetailSearch({})).toEqual({});
    });

    test("an old link with from=delivery opens PO Tracking: the origin keys are dropped", () => {
        expect(parseTrackingDetailSearch({ from: "delivery", deliveryTab: "all", category: "LOCAL", search: "BL" })).toEqual({ category: "LOCAL", search: "BL" });
    });
});

describe("parseDeliveryDetailSearch (PO Delivery detail, from the PO Delivery list and the PO Delivery button)", () => {
    test("keeps the list search and the item slug", () => {
        expect(parseDeliveryDetailSearch({ tab: "all", category: "LOCAL", search: "BL", item: "item-a" })).toEqual({ tab: "all", category: "LOCAL", search: "BL", item: "item-a" });
    });

    test("a hand-edited link opens with defaults: unknown tab, category, empty or non-text item are dropped", () => {
        expect(parseDeliveryDetailSearch({ tab: "x", category: "NOPE", item: "" })).toEqual({ tab: "in_transit" });
        expect(parseDeliveryDetailSearch({ item: 12 })).toEqual({ tab: "in_transit" });
        expect(parseDeliveryDetailSearch(undefined)).toEqual({ tab: "in_transit" });
    });
});

describe("deliveryDetailSearchForItem", () => {
    test("carries the item and the category, and the default tab", () => {
        expect(deliveryDetailSearchForItem("item-a", "IMPORT")).toEqual({ tab: "in_transit", category: "IMPORT", item: "item-a" });
        expect(deliveryDetailSearchForItem(undefined, undefined)).toEqual({ tab: "in_transit" });
    });
});
