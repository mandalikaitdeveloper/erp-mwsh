import { describe, expect, it } from "vitest";
import { formatEstimateAmount, formatEstimateUnitPrice } from "@/features/forecast/recommendation/purchase-estimate/purchase-estimate.format";

describe("purchase estimate format (U14, FD09)", () => {
    // The cases of the old Kandidat WO totals test, copied and pinned before T30 deleted the old helpers.
    it("amount: non-IDR amounts carry the currency code so CNY and JPY are distinguishable", () => {
        expect(formatEstimateAmount(180_000, "IDR")).toBe("Rp180.000");
        expect(formatEstimateAmount(25, "USD")).toBe("$25,00 USD");
        expect(formatEstimateAmount(100, "CNY")).toBe("¥100,00 CNY");
        expect(formatEstimateAmount(200, "JPY")).toBe("¥200,00 JPY");
    });

    it("unit price keeps sub-rupiah decimals instead of rounding to Rp0", () => {
        expect(formatEstimateUnitPrice(0.09, "IDR")).toBe("Rp0,09");
        expect(formatEstimateUnitPrice(1500, "IDR")).toBe("Rp1.500");
        expect(formatEstimateUnitPrice(0.0025, "USD")).toBe("$0,0025 USD");
    });

    // [currency, amount, formatCandidateAmount output, formatCandidateUnitPrice output], taken at 0596de92fa.
    const oldOutputs = [
        ["IDR", 0, "Rp0", "Rp0"],
        ["IDR", 0.09, "Rp0", "Rp0,09"],
        ["IDR", 1500, "Rp1.500", "Rp1.500"],
        ["IDR", 25.5, "Rp26", "Rp25,50"],
        ["IDR", 180_000, "Rp180.000", "Rp180.000"],
        ["USD", 0, "$0,00 USD", "$0,00 USD"],
        ["USD", 0.09, "$0,09 USD", "$0,09 USD"],
        ["USD", 1500, "$1.500,00 USD", "$1.500,00 USD"],
        ["USD", 25.5, "$25,50 USD", "$25,50 USD"],
        ["USD", 180_000, "$180.000,00 USD", "$180.000,00 USD"],
        ["CNY", 0, "¥0,00 CNY", "¥0,00 CNY"],
        ["CNY", 0.09, "¥0,09 CNY", "¥0,09 CNY"],
        ["CNY", 1500, "¥1.500,00 CNY", "¥1.500,00 CNY"],
        ["CNY", 25.5, "¥25,50 CNY", "¥25,50 CNY"],
        ["CNY", 180_000, "¥180.000,00 CNY", "¥180.000,00 CNY"],
        ["JPY", 0, "¥0,00 JPY", "¥0,00 JPY"],
        ["JPY", 0.09, "¥0,09 JPY", "¥0,09 JPY"],
        ["JPY", 1500, "¥1.500,00 JPY", "¥1.500,00 JPY"],
        ["JPY", 25.5, "¥25,50 JPY", "¥25,50 JPY"],
        ["JPY", 180_000, "¥180.000,00 JPY", "¥180.000,00 JPY"],
        ["EUR", 0, "€0,00 EUR", "€0,00 EUR"],
        ["EUR", 0.09, "€0,09 EUR", "€0,09 EUR"],
        ["EUR", 1500, "€1.500,00 EUR", "€1.500,00 EUR"],
        ["EUR", 25.5, "€25,50 EUR", "€25,50 EUR"],
        ["EUR", 180_000, "€180.000,00 EUR", "€180.000,00 EUR"],
    ] as const;

    it.each(oldOutputs)(
        "gives the same text as the old Kandidat WO helpers (values pinned at 0596de92fa): %s %s",
        (currency, amount, expectedAmount, expectedUnitPrice) => {
            expect(formatEstimateAmount(amount, currency)).toBe(expectedAmount);
            expect(formatEstimateUnitPrice(amount, currency)).toBe(expectedUnitPrice);
        },
    );

    it("exports formatters only and computes no total", async () => {
        const module = await import("@/features/forecast/recommendation/purchase-estimate/purchase-estimate.format");
        expect(Object.keys(module).sort()).toEqual(["formatEstimateAmount", "formatEstimateUnitPrice"]);
    });
});
