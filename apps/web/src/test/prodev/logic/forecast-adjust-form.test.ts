import { describe, expect, it } from "vitest";
import { RequestProdevForecastAdjustSchema } from "@erp/shared/prodev/forecast.schema";
import {
    ForecastAdjustFormSchema,
    toForecastAdjustRequest,
    type ForecastAdjustFormValues,
} from "@/features/prodev/forecast-adjust-form.schema";

const ITEM_ID = "11111111-1111-4111-8111-111111111111";

function values(overrides: Partial<ForecastAdjustFormValues> = {}): ForecastAdjustFormValues {
    return { item_id: ITEM_ID, month: 2, year: 2027, version: 4, final_forecast: "120", ...overrides };
}

function messages(input: ForecastAdjustFormValues): string[] {
    const result = ForecastAdjustFormSchema.safeParse(input);
    return result.success ? [] : result.error.issues.map((issue) => issue.message);
}

describe("ForecastAdjustFormSchema", () => {
    it("accepts a whole number, a decimal point, and a decimal comma", () => {
        for (const text of ["120", "120.5", "120,25", " 0 "]) {
            expect(messages(values({ final_forecast: text }))).toEqual([]);
        }
    });

    it("needs a value", () => {
        expect(messages(values({ final_forecast: "" }))).toEqual(["Forecast akhir wajib diisi"]);
        expect(messages(values({ final_forecast: "   " }))).toEqual(["Forecast akhir wajib diisi"]);
    });

    it("needs a number", () => {
        expect(messages(values({ final_forecast: "abc" }))).toEqual(["Forecast akhir harus berupa angka"]);
    });

    it("takes the numeric rules from the shared request schema", () => {
        expect(messages(values({ final_forecast: "-1" })).length).toBeGreaterThan(0);
        expect(messages(values({ final_forecast: "1.234" }))).toEqual(["Maksimal 2 angka desimal"]);
    });
});

describe("toForecastAdjustRequest", () => {
    it("turns the text into a number and keeps the key fields", () => {
        const body = toForecastAdjustRequest(values({ final_forecast: "120,5" }));

        expect(body).toEqual({ item_id: ITEM_ID, month: 2, year: 2027, final_forecast: 120.5, version: 4 });
        expect(RequestProdevForecastAdjustSchema.safeParse(body).success).toBe(true);
    });
});
