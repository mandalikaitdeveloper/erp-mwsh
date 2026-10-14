import { describe, expect, it } from "vitest";
import { formatUnitPrice } from "@/lib/utils/currency";

describe("formatUnitPrice", () => {
    it("shows 2 to 4 decimals without trailing zeros for foreign currencies", () => {
        expect(formatUnitPrice(12.5, "USD")).toBe("$12,50");
        expect(formatUnitPrice(0.0035, "USD")).toBe("$0,0035");
        expect(formatUnitPrice(1.234, "CNY")).toBe("¥1,234");
        expect(formatUnitPrice(1000, "EUR")).toBe("€1.000,00");
    });
    it("keeps whole IDR prices without decimals and shows fractional ones with 2 to 4", () => {
        expect(formatUnitPrice(1000, "IDR")).toBe("Rp1.000");
        expect(formatUnitPrice(0.1234, "IDR")).toBe("Rp0,1234");
        expect(formatUnitPrice(12.5, "IDR")).toBe("Rp12,50");
    });
    it("never shows a 5th decimal", () => {
        expect(formatUnitPrice(0.00004, "USD")).toBe("$0,00");
    });
});
