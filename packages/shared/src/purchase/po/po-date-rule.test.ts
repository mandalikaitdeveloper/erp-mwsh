import { describe, expect, test } from "bun:test";
import { currentPeriodMonth } from "../../lib/period-month.js";
import {
  PurchaseOrderNumberSchema,
  businessDayOf,
  isPurchaseOrderDateAllowed,
  purchaseOrderDateRuleOf,
  type PurchaseOrderDateRule,
} from "./po-date-rule.js";

const iso = (date: Date): string => date.toISOString().slice(0, 10);

describe("isPurchaseOrderDateAllowed", () => {
  // A stored WO_MONTH rule still parses (response compatibility, po-date-lock api.md); the server sends only UP_TO_MONTH.
  const october: PurchaseOrderDateRule = { kind: "WO_MONTH", month: 10, year: 2026 };
  const free = purchaseOrderDateRuleOf("2026-11");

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

  test("accepts the last day of the current month and a past year", () => {
    expect(isPurchaseOrderDateAllowed(free, new Date("2026-11-30"))).toBe(true);
    expect(isPurchaseOrderDateAllowed(free, new Date("2025-12-31"))).toBe(true);
  });

  test("AC31: the current business month is December when the UTC month is still November", () => {
    const now = new Date("2026-11-30T18:00:00Z");

    const rule = purchaseOrderDateRuleOf(currentPeriodMonth(now));

    expect(rule).toEqual({ kind: "UP_TO_MONTH", month: 12, year: 2026 });
    expect(isPurchaseOrderDateAllowed(rule, new Date("2026-12-01"))).toBe(true);
  });

  test("reads the calendar day of a date-only ISO string", () => {
    expect(isPurchaseOrderDateAllowed(october, "2026-10-31")).toBe(true);
    expect(isPurchaseOrderDateAllowed(october, "2026-11-01")).toBe(false);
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
