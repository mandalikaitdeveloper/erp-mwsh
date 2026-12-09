import { describe, expect, test } from "vitest";
import {
    RecommendationCorrectionFormSchema,
    toRecommendationCorrectionFormValues,
    toRecommendationCorrectionRequest,
} from "@/features/forecast/rm/recommendation-correction-form.schema";

const parse = (quantity: string, reason = "") => RecommendationCorrectionFormSchema.safeParse({ quantity, reason });

describe("RecommendationCorrectionFormSchema", () => {
    test("refuses 1.234 on the quantity field with the shared decimal rule", () => {
        const result = parse("1.234");
        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.error.issues[0]?.path).toEqual(["quantity"]);
            expect(result.error.issues[0]?.message).toBe("Maksimal 2 angka desimal");
        }
    });

    test("accepts 12.5 and 0", () => {
        expect(parse("12.5").success).toBe(true);
        expect(parse("0").success).toBe(true);
    });

    test("refuses an empty, negative, or non-numeric quantity", () => {
        expect(parse("").success).toBe(false);
        expect(parse("-1").success).toBe(false);
        expect(parse("abc").success).toBe(false);
    });

    test("refuses a reason over 500 characters", () => {
        expect(parse("1", "x".repeat(501)).success).toBe(false);
    });
});

describe("toRecommendationCorrectionRequest", () => {
    const period = { month: 8, year: 2026, expected_version: 2 };

    test("turns the text into a number and an empty reason into null", () => {
        expect(toRecommendationCorrectionRequest({ quantity: " 12.5 ", reason: "  " }, period)).toEqual({
            month: 8, year: 2026, quantity: 12.5, reason: null, expected_version: 2,
        });
    });

    test("keeps a trimmed reason", () => {
        expect(toRecommendationCorrectionRequest({ quantity: "3", reason: " Buffer " }, period).reason).toBe("Buffer");
    });
});

describe("toRecommendationCorrectionFormValues", () => {
    test("maps a stored correction to text and an empty one to empty strings", () => {
        expect(toRecommendationCorrectionFormValues({ quantity: 100, reason: "Buffer", version: 2, updated_by: null, updated_at: null }))
            .toEqual({ quantity: "100", reason: "Buffer" });
        expect(toRecommendationCorrectionFormValues({ quantity: null, reason: null, version: 0, updated_by: null, updated_at: null }))
            .toEqual({ quantity: "", reason: "" });
    });
});
