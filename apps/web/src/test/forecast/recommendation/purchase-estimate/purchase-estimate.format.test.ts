import { describe, expect, it } from "vitest";
import { formatCandidateAmount, formatCandidateUnitPrice } from "@/features/purchase/po/candidates/candidates.totals";
import { formatEstimateAmount, formatEstimateUnitPrice } from "@/features/forecast/recommendation/purchase-estimate/purchase-estimate.format";

describe("purchase estimate format (U14, FD09)", () => {
    // The cases of candidates.totals.test.ts, copied before T30 deletes that file.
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

    it("gives the same text as the Kandidat WO helpers", () => {
        for (const currency of ["IDR", "USD", "CNY", "JPY", "EUR"] as const) {
            for (const amount of [0, 0.09, 1500, 25.5, 180_000]) {
                expect(formatEstimateAmount(amount, currency)).toBe(formatCandidateAmount(amount, currency));
                expect(formatEstimateUnitPrice(amount, currency)).toBe(formatCandidateUnitPrice(amount, currency));
            }
        }
    });

    it("exports formatters only and computes no total", async () => {
        const module = await import("@/features/forecast/recommendation/purchase-estimate/purchase-estimate.format");
        expect(Object.keys(module).sort()).toEqual(["formatEstimateAmount", "formatEstimateUnitPrice"]);
    });
});
