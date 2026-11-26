import { describe, expect, test } from "bun:test";
import { currentPeriodMonth } from "../../lib/period-month.js";
import {
  ManualPurchaseOrderNumberSchema,
  PurchaseOrderNumberSchema,
  addToPoDefaultDate,
  isPurchaseOrderDateAllowed,
  purchaseOrderNumberYyyymm,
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

describe("PurchaseOrderNumberSchema (AC21, BR5)", () => {
  test("accepts PO-YYYYMM-NNNN and PO-YYYYMM-NNNNNN", () => {
    expect(PurchaseOrderNumberSchema.safeParse("PO-202610-0050").success).toBe(true);
    expect(PurchaseOrderNumberSchema.safeParse("PO-202612-9999").success).toBe(true);
    expect(PurchaseOrderNumberSchema.safeParse("PO-202601-0001").success).toBe(true);
    expect(PurchaseOrderNumberSchema.safeParse("PO-202611-0123").success).toBe(true);
    expect(PurchaseOrderNumberSchema.safeParse("PO-202611-000123").success).toBe(true);
    expect(PurchaseOrderNumberSchema.safeParse("PO-202612-999999").success).toBe(true);
  });

  test("rejects the short format PO-2026-10-50", () => {
    const parsed = PurchaseOrderNumberSchema.safeParse("PO-2026-10-50");
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]?.message).toBe("Format nomor PO: PO-YYYYMM-NNNN atau PO-YYYYMM-NNNNNN");
  });

  test("rejects month 00 and month 13 in both widths", () => {
    expect(PurchaseOrderNumberSchema.safeParse("PO-202600-0001").success).toBe(false);
    expect(PurchaseOrderNumberSchema.safeParse("PO-202613-0001").success).toBe(false);
    expect(PurchaseOrderNumberSchema.safeParse("PO-202600-000001").success).toBe(false);
    expect(PurchaseOrderNumberSchema.safeParse("PO-202613-000001").success).toBe(false);
  });

  test("rejects an all-zero sequence in both widths", () => {
    expect(PurchaseOrderNumberSchema.safeParse("PO-202610-0000").success).toBe(false);
    expect(PurchaseOrderNumberSchema.safeParse("PO-202611-000000").success).toBe(false);
  });

  test("rejects a short, a five-digit, and a seven-digit sequence", () => {
    expect(PurchaseOrderNumberSchema.safeParse("PO-202610-050").success).toBe(false);
    expect(PurchaseOrderNumberSchema.safeParse("PO-202610-10000").success).toBe(false);
    expect(PurchaseOrderNumberSchema.safeParse("PO-202611-1000000").success).toBe(false);
  });

  test("rejects a lowercase prefix, spaces, and an empty string", () => {
    expect(PurchaseOrderNumberSchema.safeParse("po-202610-0050").success).toBe(false);
    expect(PurchaseOrderNumberSchema.safeParse(" PO-202610-0050").success).toBe(false);
    expect(PurchaseOrderNumberSchema.safeParse("").success).toBe(false);
  });

  test("exposes the YYYYMM of a number in both widths", () => {
    expect(purchaseOrderNumberYyyymm("PO-202610-0050")).toBe("202610");
    expect(purchaseOrderNumberYyyymm("PO-202611-000123")).toBe("202611");
  });
});

describe("ManualPurchaseOrderNumberSchema (BR6, AC11, AC12)", () => {
  test("accepts exactly six sequence digits from 000001 to 999999", () => {
    expect(ManualPurchaseOrderNumberSchema.safeParse("PO-202611-000001").success).toBe(true);
    expect(ManualPurchaseOrderNumberSchema.safeParse("PO-202611-000200").success).toBe(true);
    expect(ManualPurchaseOrderNumberSchema.safeParse("PO-202611-999999").success).toBe(true);
  });

  test("AC11: rejects a four-digit manual number with the manual message", () => {
    const parsed = ManualPurchaseOrderNumberSchema.safeParse("PO-202611-0200");

    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues[0]?.message).toBe("Format nomor PO: PO-YYYYMM-NNNNNN");
  });

  test("AC12: rejects an all-zero and a seven-digit sequence with the same message", () => {
    for (const value of ["PO-202611-000000", "PO-202611-1000000"]) {
      const parsed = ManualPurchaseOrderNumberSchema.safeParse(value);
      expect(parsed.success).toBe(false);
      expect(parsed.error?.issues[0]?.message).toBe("Format nomor PO: PO-YYYYMM-NNNNNN");
    }
  });

  test("rejects month 00 and month 13", () => {
    expect(ManualPurchaseOrderNumberSchema.safeParse("PO-202600-000001").success).toBe(false);
    expect(ManualPurchaseOrderNumberSchema.safeParse("PO-202613-000001").success).toBe(false);
  });

  test("the stored schema stays wider than the manual schema", () => {
    expect(PurchaseOrderNumberSchema.safeParse("PO-202611-0200").success).toBe(true);
    expect(ManualPurchaseOrderNumberSchema.safeParse("PO-202611-0200").success).toBe(false);
  });
});
