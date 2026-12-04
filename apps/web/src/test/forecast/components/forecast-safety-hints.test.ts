import { describe, expect, it } from "vitest";
import { forecastSafetyHint } from "@/features/forecast/components/forecast-safety-hints";

describe("forecastSafetyHint Percentage description", () => {
    it("says Toko and Gudang sit in every Percentage month, not only in Forecast M1", () => {
        const hint = forecastSafetyHint(true, 4);
        expect(hint.description).toContain("Safety Stock Toko dan Gudang tidak ada di kolom ini: keduanya sudah di dalam setiap bulan Forecast Percentage.");
        expect(hint.description).not.toContain("keduanya sudah di dalam Forecast M1.");
    });
});
