import { describe, expect, it } from "vitest";
import { PurchaseOrderStatus } from "@erp/shared";
import { PurchaseOrderSource, RM_WORK_ORDER_PRIORITY } from "@erp/shared/enums";
import { PURCHASE_ORDER_PRIORITY_SUMMARY } from "@erp/shared/purchase/po/po.schema";
import {
    PURCHASE_ORDER_PRIORITY_SUMMARY_LABELS,
    PURCHASE_ORDER_PRIORITY_SUMMARY_STYLES,
    PURCHASE_ORDER_SOURCE_LABELS,
    RM_WORK_ORDER_PRIORITY_LABELS,
    PURCHASE_ORDER_STATUS_LABELS,
    PURCHASE_ORDER_STATUS_STYLES,
    purchaseOrderStatusLabel,
} from "@/features/purchase/po/po.labels";

describe("purchaseOrderStatus", () => {
    it("maps every PurchaseOrderStatus to its canonical Indonesian label per ui.md#terms", () => {
        expect(PURCHASE_ORDER_STATUS_LABELS).toEqual({
            DRAFT: "Draf",
            PENDING_APPROVAL: "Menunggu Persetujuan",
            ORDERED: "Dipesan",
            PARTIALLY_RECEIVED: "Sebagian Diterima",
            RECEIVED: "Diterima",
            CANCELLED: "Dibatalkan",
        });

        for (const status of PurchaseOrderStatus) {
            expect(purchaseOrderStatusLabel(status)).toBe(PURCHASE_ORDER_STATUS_LABELS[status]);
        }
    });

    it("falls back to the raw status if an unknown string is passed", () => {
        expect(purchaseOrderStatusLabel("UNKNOWN_STATUS")).toBe("UNKNOWN_STATUS");
    });

    it("P2-R1-F9: labels every shared Priority of a PO line, in the label file (BR22, AC15c)", () => {
        expect(Object.keys(RM_WORK_ORDER_PRIORITY_LABELS).sort()).toEqual([...RM_WORK_ORDER_PRIORITY].sort());
        expect(RM_WORK_ORDER_PRIORITY_LABELS).toEqual({ PRIORITY: "Priority", NON_PRIORITY: "Non-Priority" });
    });

    it("defines style classes for every status", () => {
        for (const status of PurchaseOrderStatus) {
            expect(PURCHASE_ORDER_STATUS_STYLES[status]).toBeDefined();
            expect(typeof PURCHASE_ORDER_STATUS_STYLES[status]).toBe("string");
            expect(PURCHASE_ORDER_STATUS_STYLES[status].length).toBeGreaterThan(0);
        }
    });
});

describe("source and Priority summary labels (BR3, BR4)", () => {
    it("maps every source to Manual or Work Order", () => {
        expect(Object.keys(PURCHASE_ORDER_SOURCE_LABELS).sort()).toEqual([...PurchaseOrderSource].sort());
        expect(PURCHASE_ORDER_SOURCE_LABELS).toEqual({ MANUAL: "Manual", FORECAST_WORK_ORDER: "Work Order", MIXED: "Work Order" });
    });

    it("maps every Priority summary to its text and a style", () => {
        expect(Object.keys(PURCHASE_ORDER_PRIORITY_SUMMARY_LABELS).sort()).toEqual([...PURCHASE_ORDER_PRIORITY_SUMMARY].sort());
        expect(PURCHASE_ORDER_PRIORITY_SUMMARY_LABELS).toEqual({ PRIORITY: "Priority", NON_PRIORITY: "Non-Priority", MIXED: "Mixed Priority" });
        for (const summary of PURCHASE_ORDER_PRIORITY_SUMMARY) expect(PURCHASE_ORDER_PRIORITY_SUMMARY_STYLES[summary].length).toBeGreaterThan(0);
    });
});
