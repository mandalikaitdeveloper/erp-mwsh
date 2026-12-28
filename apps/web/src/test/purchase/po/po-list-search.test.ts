import { describe, expect, test } from "vitest";
import { PurchaseOrderListSearchSchema, parsePurchaseOrderListSearch } from "@/features/purchase/po/po-list.schema";
import { withListWindow } from "@erp/shared/lib/boundary";
import { QueryPurchaseOrderFieldsSchema } from "@erp/shared/purchase/po/po.schema";
import { purchaseOrderFeedQuery, purchaseOrderListTab } from "@/features/purchase/po/po-list-tabs";

describe("PO list search (URL state)", () => {
    test("an empty URL opens Draft (BR2)", () => {
        const search = PurchaseOrderListSearchSchema.parse({});
        expect(purchaseOrderListTab(search)).toBe("draft");
    });

    test("legacy category links keep category, status and filters, and open Ordered", () => {
        const search = PurchaseOrderListSearchSchema.parse({ category: "LOCAL", status: "ORDERED", supplier_slug: "sup-a", po_month: "10", po_year: "2026" });
        expect(search).toMatchObject({ category: "LOCAL", status: "ORDERED", supplier_slug: "sup-a", po_month: 10, po_year: 2026 });
        expect(purchaseOrderListTab(search)).toBe("ordered");
    });

    test("the tab is a search key and wins over an old scope", () => {
        const search = PurchaseOrderListSearchSchema.parse({ tab: "revision", scope: "all" });
        expect(search).toMatchObject({ tab: "revision" });
        expect(purchaseOrderListTab(search)).toBe("revision");
    });

    test("rejects an unknown key, including the removed WO keys (BR1)", () => {
        expect(PurchaseOrderListSearchSchema.safeParse({ nope: 1 }).success).toBe(false);
        expect(PurchaseOrderListSearchSchema.safeParse({ wo_page: 1 }).success).toBe(false);
        expect(PurchaseOrderListSearchSchema.safeParse({ wo_search: "kertas" }).success).toBe(false);
        expect(PurchaseOrderListSearchSchema.safeParse({ wo_month: 11 }).success).toBe(false);
        expect(PurchaseOrderListSearchSchema.safeParse({ wo_year: 2026 }).success).toBe(false);
    });

    test("an old link with the WO period keys opens, and drops both keys", () => {
        const search = parsePurchaseOrderListSearch({ wo_month: "11", wo_year: "2026", category: "LOCAL" });
        expect(search).toMatchObject({ category: "LOCAL" });
        expect(search).not.toHaveProperty("wo_month");
        expect(search).not.toHaveProperty("wo_year");
    });
});

describe("PO list search carries no paging keys (infinite list, FD04)", () => {
    // The router writes the validated search into the URL, so a schema default for page or take lands there.
    test("an empty URL parses without page or take", () => {
        const search = parsePurchaseOrderListSearch({});
        expect(search).not.toHaveProperty("page");
        expect(search).not.toHaveProperty("take");
    });

    test("an old bookmark with page and take opens, and drops both keys", () => {
        const search = parsePurchaseOrderListSearch({ scope: "all", page: "1", take: "100" });
        expect(search).toMatchObject({ scope: "all" });
        expect(search).not.toHaveProperty("page");
        expect(search).not.toHaveProperty("take");
    });
});

describe("purchaseOrderFeedQuery", () => {
    test("combines the tab query with category and filters, and never carries page, take or scope", () => {
        const query = purchaseOrderFeedQuery({
            category: "LOCAL", search: "draf", supplier_slug: "sup-a", po_month: 10, po_year: 2026, payment_status: "UNPAID",
            status: "DRAFT",
        });
        expect(query).toEqual({
            tab: "draft", category: "LOCAL", search: "draf", supplier_slug: "sup-a", po_month: 10, po_year: 2026,
            payment_status: "UNPAID", sort_by: "po_date", sort_order: "desc",
        });
        expect(query).not.toHaveProperty("page");
        expect(query).not.toHaveProperty("take");
        expect(query).not.toHaveProperty("scope");
    });

    test("a search without a category sends no category", () => {
        const query = purchaseOrderFeedQuery({ scope: "open" });
        expect(query).toEqual({ tab: "ordered", sort_by: "po_date", sort_order: "desc" });
        expect("category" in query).toBe(false);
    });

    test("a legacy ORDERED link opens Ordered and keeps its status as the filter", () => {
        expect(purchaseOrderFeedQuery({ category: "IMPORT", status: "ORDERED" })).toMatchObject({ tab: "ordered", status: "ORDERED", category: "IMPORT" });
    });

    test("a lone month or year never reaches the query", () => {
        expect(purchaseOrderFeedQuery({ po_month: 10 })).not.toHaveProperty("po_month");
        expect(purchaseOrderFeedQuery({ po_year: 2026 })).not.toHaveProperty("po_year");
    });
});

describe("single period keys and the legacy lifecycle scope (D)", () => {
    test("the old lifecycle scope queries the tab Ordered, without a status", () => {
        expect(purchaseOrderFeedQuery({ scope: "lifecycle" })).toMatchObject({ tab: "ordered" });
        expect(purchaseOrderFeedQuery({ scope: "lifecycle" })).not.toHaveProperty("status");
        expect(purchaseOrderFeedQuery({ scope: "lifecycle" })).not.toHaveProperty("scope");
    });
});

describe("PO list search derives from the unrefined fields schema (ADR 0013)", () => {
    test("a window-wrapped query schema refuses .omit, so the feature schema must not derive from it", () => {
        const wrapped = withListWindow(QueryPurchaseOrderFieldsSchema);
        expect(() => wrapped.omit({ page: true, take: true })).toThrow();
    });

    test("the feature schema derives from the fields schema and parses a normal search", () => {
        expect(parsePurchaseOrderListSearch({ search: "kertas", status: "ORDERED", page: "9", take: "500" })).toMatchObject({ search: "kertas", status: "ORDERED" });
    });
});
