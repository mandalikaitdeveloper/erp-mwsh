import { describe, expect, it } from "vitest";
import { hasInactiveChargeCategory, previewChargesFromForm, resolveChargePair } from "@/features/purchase/po/po-charge-preview";

const masters = new Map([
    ["diskon", { treatment: "DISCOUNT" as const, billed_by: "SUPPLIER" as const }],
    ["freight", { treatment: "LANDED_COST" as const, billed_by: "THIRD_PARTY" as const }],
]);

describe("previewChargesFromForm", () => {
    it("turns form text into numbers and resolves the pair of each row; an empty or invalid text is 0", () => {
        expect(previewChargesFromForm([
            { category_slug: "diskon", charge_type: "FIXED", fixed_amount: "1000", percent_value: "", treatment: "LANDED_COST" },
            { category_slug: "freight", charge_type: "PERCENT", percent_value: "11", fixed_amount: "" },
            { category_slug: "", charge_type: "FIXED", fixed_amount: "abc" },
        ], masters)).toEqual([
            { charge_type: "FIXED", percent_value: 0, fixed_amount: 1000, billed_by: "SUPPLIER", treatment: "DISCOUNT" },
            { charge_type: "PERCENT", percent_value: 11, fixed_amount: 0, billed_by: "THIRD_PARTY", treatment: "LANDED_COST" },
            { charge_type: "FIXED", percent_value: 0, fixed_amount: 0 },
        ]);
    });
});

describe("resolveChargePair (po-discount BR8)", () => {
    it("takes the master pair when the master treatment is DISCOUNT (AC23)", () => {
        expect(resolveChargePair({ category_slug: "diskon", treatment: "LANDED_COST", billed_by: "THIRD_PARTY" }, masters)).toEqual({ treatment: "DISCOUNT", billed_by: "SUPPLIER" });
    });
    it("takes the master pair when only the row snapshot treatment is DISCOUNT (AC24)", () => {
        expect(resolveChargePair({ category_slug: "freight", treatment: "DISCOUNT", billed_by: "SUPPLIER" }, masters)).toEqual({ treatment: "LANDED_COST", billed_by: "THIRD_PARTY" });
    });
    it("keeps another snapshot pair as it is", () => {
        expect(resolveChargePair({ category_slug: "freight", treatment: "PREPAID_TAX", billed_by: "SUPPLIER" }, masters)).toEqual({ treatment: "PREPAID_TAX", billed_by: "SUPPLIER" });
    });
    it("fills a missing pair from the master, and keeps a missing master as it is", () => {
        expect(resolveChargePair({ category_slug: "freight" }, masters)).toEqual({ treatment: "LANDED_COST", billed_by: "THIRD_PARTY" });
        expect(resolveChargePair({ category_slug: "retired", treatment: "INPUT_VAT", billed_by: "SUPPLIER" }, masters)).toEqual({ treatment: "INPUT_VAT", billed_by: "SUPPLIER" });
        expect(resolveChargePair({ category_slug: "", treatment: null }, masters)).toEqual({ treatment: undefined, billed_by: undefined });
    });
});

describe("hasInactiveChargeCategory", () => {
    it("is false when every row category is an active master", () => {
        expect(hasInactiveChargeCategory([{ category_slug: "diskon" }, { category_slug: "freight" }], masters, true)).toBe(false);
    });
    it("is true when a row category is not in the active masters", () => {
        expect(hasInactiveChargeCategory([{ category_slug: "diskon" }, { category_slug: "retired" }], masters, true)).toBe(true);
    });
    it("is false while the masters are not loaded", () => {
        expect(hasInactiveChargeCategory([{ category_slug: "retired" }], new Map(), false)).toBe(false);
    });
    it("ignores a new row without a category", () => {
        expect(hasInactiveChargeCategory([{ category_slug: "" }], masters, true)).toBe(false);
    });
});
