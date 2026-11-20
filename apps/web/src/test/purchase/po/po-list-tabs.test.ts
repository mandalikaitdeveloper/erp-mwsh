import { describe, expect, test } from "vitest";
import {
    PO_LIST_TABS,
    purchaseOrderListTab,
    purchaseOrderOpenStatus,
    purchaseOrderTabPatch,
    purchaseOrderTabQuery,
    readyWorkOrderQuery,
    workOrderPeriod,
} from "@/features/purchase/po/po-list-tabs";

describe("purchase list tabs", () => {
    test("lists the six tabs in design order", () => {
        expect(PO_LIST_TABS.map((tab) => tab.label)).toEqual([
            "Draf & WO", "Menunggu Persetujuan", "Terbuka", "Selesai", "Dibatalkan", "Semua",
        ]);
    });

    test("opens Draf & WO by default and for legacy draft links", () => {
        expect(purchaseOrderListTab({})).toBe("draft-wo");
        expect(purchaseOrderListTab({ status: "DRAFT" })).toBe("draft-wo");
        expect(purchaseOrderListTab({ scope: "draft" })).toBe("draft-wo");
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
        expect(purchaseOrderTabQuery("draft-wo")).toEqual({ status: "DRAFT" });
        expect(purchaseOrderTabQuery("pending")).toEqual({ status: "PENDING_APPROVAL" });
        expect(purchaseOrderTabQuery("open")).toEqual({ scope: "open" });
        expect(purchaseOrderTabQuery("received")).toEqual({ status: "RECEIVED" });
        expect(purchaseOrderTabQuery("cancelled")).toEqual({ status: "CANCELLED" });
        expect(purchaseOrderTabQuery("all")).toEqual({ scope: "all" });
    });

    test("a tab patch clears the other scope and status", () => {
        expect(purchaseOrderTabPatch("open")).toEqual({ status: undefined, scope: "open" });
        expect(purchaseOrderTabPatch("pending")).toEqual({ status: "PENDING_APPROVAL", scope: undefined });
    });

    test("the per-item query of Terbuka keeps one of its two statuses", () => {
        expect(purchaseOrderOpenStatus({ scope: "open" })).toBe("ORDERED");
        expect(purchaseOrderOpenStatus({ status: "PARTIALLY_RECEIVED" })).toBe("PARTIALLY_RECEIVED");
    });

    test("the WO query shares the category and keeps its own search, period and page", () => {
        expect(readyWorkOrderQuery({ category: "LOCAL", search: "draft text", wo_search: "kertas", wo_month: 11, wo_year: 2026, wo_page: 3 }))
            .toEqual({ category: "LOCAL", search: "kertas", month: 11, year: 2026, page: 3, take: 25 });
        expect(readyWorkOrderQuery({})).toEqual({ page: 1, take: 25 });
    });
});

describe("workOrderPeriod: one period for both WO lists of Draf & WO", () => {
    test("uses wo_month and wo_year from the URL", () => {
        expect(workOrderPeriod({ wo_month: 10, wo_year: 2026 }, new Date("2026-11-20T03:00:00Z"))).toEqual({ month: 10, year: 2026 });
    });

    test("without a full URL period, uses the ERP business month in Jakarta time", () => {
        // 2026-10-31 17:30 UTC is 2026-11-01 00:30 in Jakarta.
        expect(workOrderPeriod({}, new Date("2026-10-31T17:30:00Z"))).toEqual({ month: 11, year: 2026 });
        expect(workOrderPeriod({ wo_month: 10 }, new Date("2026-10-31T17:30:00Z"))).toEqual({ month: 11, year: 2026 });
    });
});
