import { describe, expect, it } from "vitest";
import { isOutsidePoDateRange, poDateRuleHint, woMonthsFor } from "@/features/purchase/po/po-date-rule-hint";

// BR2, BR3: the picker range and the helper text follow the shared PO date rule.
describe("poDateRuleHint (BR2, BR3)", () => {
    it("locks the PO date to the WO month when the WO months are one month", () => {
        expect(poDateRuleHint(["2026-10"], "2026-11")).toEqual({
            min: "2026-10-01", max: "2026-10-31", helper: "Mengikuti bulan WO: Oktober 2026",
        });
    });
    it("allows a past month up to the current month for a free PO", () => {
        expect(poDateRuleHint([], "2026-11")).toEqual({ max: "2026-11-30", helper: "Boleh bulan lalu s.d. November 2026" });
    });
    it("treats WOs of two months as a free PO", () => {
        expect(poDateRuleHint(["2026-10", "2026-11"], "2026-11")).toEqual({ max: "2026-11-30", helper: "Boleh bulan lalu s.d. November 2026" });
    });
    it("ends a WO month at its last day, including February of a leap year", () => {
        expect(poDateRuleHint(["2028-02"], "2026-11")).toMatchObject({ min: "2028-02-01", max: "2028-02-29" });
    });
});

// The calendar disables a day outside the range; a free PO has no lower bound.
describe("isOutsidePoDateRange", () => {
    const locked = poDateRuleHint(["2026-10"], "2026-11");
    it("accepts the first and last day of a WO month", () => {
        expect(isOutsidePoDateRange(locked, new Date(2026, 9, 1))).toBe(false);
        expect(isOutsidePoDateRange(locked, new Date(2026, 9, 31))).toBe(false);
    });
    it("rejects a day before or after the WO month", () => {
        expect(isOutsidePoDateRange(locked, new Date(2026, 8, 30))).toBe(true);
        expect(isOutsidePoDateRange(locked, new Date(2026, 10, 1))).toBe(true);
    });
    it("has no lower bound for a free PO, and stops after the current month", () => {
        const free = poDateRuleHint([], "2026-11");
        expect(isOutsidePoDateRange(free, new Date(2026, 0, 15))).toBe(false);
        expect(isOutsidePoDateRange(free, new Date(2026, 10, 30))).toBe(false);
        expect(isOutsidePoDateRange(free, new Date(2026, 11, 1))).toBe(true);
    });
});

describe("woMonthsFor", () => {
    const known = [
        { work_order_id: 7, month: 10, year: 2026 },
        { work_order_id: 9, month: 11, year: 2026 },
    ];
    it("reads the month of each allocation the form still holds", () => {
        expect(woMonthsFor([7, 9], known)).toEqual(["2026-10", "2026-11"]);
    });
    it("gives no month for a work order the PO detail does not list", () => {
        expect(woMonthsFor([42], known)).toEqual([]);
    });
});
