import { describe, expect, test } from "vitest";
import {
    PO_LIST_TABS,
    purchaseOrderListTab,
    purchaseOrderFeedQuery,
    purchaseOrderOpenStatus,
    purchaseOrderTabPatch,
    purchaseOrderTabQuery,
    workOrderPeriod,
} from "@/features/purchase/po/po-list-tabs";

describe("purchase list tabs", () => {
    test("preserves number sorting from the all-scope URL", () => {
        expect(purchaseOrderFeedQuery({ scope: "all", sort_by: "po_number", sort_order: "asc" })).toEqual({ scope: "all", sort_by: "po_number", sort_order: "asc" });
    });
    test("preserves the category and number sorting from the all-scope URL", () => {
        expect(purchaseOrderFeedQuery({ category: "LOCAL", scope: "all", sort_by: "po_number", sort_order: "asc" })).toEqual({ category: "LOCAL", scope: "all", sort_by: "po_number", sort_order: "asc" });
    });
    // AC4 (list): the item filter is `item_id` (BR18); the old `rm_slug` filter is gone from the feed query.
    test("sends the item filter as item_id", () => {
        const itemId = "00000000-0000-4000-8000-0000000000a1";
        expect(purchaseOrderFeedQuery({ scope: "all", item_id: itemId })).toMatchObject({ scope: "all", item_id: itemId });
        expect(purchaseOrderFeedQuery({ scope: "all", item_id: itemId })).not.toHaveProperty("rm_slug");
    });
    test("lists the seven tabs in purchase flow order (bugfix 2026-12-02)", () => {
        expect(PO_LIST_TABS.map((tab) => tab.label)).toEqual([
            "Kebutuhan WO", "Draf", "Menunggu Persetujuan", "Terbuka", "Selesai", "Dibatalkan", "Semua",
        ]);
    });

    test("opens Kebutuhan WO by default, and Draf for draft links", () => {
        expect(purchaseOrderListTab({})).toBe("wo");
        expect(purchaseOrderListTab({ status: "DRAFT" })).toBe("draft");
        expect(purchaseOrderListTab({ scope: "draft" })).toBe("draft");
    });

    test.each([
        [{ status: "PENDING_APPROVAL" }, "pending"],
        [{ scope: "open" }, "open"],
        [{ status: "ORDERED" }, "open"],
        [{ status: "PARTIALLY_RECEIVED" }, "open"],
        [{ scope: "lifecycle" }, "open"],
        [{ status: "RECEIVED" }, "received"],
        [{ status: "CANCELLED" }, "cancelled"],
        [{ scope: "all" }, "all"],
    ] as const)("maps %o to %s", (search, tab) => {
        expect(purchaseOrderListTab(search)).toBe(tab);
    });

    test("maps each tab to its document query (api.md status mapping)", () => {
        expect(purchaseOrderTabQuery("wo")).toEqual({});
        expect(purchaseOrderTabQuery("draft")).toEqual({ status: "DRAFT" });
        expect(purchaseOrderTabQuery("pending")).toEqual({ status: "PENDING_APPROVAL" });
        expect(purchaseOrderTabQuery("open")).toEqual({ scope: "open" });
        expect(purchaseOrderTabQuery("received")).toEqual({ status: "RECEIVED" });
        expect(purchaseOrderTabQuery("cancelled")).toEqual({ status: "CANCELLED" });
        expect(purchaseOrderTabQuery("all")).toEqual({ scope: "all" });
    });

    test("a tab patch clears the other scope and status", () => {
        expect(purchaseOrderTabPatch("open")).toEqual({ status: undefined, scope: "open" });
        expect(purchaseOrderTabPatch("pending")).toEqual({ status: "PENDING_APPROVAL", scope: undefined });
        expect(purchaseOrderTabPatch("wo")).toEqual({ status: undefined, scope: undefined });
    });

    test("the per-item query of Terbuka keeps one of its two statuses", () => {
        expect(purchaseOrderOpenStatus({ scope: "open" })).toBe("ORDERED");
        expect(purchaseOrderOpenStatus({ status: "PARTIALLY_RECEIVED" })).toBe("PARTIALLY_RECEIVED");
    });
});

describe("workOrderPeriod: the period of the Kebutuhan WO tab", () => {
    test("uses wo_month and wo_year from the URL", () => {
        expect(workOrderPeriod({ wo_month: 10, wo_year: 2026 }, new Date("2026-11-20T03:00:00Z"))).toEqual({ month: 10, year: 2026 });
    });

    test("without a full URL period, uses the ERP business month in Jakarta time", () => {
        // 2026-10-31 17:30 UTC is 2026-11-01 00:30 in Jakarta.
        expect(workOrderPeriod({}, new Date("2026-10-31T17:30:00Z"))).toEqual({ month: 11, year: 2026 });
        expect(workOrderPeriod({ wo_month: 10 }, new Date("2026-10-31T17:30:00Z"))).toEqual({ month: 11, year: 2026 });
    });
});
