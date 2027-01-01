import { describe, expect, it } from "vitest";
import { purchaseOrderDateRuleOf } from "@erp/shared/purchase/po/po-date-rule";
import { hintForRule, isOutsidePoDateRange } from "@/features/purchase/po/po-date-rule-hint";

// po-date-lock BR4, BR5: the picker allows every day up to the end of the business month; no WO month limits it.
describe("hintForRule", () => {
    it("allows a past month up to the current month", () => {
        expect(hintForRule(purchaseOrderDateRuleOf("2026-11"))).toEqual({ max: "2026-11-30", helper: "Boleh bulan lalu s.d. November 2026" });
    });
    it("never locks the range to a month, even for a WO_MONTH rule of the contract", () => {
        expect(hintForRule({ kind: "WO_MONTH", month: 10, year: 2026 })).toEqual({ max: "2026-10-31", helper: "Boleh bulan lalu s.d. Oktober 2026" });
    });
    it("ends a month at its last day, including February of a leap year", () => {
        expect(hintForRule(purchaseOrderDateRuleOf("2028-02")).max).toBe("2028-02-29");
    });
});

// The calendar disables only a day after the range; there is no lower bound.
describe("isOutsidePoDateRange", () => {
    const hint = hintForRule(purchaseOrderDateRuleOf("2026-11"));
    it("accepts any past day and the last day of the business month", () => {
        expect(isOutsidePoDateRange(hint, new Date(2026, 0, 15))).toBe(false);
        expect(isOutsidePoDateRange(hint, new Date(2026, 10, 30))).toBe(false);
    });
    it("rejects the first day of the next month", () => {
        expect(isOutsidePoDateRange(hint, new Date(2026, 11, 1))).toBe(true);
    });
});
