import { describe, expect, it } from "vitest";
import { PurchaseOrderStatus } from "@erp/shared";
import {
    PURCHASE_ORDER_STATUS_LABELS,
    PURCHASE_ORDER_STATUS_STYLES,
    purchaseOrderStatusLabel,
} from "@/features/purchase/po/po-status";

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

    it("defines style classes for every status", () => {
        for (const status of PurchaseOrderStatus) {
            expect(PURCHASE_ORDER_STATUS_STYLES[status]).toBeDefined();
            expect(typeof PURCHASE_ORDER_STATUS_STYLES[status]).toBe("string");
            expect(PURCHASE_ORDER_STATUS_STYLES[status].length).toBeGreaterThan(0);
        }
    });
});
