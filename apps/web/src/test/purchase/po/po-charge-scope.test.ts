import { describe, expect, it } from "vitest";
import { previewChargeAmounts, summarizeChargeScopes, type ScopeCharge } from "@/features/purchase/po/po-charge-scope";

const discountFixed = (fixed_amount: number): ScopeCharge => ({ charge_type: "FIXED", fixed_amount, billed_by: "SUPPLIER", treatment: "DISCOUNT" });

describe("summarizeChargeScopes", () => {
    it("splits supplier payable and third party with server rounding", () => {
        expect(summarizeChargeScopes(10000, [
            { charge_type: "PERCENT", percent_value: 11, billed_by: "SUPPLIER" },
            { charge_type: "FIXED", fixed_amount: 500, billed_by: "THIRD_PARTY" },
        ], 2200)).toEqual({
            subtotal: 10000, supplierPayable: 11100, thirdParty: 500, total: 11600, subtotalIdr: 22000000, supplierPayableIdr: 24420000, thirdPartyIdr: 1100000, totalIdr: 25520000,
            discount: 0, discountIdr: 0, netGoods: 10000, netGoodsIdr: 22000000, discountExceedsSubtotal: false,
        });
    });
    it("treats a charge without billed_by as supplier-billed (unknown category yet)", () => {
        expect(summarizeChargeScopes(100, [{ charge_type: "FIXED", fixed_amount: 5 }], 1).supplierPayable).toBe(105);
    });

    // AC15 with the numbers of AC1–AC4 (README): the browser preview equals the server totals.
    it("AC1: a FIXED discount lowers total and supplier payable", () => {
        expect(summarizeChargeScopes(1_000_000, [discountFixed(100_000)], 1)).toMatchObject({
            discount: 100_000, netGoods: 900_000, total: 900_000, supplierPayable: 900_000, thirdParty: 0, discountExceedsSubtotal: false,
        });
    });
    it("AC2: a percent VAT uses net goods (subtotal minus discount)", () => {
        const charges: ScopeCharge[] = [discountFixed(100_000), { charge_type: "PERCENT", percent_value: 11, billed_by: "SUPPLIER", treatment: "INPUT_VAT" }];
        expect(previewChargeAmounts(1_000_000, charges, 1).map((row) => row.amount)).toEqual([100_000, 99_000]);
        expect(summarizeChargeScopes(1_000_000, charges, 1)).toMatchObject({ total: 999_000, supplierPayable: 999_000 });
    });
    it("AC3: a PERCENT discount is positive and computed from the subtotal", () => {
        const charges: ScopeCharge[] = [{ charge_type: "PERCENT", percent_value: 10, billed_by: "SUPPLIER", treatment: "DISCOUNT" }];
        expect(previewChargeAmounts(1_000_000, charges, 1)).toEqual([{ amount: 100_000, amountIdr: 100_000 }]);
        expect(summarizeChargeScopes(1_000_000, charges, 1)).toMatchObject({ discount: 100_000, total: 900_000 });
    });
    it("AC4: a third-party charge adds to the total but not to the supplier payable", () => {
        expect(summarizeChargeScopes(1_000_000, [discountFixed(100_000), { charge_type: "FIXED", fixed_amount: 50_000, billed_by: "THIRD_PARTY", treatment: "LANDED_COST" }], 1))
            .toMatchObject({ total: 950_000, supplierPayable: 900_000, thirdParty: 50_000 });
    });
    it("takes the sign from the treatment, never from the label (N6)", () => {
        const labelled = { charge_type: "FIXED" as const, fixed_amount: 100, billed_by: "SUPPLIER" as const, treatment: "LANDED_COST" as const, label: "Diskon" };
        expect(summarizeChargeScopes(1000, [labelled], 1)).toMatchObject({ total: 1100, discount: 0 });
    });
    it("computes a PERCENT discount from the subtotal even after an earlier discount", () => {
        const charges: ScopeCharge[] = [discountFixed(100_000), { charge_type: "PERCENT", percent_value: 10, billed_by: "SUPPLIER", treatment: "DISCOUNT" }];
        expect(previewChargeAmounts(1_000_000, charges, 1).map((row) => row.amount)).toEqual([100_000, 100_000]);
        expect(summarizeChargeScopes(1_000_000, charges, 1)).toMatchObject({ discount: 200_000, total: 800_000 });
    });
    it("accepts a discount equal to the subtotal (net goods 0)", () => {
        expect(summarizeChargeScopes(500, [discountFixed(500)], 1)).toMatchObject({ netGoods: 0, total: 0, discountExceedsSubtotal: false });
    });
    it("flags a discount sum above the subtotal (BR3)", () => {
        expect(summarizeChargeScopes(500, [discountFixed(300), discountFixed(300)], 1).discountExceedsSubtotal).toBe(true);
    });
    it("AC22: caps each IDR discount to the subtotal IDR that is left, in row order", () => {
        const charges = [discountFixed(0.01), discountFixed(0.01), discountFixed(0.01)];
        expect(previewChargeAmounts(0.03, charges, 2.5).map((row) => row.amountIdr)).toEqual([0.03, 0.03, 0.02]);
        expect(summarizeChargeScopes(0.03, charges, 2.5)).toMatchObject({
            subtotalIdr: 0.08, discountIdr: 0.08, netGoodsIdr: 0, totalIdr: 0, supplierPayableIdr: 0, discount: 0.03, netGoods: 0, total: 0,
        });
    });
    it("previews the IDR totals of a non-IDR PO with a discount and a VAT", () => {
        const charges: ScopeCharge[] = [discountFixed(10), { charge_type: "PERCENT", percent_value: 11, billed_by: "SUPPLIER", treatment: "INPUT_VAT" }];
        expect(summarizeChargeScopes(100, charges, 16000)).toMatchObject({
            subtotal: 100, discount: 10, netGoods: 90, total: 99.9, supplierPayable: 99.9,
            subtotalIdr: 1_600_000, discountIdr: 160_000, netGoodsIdr: 1_440_000, totalIdr: 1_598_400, supplierPayableIdr: 1_598_400,
        });
    });
});
