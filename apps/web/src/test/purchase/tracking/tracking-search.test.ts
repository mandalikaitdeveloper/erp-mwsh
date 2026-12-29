import { describe, expect, it } from "vitest";
import {
    parseDeliverySearch,
    parseTrackingDetailSearch,
    parseTrackingListSearch,
    trackingDeliveryQuery,
    trackingHistoryQuery,
    trackingOpenQuery,
    trackingProductionQuery,
    trackingListSearchForTab,
    withRawSearch,
} from "@/features/purchase/tracking/tracking-search";

describe("parseTrackingListSearch (PO Tracking route, FD04)", () => {
    it("opens the tab PO Terbuka without a tab, and for the old tab active (AC30)", () => {
        expect(parseTrackingListSearch({})).toEqual({ tab: "open" });
        expect(parseTrackingListSearch({ tab: "active" })).toEqual({ tab: "open" });
        expect(parseTrackingListSearch({ tab: "other" })).toEqual({ tab: "open" });
    });

    it("keeps the card filter tracking_status of an open tab and drops one of another tab (AC8)", () => {
        expect(parseTrackingListSearch({ tab: "open", tracking_status: "IN_TRANSIT" })).toEqual({ tab: "open", tracking_status: "IN_TRANSIT" });
        expect(parseTrackingListSearch({ tracking_status: "PARTIALLY_RECEIVED" })).toEqual({ tab: "open", tracking_status: "PARTIALLY_RECEIVED" });
        expect(parseTrackingListSearch({ tab: "open", tracking_status: "COMPLETED" })).toEqual({ tab: "open" });
        expect(parseTrackingListSearch({ tab: "open", tracking_status: "NOPE" })).toEqual({ tab: "open" });
        expect(parseTrackingListSearch({ tab: "production", tracking_status: "IN_TRANSIT" })).toEqual({ tab: "production" });
    });

    it("keeps the indicator filter OVERDUE or UPCOMING_ETA on the open tab only", () => {
        expect(parseTrackingListSearch({ tab: "open", indicator: "OVERDUE" })).toEqual({ tab: "open", indicator: "OVERDUE" });
        expect(parseTrackingListSearch({ indicator: "UPCOMING_ETA" })).toEqual({ tab: "open", indicator: "UPCOMING_ETA" });
        expect(parseTrackingListSearch({ tab: "open", indicator: "PENDING_QC" })).toEqual({ tab: "open" });
        expect(parseTrackingListSearch({ tab: "history", indicator: "OVERDUE" })).toEqual({ tab: "history" });
        expect(parseTrackingListSearch({ tab: "production", indicator: "OVERDUE" })).toEqual({ tab: "production" });
    });

    it("keeps COMPLETED and CANCELLED as tracking_status of the tab Riwayat (the Selesai card, AC8)", () => {
        expect(parseTrackingListSearch({ tab: "history", tracking_status: "COMPLETED" })).toEqual({ tab: "history", tracking_status: "COMPLETED" });
        expect(parseTrackingListSearch({ tab: "history", tracking_status: "CANCELLED" })).toEqual({ tab: "history", tracking_status: "CANCELLED" });
        expect(parseTrackingListSearch({ tab: "history", tracking_status: "IN_TRANSIT" })).toEqual({ tab: "history" });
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
        expect(parseTrackingListSearch({ search: 123 })).toEqual({ tab: "open", search: "123" });
        expect(parseTrackingListSearch({ search: 0 })).toEqual({ tab: "open", search: "0" });
    });

    it("falls back to the open tab for unknown values, and the old Aktif tab", () => {
        expect(parseTrackingListSearch({ tab: "active", category: "X", search: "" })).toEqual({ tab: "open" });
        expect(parseTrackingListSearch({ tab: "other" })).toEqual({ tab: "open" });
    });

    it("drops a search above 100 characters", () => {
        expect(parseTrackingListSearch({ search: "x".repeat(101) })).toEqual({ tab: "open" });
    });
});

describe("parseTrackingDetailSearch (PU4)", () => {
    it("maps the old tab active to the open tab and keeps an absent tab absent", () => {
        expect(parseTrackingDetailSearch({ tab: "active", page: 1, take: 25 })).toEqual({ tab: "open" });
        expect(parseTrackingDetailSearch({})).toEqual({});
    });

    it("keeps the card filter of the visit", () => {
        expect(parseTrackingDetailSearch({ tab: "open", category: "LOCAL", indicator: "OVERDUE" })).toEqual({ tab: "open", category: "LOCAL", indicator: "OVERDUE" });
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

    it("clears the card filter and the status filter on a tab change (ui.md → List state in URL)", () => {
        const open = parseTrackingListSearch({ tab: "open", category: "IMPORT", tracking_status: "IN_TRANSIT" });
        expect(trackingListSearchForTab(open, "history")).toEqual({ tab: "history", category: "IMPORT" });
        const overdue = parseTrackingListSearch({ indicator: "OVERDUE", search: "PO" });
        expect(trackingListSearchForTab(overdue, "production")).toEqual({ tab: "production", search: "PO" });
        const history = parseTrackingListSearch({ tab: "history", tracking_status: "COMPLETED" });
        expect(trackingListSearchForTab(history, "open")).toEqual({ tab: "open" });
    });

    it("keeps the card filter when the tab does not change", () => {
        const open = parseTrackingListSearch({ tracking_status: "IN_TRANSIT" });
        expect(trackingListSearchForTab(open, "open")).toEqual({ tab: "open", tracking_status: "IN_TRANSIT" });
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

    it("the history feed carries tracking_status of the Selesai card", () => {
        expect(trackingHistoryQuery({ tab: "history", tracking_status: "COMPLETED" })).toEqual({ tab: "history", tracking_status: "COMPLETED" });
    });

    it("the open feed is the active tab of the PO list with the card filter and no status", () => {
        expect(trackingOpenQuery({ tab: "open", category: "LOCAL", tracking_status: "IN_TRANSIT", search: "BL" })).toEqual({
            tab: "active",
            category: "LOCAL",
            tracking_status: "IN_TRANSIT",
            search: "BL",
        });
        expect(trackingOpenQuery({ indicator: "OVERDUE" })).toEqual({ tab: "active", indicator: "OVERDUE" });
        expect(trackingOpenQuery({})).toEqual({ tab: "active" });
    });

    it("the delivery feed carries the tab", () => {
        expect(trackingDeliveryQuery({ tab: "all", search: "BL" })).toEqual({ tab: "all", search: "BL" });
    });
});
