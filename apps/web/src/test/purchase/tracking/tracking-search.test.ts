import { describe, expect, it } from "vitest";
import { parseTrackingSearch, trackingSearchForTab } from "@/features/purchase/tracking/tracking-search";

describe("parseTrackingSearch", () => {
    it("defaults to the Aktif tab on the first page", () => {
        expect(parseTrackingSearch({})).toEqual({ tab: "active", page: 1, take: 25 });
    });

    it("keeps valid tab, category, status, search and page", () => {
        expect(parseTrackingSearch({ tab: "history", category: "LOCAL", status: "CANCELLED", search: " PO-1 ", page: "3" })).toEqual({
            tab: "history",
            category: "LOCAL",
            status: "CANCELLED",
            search: "PO-1",
            page: 3,
            take: 25,
        });
    });

    it("drops a status that belongs to the other tab instead of failing the route", () => {
        expect(parseTrackingSearch({ tab: "history", status: "ORDERED" })).toEqual({ tab: "history", page: 1, take: 25 });
        expect(parseTrackingSearch({ tab: "active", status: "RECEIVED", page: 2 })).toEqual({ tab: "active", page: 2, take: 25 });
    });

    it("keeps a numeric search that the router parsed as a number", () => {
        expect(parseTrackingSearch({ search: 123 })).toEqual({ tab: "active", search: "123", page: 1, take: 25 });
        expect(parseTrackingSearch({ search: 0 })).toEqual({ tab: "active", search: "0", page: 1, take: 25 });
    });

    it("falls back to defaults for unknown values", () => {
        expect(parseTrackingSearch({ tab: "other", category: "X", page: "0" })).toEqual({ tab: "active", page: 1, take: 25 });
    });
});

describe("trackingSearchForTab", () => {
    it("clears the status of the previous tab and returns to page 1 (AC16)", () => {
        const current = parseTrackingSearch({ tab: "active", status: "PARTIALLY_RECEIVED", category: "IMPORT", search: "PO", page: 4 });
        expect(trackingSearchForTab(current, "history")).toEqual({ tab: "history", category: "IMPORT", search: "PO", page: 1, take: 25 });
    });

    it("keeps nothing but the page reset when the tab does not change", () => {
        const current = parseTrackingSearch({ tab: "active", status: "ORDERED", page: 4 });
        expect(trackingSearchForTab(current, "active")).toEqual({ tab: "active", status: "ORDERED", page: 1, take: 25 });
    });
});
