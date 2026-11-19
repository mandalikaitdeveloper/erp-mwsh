import { describe, expect, test } from "vitest";
import { PurchaseOrderListSearchSchema } from "@/features/purchase/po/po-list.schema";
import { purchaseOrderFeedQuery, purchaseOrderListTab } from "@/features/purchase/po/po-list-tabs";

describe("PO list search (URL state)", () => {
    test("an empty URL opens Draf & WO", () => {
        const search = PurchaseOrderListSearchSchema.parse({});
        expect(purchaseOrderListTab(search)).toBe("draft-wo");
    });

    test("legacy category links keep category, status and filters", () => {
        const search = PurchaseOrderListSearchSchema.parse({ category: "LOCAL", status: "ORDERED", supplier_slug: "sup-a", po_month: "10", po_year: "2026" });
        expect(search).toMatchObject({ category: "LOCAL", status: "ORDERED", supplier_slug: "sup-a", po_month: 10, po_year: 2026 });
        expect(purchaseOrderListTab(search)).toBe("open");
    });

    test("WO state has its own keys: search, period and page", () => {
        const search = PurchaseOrderListSearchSchema.parse({ wo_search: " kertas ", wo_month: "11", wo_year: 2026, wo_page: "3", search: "draf" });
        expect(search).toMatchObject({ wo_search: "kertas", wo_month: 11, wo_year: 2026, wo_page: 3, search: "draf" });
    });

    test("rejects an unknown key and an out-of-range WO page", () => {
        expect(PurchaseOrderListSearchSchema.safeParse({ nope: 1 }).success).toBe(false);
        expect(PurchaseOrderListSearchSchema.safeParse({ wo_page: 0 }).success).toBe(false);
    });
});

describe("purchaseOrderFeedQuery", () => {
    test("combines the tab query with category and filters, and never carries page, take or WO keys", () => {
        const query = purchaseOrderFeedQuery({
            category: "LOCAL", search: "draf", supplier_slug: "sup-a", po_month: 10, po_year: 2026, payment_status: "UNPAID",
            page: 3, take: 50, wo_search: "kertas", wo_page: 4, wo_month: 11, wo_year: 2026, status: "DRAFT",
        });
        expect(query).toEqual({
            status: "DRAFT", category: "LOCAL", search: "draf", supplier_slug: "sup-a", po_month: 10, po_year: 2026,
            payment_status: "UNPAID", sort_by: "po_date", sort_order: "desc",
        });
        expect(query).not.toHaveProperty("page");
        expect(query).not.toHaveProperty("take");
        expect(query).not.toHaveProperty("wo_page");
    });

    test("Semua kategori sends no category and keeps the open scope", () => {
        const query = purchaseOrderFeedQuery({ scope: "open" });
        expect(query).toEqual({ scope: "open", sort_by: "po_date", sort_order: "desc" });
        expect("category" in query).toBe(false);
    });

    test("a legacy ORDERED link queries the open scope, not one status", () => {
        expect(purchaseOrderFeedQuery({ category: "IMPORT", status: "ORDERED" })).toMatchObject({ scope: "open", category: "IMPORT" });
        expect(purchaseOrderFeedQuery({ status: "ORDERED" })).not.toHaveProperty("status");
    });

    test("a lone month or year never reaches the query", () => {
        expect(purchaseOrderFeedQuery({ po_month: 10 })).not.toHaveProperty("po_month");
        expect(purchaseOrderFeedQuery({ po_year: 2026 })).not.toHaveProperty("po_year");
    });
});

describe("single period keys and the legacy lifecycle scope (D)", () => {
    test("a lone WO month or year never reaches the ready WO query", async () => {
        const { readyWorkOrderQuery } = await import("@/features/purchase/po/po-list-tabs");
        expect(readyWorkOrderQuery({ wo_month: 11 })).toEqual({ page: 1, take: 25 });
        expect(readyWorkOrderQuery({ wo_year: 2026 })).toEqual({ page: 1, take: 25 });
        expect(readyWorkOrderQuery({ wo_month: 11, wo_year: 2026 })).toMatchObject({ month: 11, year: 2026 });
    });

    test("the old lifecycle scope queries the open scope, like a legacy ORDERED link", () => {
        expect(purchaseOrderFeedQuery({ scope: "lifecycle" })).toMatchObject({ scope: "open" });
        expect(purchaseOrderFeedQuery({ scope: "lifecycle" })).not.toHaveProperty("status");
    });
});
