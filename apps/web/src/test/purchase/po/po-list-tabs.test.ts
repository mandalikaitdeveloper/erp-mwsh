import { describe, expect, test } from "vitest";
import {
    PO_LIST_TABS,
    purchaseOrderListTab,
    purchaseOrderFeedQuery,
    purchaseOrderOpenStatus,
    purchaseOrderTabPatch,
    purchaseOrderTabQuery,
} from "@/features/purchase/po/po-list-tabs";
import * as poListTabs from "@/features/purchase/po/po-list-tabs";

describe("purchase list tabs", () => {
    test("sends the tab of an all-scope link and keeps number sorting", () => {
        expect(purchaseOrderFeedQuery({ scope: "all", sort_by: "po_number", sort_order: "asc" })).toEqual({ tab: "ordered", sort_by: "po_number", sort_order: "asc" });
    });
    test("preserves the category and number sorting from the all-scope URL", () => {
        expect(purchaseOrderFeedQuery({ category: "LOCAL", scope: "all", sort_by: "po_number", sort_order: "asc" })).toEqual({ tab: "ordered", category: "LOCAL", sort_by: "po_number", sort_order: "asc" });
    });
    // AC4 (list): the item filter is `item_id` (BR18); the old `rm_slug` filter is gone from the feed query.
    test("sends the item filter as item_id", () => {
        const itemId = "00000000-0000-4000-8000-0000000000a1";
        expect(purchaseOrderFeedQuery({ item_id: itemId })).toMatchObject({ tab: "draft", item_id: itemId });
        expect(purchaseOrderFeedQuery({ item_id: itemId })).not.toHaveProperty("rm_slug");
    });

    // BR2, BR21, ui.md → PO list tabs.
    test("lists the five tabs in purchase flow order, without Kebutuhan WO (BR1, BR2)", () => {
        expect(PO_LIST_TABS.map((tab) => tab.value)).toEqual(["draft", "waiting_approval", "revision", "ordered", "cancelled"]);
        expect(PO_LIST_TABS.map((tab) => tab.label)).toEqual(["Draft", "Waiting Approval", "Revision", "Ordered", "Cancelled"]);
        expect(PO_LIST_TABS.map((tab) => tab.value)).not.toContain("wo");
    });

    test("opens Draft by default, for a draft status, and for the draft scope (BR2)", () => {
        expect(purchaseOrderListTab({})).toBe("draft");
        expect(purchaseOrderListTab({ status: "DRAFT" })).toBe("draft");
        expect(purchaseOrderListTab({ scope: "draft" })).toBe("draft");
    });

    // AC21: an old link `scope=all` opens "Ordered".
    test.each([
        [{ scope: "all" }, "ordered"],
        [{ scope: "open" }, "ordered"],
        [{ scope: "lifecycle" }, "ordered"],
        [{ status: "ORDERED" }, "ordered"],
        [{ status: "PARTIALLY_RECEIVED" }, "ordered"],
        [{ status: "RECEIVED" }, "ordered"],
        [{ status: "PENDING_APPROVAL" }, "waiting_approval"],
        [{ status: "CANCELLED" }, "cancelled"],
        [{ tab: "revision" }, "revision"],
        [{ tab: "cancelled", scope: "all" }, "cancelled"],
    ] as const)("maps %o to %s", (search, tab) => {
        expect(purchaseOrderListTab(search)).toBe(tab);
    });

    test("maps each tab to its document query (api.md → List query)", () => {
        expect(purchaseOrderTabQuery("draft")).toEqual({ tab: "draft" });
        expect(purchaseOrderTabQuery("waiting_approval")).toEqual({ tab: "waiting_approval" });
        expect(purchaseOrderTabQuery("revision")).toEqual({ tab: "revision" });
        expect(purchaseOrderTabQuery("ordered")).toEqual({ tab: "ordered" });
        expect(purchaseOrderTabQuery("cancelled")).toEqual({ tab: "cancelled" });
    });

    test("a tab patch writes the tab and clears the old scope and status", () => {
        expect(purchaseOrderTabPatch("ordered")).toEqual({ tab: "ordered", status: undefined, scope: undefined });
        expect(purchaseOrderTabPatch("waiting_approval")).toEqual({ tab: "waiting_approval", status: undefined, scope: undefined });
        expect(purchaseOrderTabPatch("draft")).toEqual({ tab: "draft", status: undefined, scope: undefined });
    });

    test("the feed query never carries scope, and a tab never mixes with an old status", () => {
        expect(purchaseOrderFeedQuery({ scope: "open" })).not.toHaveProperty("scope");
        expect(purchaseOrderFeedQuery({ status: "PENDING_APPROVAL" })).toEqual({ tab: "waiting_approval", sort_by: "po_date", sort_order: "desc" });
        expect(purchaseOrderFeedQuery({ status: "DRAFT" })).not.toHaveProperty("status");
        expect(purchaseOrderFeedQuery({ tab: "cancelled", status: "ORDERED" })).toEqual({ tab: "cancelled", sort_by: "po_date", sort_order: "desc" });
    });

    test("the status filter reaches the query only on the tab Ordered (AC20)", () => {
        expect(purchaseOrderFeedQuery({ tab: "ordered", status: "RECEIVED" })).toMatchObject({ tab: "ordered", status: "RECEIVED" });
        expect(purchaseOrderFeedQuery({ status: "PARTIALLY_RECEIVED" })).toMatchObject({ tab: "ordered", status: "PARTIALLY_RECEIVED" });
        expect(purchaseOrderFeedQuery({ tab: "ordered" })).not.toHaveProperty("status");
        expect(purchaseOrderFeedQuery({ tab: "draft", status: "RECEIVED" })).not.toHaveProperty("status");
    });

    test("the per-item query of Ordered keeps one of its two open statuses", () => {
        expect(purchaseOrderOpenStatus({ scope: "open" })).toBe("ORDERED");
        expect(purchaseOrderOpenStatus({ status: "PARTIALLY_RECEIVED" })).toBe("PARTIALLY_RECEIVED");
    });

    test("the Kebutuhan WO period helper is gone (BR1)", () => {
        expect(poListTabs).not.toHaveProperty("workOrderPeriod");
    });
});
