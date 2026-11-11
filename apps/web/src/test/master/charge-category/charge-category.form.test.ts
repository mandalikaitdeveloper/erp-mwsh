import { describe, expect, it } from "vitest";
import { ChargeCategoryFormSchema, toChargeCategoryRequest } from "@/features/master/charge-category/charge-category-form.schema";
import { CHARGE_TREATMENT_LABELS } from "@/features/master/charge-category/charge-category.labels";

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
    it("forces billed_by SUPPLIER for the treatment DISCOUNT, even from a stale THIRD_PARTY value (AC16)", () => {
        const values = { ...base, name: "Diskon", treatment: "DISCOUNT" as const, billed_by: "THIRD_PARTY" as const, default_charge_type: "" as const, default_percent_value: "" };
        const parsed = ChargeCategoryFormSchema.parse(values);
        expect(toChargeCategoryRequest(parsed)).toEqual({
            name: "Diskon", treatment: "DISCOUNT", billed_by: "SUPPLIER", is_active: true, default_charge_type: null, default_percent_value: null,
        });
    });
    it("keeps the chosen billed_by for every other treatment", () => {
        const parsed = ChargeCategoryFormSchema.parse({ ...base, treatment: "LANDED_COST", billed_by: "THIRD_PARTY", default_charge_type: "", default_percent_value: "" });
        expect(toChargeCategoryRequest(parsed)).toMatchObject({ treatment: "LANDED_COST", billed_by: "THIRD_PARTY" });
    });
});

describe("charge treatment labels", () => {
    it("labels DISCOUNT as Diskon with its help text", () => {
        expect(CHARGE_TREATMENT_LABELS.DISCOUNT).toEqual({ label: "Diskon", description: "Mengurangi nilai barang dan tagihan supplier" });
    });
});
