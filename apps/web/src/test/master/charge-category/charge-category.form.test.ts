import { describe, expect, it } from "vitest";
import { ChargeCategoryFormSchema, toChargeCategoryRequest } from "@/features/master/charge-category/charge-category-form.schema";

const base = { name: "PPN Lokal", treatment: "INPUT_VAT" as const, billed_by: "SUPPLIER" as const, is_active: true };
describe("charge category form", () => {
    it("maps a percent default typed as text to a number", () => {
        const parsed = ChargeCategoryFormSchema.parse({ ...base, default_charge_type: "PERCENT", default_percent_value: "11,5" });
        expect(toChargeCategoryRequest(parsed)).toEqual({ ...base, default_charge_type: "PERCENT", default_percent_value: 11.5 });
    });
    it("maps 'Tanpa default' to null/null", () => {
        const parsed = ChargeCategoryFormSchema.parse({ ...base, default_charge_type: "", default_percent_value: "" });
        expect(toChargeCategoryRequest(parsed)).toMatchObject({ default_charge_type: null, default_percent_value: null });
    });
    it("PERCENT → FIXED with a stale hidden percent still submits with percent null", () => {
        const parsed = ChargeCategoryFormSchema.parse({ ...base, default_charge_type: "FIXED", default_percent_value: "11" });
        expect(toChargeCategoryRequest(parsed)).toMatchObject({ default_charge_type: "FIXED", default_percent_value: null });
    });
    it("rejects an empty or out-of-range percent only when the type is PERCENT", () => {
        expect(ChargeCategoryFormSchema.safeParse({ ...base, default_charge_type: "PERCENT", default_percent_value: "" }).success).toBe(false);
        expect(ChargeCategoryFormSchema.safeParse({ ...base, default_charge_type: "PERCENT", default_percent_value: "150" }).success).toBe(false);
    });
});
