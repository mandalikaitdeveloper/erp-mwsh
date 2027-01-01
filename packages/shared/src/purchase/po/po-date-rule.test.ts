import { describe, expect, test } from "bun:test";
import { currentPeriodMonth } from "../../lib/period-month.js";
import {
  PurchaseOrderNumberSchema,
  addToPoDefaultDate,
  businessDayOf,
  isPurchaseOrderDateAllowed,
  purchaseOrderDateRuleOf,
  resolvePurchaseOrderDateRule,
} from "./po-date-rule.js";

const NOV_25 = new Date("2026-11-25T05:00:00Z");
const iso = (date: Date): string => date.toISOString().slice(0, 10);

describe("resolvePurchaseOrderDateRule", () => {
  test("returns WO_MONTH for exactly one distinct WO month (BR2)", () => {
    expect(resolvePurchaseOrderDateRule(["2026-10"], "2026-11")).toEqual({ kind: "WO_MONTH", month: 10, year: 2026 });
  });

  test("counts the same month on several lines as one month (BR2)", () => {
    expect(resolvePurchaseOrderDateRule(["2026-10", "2026-10"], "2026-11")).toEqual({ kind: "WO_MONTH", month: 10, year: 2026 });
  });

  test("returns UP_TO_MONTH with the current business month for no WO month (BR3)", () => {
    expect(resolvePurchaseOrderDateRule([], "2026-11")).toEqual({ kind: "UP_TO_MONTH", month: 11, year: 2026 });
  });

  test("returns UP_TO_MONTH for two distinct WO months (BR3, AC7)", () => {
    expect(resolvePurchaseOrderDateRule(["2026-10", "2026-11"], "2026-11")).toEqual({ kind: "UP_TO_MONTH", month: 11, year: 2026 });
  });
});

describe("isPurchaseOrderDateAllowed", () => {
  const october = resolvePurchaseOrderDateRule(["2026-10"], "2026-11");
  const free = resolvePurchaseOrderDateRule([], "2026-11");

  test("AC2: a WO-locked draft refuses a date outside the WO month", () => {
    expect(isPurchaseOrderDateAllowed(october, new Date("2026-11-25"))).toBe(false);
    expect(isPurchaseOrderDateAllowed(october, new Date("2026-09-30"))).toBe(false);
  });

  test("AC3: a WO-locked PO accepts every day of the WO month", () => {
    expect(isPurchaseOrderDateAllowed(october, new Date("2026-10-01"))).toBe(true);
    expect(isPurchaseOrderDateAllowed(october, new Date("2026-10-15"))).toBe(true);
    expect(isPurchaseOrderDateAllowed(october, new Date("2026-10-31"))).toBe(true);
  });

  test("AC4: a PO with one WO month and a manual line is WO-locked", () => {
    expect(isPurchaseOrderDateAllowed(october, new Date("2026-11-02"))).toBe(false);
  });

  test("AC5: a free PO accepts a past month", () => {
    expect(isPurchaseOrderDateAllowed(free, new Date("2026-09-10"))).toBe(true);
  });

  test("AC6, AC18: a free PO refuses a month after the current business month", () => {
    expect(isPurchaseOrderDateAllowed(free, new Date("2026-12-01"))).toBe(false);
    expect(isPurchaseOrderDateAllowed(free, new Date("2026-12-02"))).toBe(false);
    expect(isPurchaseOrderDateAllowed(free, new Date("2027-01-15"))).toBe(false);
  });

  test("AC7: a PO with WOs of October and November accepts September", () => {
    const mixed = resolvePurchaseOrderDateRule(["2026-10", "2026-11"], "2026-11");
    expect(isPurchaseOrderDateAllowed(mixed, new Date("2026-09-30"))).toBe(true);
  });

  test("accepts the last day of the current month and a past year", () => {
    expect(isPurchaseOrderDateAllowed(free, new Date("2026-11-30"))).toBe(true);
    expect(isPurchaseOrderDateAllowed(free, new Date("2025-12-31"))).toBe(true);
  });

  test("AC31: the current business month is December when the UTC month is still November", () => {
    const now = new Date("2026-11-30T18:00:00Z");

    const rule = resolvePurchaseOrderDateRule([], currentPeriodMonth(now));

    expect(rule).toEqual({ kind: "UP_TO_MONTH", month: 12, year: 2026 });
    expect(isPurchaseOrderDateAllowed(rule, new Date("2026-12-01"))).toBe(true);
  });

  test("reads the calendar day of a date-only ISO string", () => {
    expect(isPurchaseOrderDateAllowed(october, "2026-10-31")).toBe(true);
    expect(isPurchaseOrderDateAllowed(october, "2026-11-01")).toBe(false);
  });
});

describe("addToPoDefaultDate (BR4)", () => {
  test("AC8: an earlier WO month gives the last day of that month", () => {
    expect(iso(addToPoDefaultDate("2026-10", NOV_25))).toBe("2026-10-31");
  });

  test("gives day 29 for February of a leap year and day 28 otherwise", () => {
    expect(iso(addToPoDefaultDate("2024-02", NOV_25))).toBe("2024-02-29");
    expect(iso(addToPoDefaultDate("2026-02", NOV_25))).toBe("2026-02-28");
  });

  test("AC9: the current business month gives the business today", () => {
    expect(iso(addToPoDefaultDate("2026-11", NOV_25))).toBe("2026-11-25");
  });

  test("AC10: a later WO month gives day 1 of that month", () => {
    expect(iso(addToPoDefaultDate("2026-12", NOV_25))).toBe("2026-12-01");
  });

  test("AC11: at 2026-11-30T22:00Z the business day is 2026-12-01 and a December WO gives that day", () => {
    expect(iso(addToPoDefaultDate("2026-12", new Date("2026-11-30T22:00:00Z")))).toBe("2026-12-01");
  });

  test("uses the business day, not the UTC day, for the current month", () => {
    expect(iso(addToPoDefaultDate("2026-11", new Date("2026-11-24T20:00:00Z")))).toBe("2026-11-25");
  });
});

describe("businessDayOf (po-date-lock BR1)", () => {
  test("gives the Asia/Jakarta day at 10:00 WIB (AC1)", () => {
    expect(iso(businessDayOf(new Date("2027-01-05T03:00:00Z")))).toBe("2027-01-05");
  });

  test("gives the Asia/Jakarta day, not the UTC day, at 02:30 WIB (AC3)", () => {
    expect(iso(businessDayOf(new Date("2027-01-04T19:30:00Z")))).toBe("2027-01-05");
  });

  test("returns UTC midnight, the DATE column form", () => {
    expect(businessDayOf(new Date("2027-01-04T19:30:00Z")).toISOString()).toBe("2027-01-05T00:00:00.000Z");
  });
});

describe("purchaseOrderDateRuleOf (po-date-lock BR4, BR5)", () => {
  test("is always UP_TO_MONTH of the current business month", () => {
    expect(purchaseOrderDateRuleOf("2027-01")).toEqual({ kind: "UP_TO_MONTH", month: 1, year: 2027 });
  });

  test("allows a date in an earlier month and rejects a later month (AC8, AC9)", () => {
    const rule = purchaseOrderDateRuleOf("2027-01");
    expect(isPurchaseOrderDateAllowed(rule, new Date("2026-12-20T00:00:00Z"))).toBe(true);
    expect(isPurchaseOrderDateAllowed(rule, new Date("2027-02-03T00:00:00Z"))).toBe(false);
  });
});

describe("PurchaseOrderNumberSchema (AC21, BR5)", () => {
  test("accepts any stored number: both widths and every legacy format", () => {
    for (const value of ["POI20261003001", "POL20261014001-A", "FOM15102026-012", "PO-202610-0011", "PO-202610-000011"]) {
      expect(PurchaseOrderNumberSchema.safeParse(value).success).toBe(true);
    }
  });

  test("rejects an empty string and a 21-character string", () => {
    expect(PurchaseOrderNumberSchema.safeParse("").success).toBe(false);
    expect(PurchaseOrderNumberSchema.safeParse(`${"X".repeat(21)}`).success).toBe(false);
  });
});
