import { describe, expect, it } from "vitest";
import {
    parseDeliverySearch,
    parseTrackingListSearch,
    trackingDeliveryQuery,
    trackingHistoryQuery,
    trackingProductionQuery,
    trackingListSearchForTab,
    withRawSearch,
} from "@/features/purchase/tracking/tracking-search";

describe("parseTrackingListSearch (PO Tracking route, FD04)", () => {
    it("keeps an absent tab absent: the list reads it as Produksi, a detail link decides by PO status", () => {
        expect(parseTrackingListSearch({})).toEqual({});
    });

    it("keeps valid tab, category, status and search, and never a page", () => {
        expect(parseTrackingListSearch({ tab: "history", category: "LOCAL", status: "CANCELLED", search: " PO-1 ", page: "3", take: 10 })).toEqual({
            tab: "history",
            category: "LOCAL",
            status: "CANCELLED",
            search: "PO-1",
        });
    });

    it("keeps the Produksi tab with category and search, and drops a status (only Riwayat has it)", () => {
        expect(parseTrackingListSearch({ tab: "production", category: "IMPORT", status: "RECEIVED", search: "RM-01" })).toEqual({
            tab: "production",
            category: "IMPORT",
            search: "RM-01",
        });
    });

    it("drops a status that is not a history status, instead of failing the route", () => {
        expect(parseTrackingListSearch({ tab: "history", status: "ORDERED" })).toEqual({ tab: "history" });
    });

    it("keeps a numeric search that the router parsed as a number", () => {
        expect(parseTrackingListSearch({ search: 123 })).toEqual({ search: "123" });
        expect(parseTrackingListSearch({ search: 0 })).toEqual({ search: "0" });
    });

    it("falls back to nothing for unknown values, and the old Aktif tab", () => {
        expect(parseTrackingListSearch({ tab: "active", category: "X", search: "" })).toEqual({});
        expect(parseTrackingListSearch({ tab: "other" })).toEqual({});
    });

    it("drops a search above 100 characters", () => {
        expect(parseTrackingListSearch({ search: "x".repeat(101) })).toEqual({});
    });
});

describe("parseDeliverySearch (PO Delivery route)", () => {
    it("defaults to the tab Dalam Perjalanan", () => {
        expect(parseDeliverySearch({})).toEqual({ tab: "in_transit" });
    });

    it("keeps tab, category and search", () => {
        expect(parseDeliverySearch({ tab: "all", category: "FRAGRANCE", search: " BL-778 ", page: 4 })).toEqual({
            tab: "all",
            category: "FRAGRANCE",
            search: "BL-778",
        });
    });

    it("falls back to the default tab and drops an unknown category", () => {
        expect(parseDeliverySearch({ tab: "late", category: "X" })).toEqual({ tab: "in_transit" });
    });
});

describe("withRawSearch", () => {
    it("takes the search text as written in the URL, for both routes", () => {
        expect(withRawSearch({ tab: "history" as const, search: undefined }, "?search=1e3")).toEqual({ tab: "history", search: "1e3" });
        expect(withRawSearch({ tab: "all" as const, search: "x" }, "?tab=%22all%22")).toEqual({ tab: "all", search: "x" });
    });
});

describe("trackingListSearchForTab", () => {
    it("clears the status when the tab leaves Riwayat, and keeps category and search", () => {
        const current = parseTrackingListSearch({ tab: "history", status: "CANCELLED", category: "IMPORT", search: "PO" });
        expect(trackingListSearchForTab(current, "production")).toEqual({ tab: "production", category: "IMPORT", search: "PO" });
    });

    it("keeps the status when the tab does not change", () => {
        const current = parseTrackingListSearch({ tab: "history", status: "CANCELLED" });
        expect(trackingListSearchForTab(current, "history")).toEqual({ tab: "history", status: "CANCELLED" });
    });
});

describe("feed queries of the URL search", () => {
    it("the production feed takes category and search only", () => {
        expect(trackingProductionQuery({ tab: "production", category: "LOCAL", search: "RM", status: undefined })).toEqual({ category: "LOCAL", search: "RM" });
        expect(trackingProductionQuery({})).toEqual({});
    });

    it("the history feed is the history tab of the PO list with its filters", () => {
        expect(trackingHistoryQuery({ tab: "history", category: "LOCAL", status: "CANCELLED", search: "PO" })).toEqual({
            tab: "history",
            category: "LOCAL",
            status: "CANCELLED",
            search: "PO",
        });
        expect(trackingHistoryQuery({ tab: "history" })).toEqual({ tab: "history" });
    });

    it("the delivery feed carries the tab", () => {
        expect(trackingDeliveryQuery({ tab: "all", search: "BL" })).toEqual({ tab: "all", search: "BL" });
    });
});
