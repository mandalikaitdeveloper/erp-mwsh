import { describe, expect, it } from "vitest";
import { stockInsufficientAvailable, stockInsufficientMessage } from "@/features/warehouse/item-stock/stock/stock-insufficient";

describe("stock insufficient", () => {
    it("reads server availability and falls back when absent", () => {
        expect(stockInsufficientAvailable({ body: { details: [{ available_qty: 1.5 }] } }, 3)).toBe(1.5);
        expect(stockInsufficientAvailable({}, 3)).toBe(3);
        expect(stockInsufficientAvailable({}, undefined)).toBe(0);
    });
    it("formats the field message", () => {
        expect(stockInsufficientMessage(1.5)).toBe("Melebihi stok tersedia (Tersedia: 1,5)");
    });
});
