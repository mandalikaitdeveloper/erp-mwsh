import { expect, it } from "vitest";
import { formatUnitConversionDecimal } from "@/features/master/unit-conversion/unit-conversion-format";

it("formats integer, zero, and negative decimal strings", () => {
    expect(formatUnitConversionDecimal("1000")).toBe("1.000");
    expect(formatUnitConversionDecimal("0")).toBe("0");
    expect(formatUnitConversionDecimal("-1234.50")).toBe("-1.234,50");
});
