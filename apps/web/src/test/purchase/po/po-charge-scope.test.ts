import { describe, expect, it } from "vitest";
import { summarizeChargeScopes } from "@/features/purchase/po/po-charge-scope";

describe("summarizeChargeScopes", () => {
    it("splits supplier payable and third party with server rounding", () => {
        expect(summarizeChargeScopes(10000, [
            { charge_type: "PERCENT", percent_value: 11, billed_by: "SUPPLIER" },
            { charge_type: "FIXED", fixed_amount: 500, billed_by: "THIRD_PARTY" },
        ], 2200)).toEqual({ subtotal: 10000, supplierPayable: 11100, thirdParty: 500, total: 11600, subtotalIdr: 22000000, supplierPayableIdr: 24420000, thirdPartyIdr: 1100000, totalIdr: 25520000 });
    });
    it("treats a charge without billed_by as supplier-billed (unknown category yet)", () => {
        expect(summarizeChargeScopes(100, [{ charge_type: "FIXED", fixed_amount: 5 }], 1).supplierPayable).toBe(105);
    });
});
