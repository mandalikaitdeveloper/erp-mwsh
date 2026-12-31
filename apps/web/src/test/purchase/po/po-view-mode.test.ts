import { describe, expect, test } from "vitest";
import {
    DEFAULT_PURCHASE_ORDER_VIEW_MODE,
    PO_VIEW_MODE_KEY,
    purchaseOrderTabView,
    readPurchaseOrderViewMode,
    writePurchaseOrderViewMode,
} from "@/features/purchase/po/po-view-mode";

const memoryStorage = () => {
    const values = new Map<string, string>();
    return {
        values,
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => void values.set(key, value),
    };
};

describe("view of a PO list tab", () => {
    test.each(["po", "item"] as const)("Terbuka always lists items, also with the stored choice %s", (stored) => {
        expect(purchaseOrderTabView("open", stored)).toBe("item");
    });

    test.each(["received", "cancelled"] as const)("%s follows the stored choice", (tab) => {
        expect(purchaseOrderTabView(tab, "po")).toBe("po");
        expect(purchaseOrderTabView(tab, "item")).toBe("item");
    });

    test.each(["wo", "draft", "pending", "all"] as const)("%s has no item view", (tab) => {
        expect(purchaseOrderTabView(tab, "item")).toBe("po");
    });
});

describe("purchase order view mode preference", () => {
    test("defaults to the per-PO view", () => {
        expect(DEFAULT_PURCHASE_ORDER_VIEW_MODE).toBe("po");
        expect(readPurchaseOrderViewMode("u-a", memoryStorage())).toBe("po");
        expect(readPurchaseOrderViewMode(null, memoryStorage())).toBe("po");
    });

    test("stores the choice under a per-user key", () => {
        const storage = memoryStorage();
        writePurchaseOrderViewMode("u-a", "item", storage);

        expect(storage.values.get(`${PO_VIEW_MODE_KEY}:u-a`)).toBe(JSON.stringify("item"));
        expect(readPurchaseOrderViewMode("u-a", storage)).toBe("item");
        expect(readPurchaseOrderViewMode("u-b", storage)).toBe("po");
    });

    test("never writes without a user", () => {
        const storage = memoryStorage();
        writePurchaseOrderViewMode(null, "item", storage);
        expect(storage.values.size).toBe(0);
    });

    test.each(["not-json", JSON.stringify("grid"), JSON.stringify(1)])("falls back to default for stored %p", (raw) => {
        const storage = memoryStorage();
        storage.values.set(`${PO_VIEW_MODE_KEY}:u-a`, raw);
        expect(readPurchaseOrderViewMode("u-a", storage)).toBe("po");
    });

    test("survives blocked storage", () => {
        const blocked = {
            getItem: () => { throw new Error("blocked"); },
            setItem: () => { throw new Error("blocked"); },
        };
        expect(readPurchaseOrderViewMode("u-a", blocked)).toBe("po");
        expect(() => writePurchaseOrderViewMode("u-a", "item", blocked)).not.toThrow();
    });
});
