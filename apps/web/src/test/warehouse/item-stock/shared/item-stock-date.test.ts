import { describe, expect, it } from "vitest";
import { isItemStockDateDisabled } from "@/features/warehouse/item-stock/shared/item-stock-date";

describe("item stock date window", () => {
    it.each([
        [new Date(2026, 5, 1), false],
        [new Date(2026, 11, 2), false],
        [new Date(2026, 4, 31), true],
        [new Date(2026, 11, 3), true],
    ])("checks %s against the six-month window", (date, disabled) => {
        expect(isItemStockDateDisabled(date, "2026-12-02")).toBe(disabled);
    });
});
