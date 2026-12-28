import { describe, expect, test } from "bun:test";
import {
  PURCHASE_PAYMENT_UPCOMING_DAYS,
  derivePaymentTermStatus,
  forecastPeriods,
  paymentTermFlags,
} from "./payment-term-status.js";

// PO-A of the payment README: term 1 due 4 Jan (30M), term 2 due 15 Jan (40M), term 3 due 30 Jan (30M), 2027.
const TERM_1 = { due_date: "2027-01-04", amount: 30_000_000 };
const TERM_2 = { due_date: "2027-01-15", amount: 40_000_000 };
const TERM_3 = { due_date: "2027-01-30", amount: 30_000_000 };

describe("derivePaymentTermStatus", () => {
  test("AC2: Paid, Due Today, and Scheduled on 15 Jan 2027", () => {
    const today = "2027-01-15";
    expect(derivePaymentTermStatus({ ...TERM_1, paid_amount: 30_000_000 }, today)).toBe("PAID");
    expect(derivePaymentTermStatus({ ...TERM_2, paid_amount: 0 }, today)).toBe("DUE_TODAY");
    expect(derivePaymentTermStatus({ ...TERM_3, paid_amount: 0 }, today)).toBe("SCHEDULED");
  });

  test("AC3: Overdue and Upcoming (7 days left) on 23 Jan 2027", () => {
    const today = "2027-01-23";
    expect(derivePaymentTermStatus({ ...TERM_2, paid_amount: 0 }, today)).toBe("OVERDUE");
    expect(derivePaymentTermStatus({ ...TERM_3, paid_amount: 0 }, today)).toBe("UPCOMING");
  });

  test("AC4: 14 days left is Scheduled, not Upcoming (BR4)", () => {
    expect(derivePaymentTermStatus({ ...TERM_3, paid_amount: 0 }, "2027-01-16")).toBe("SCHEDULED");
    expect(PURCHASE_PAYMENT_UPCOMING_DAYS).toBe(7);
  });

  test("8 days left is Scheduled and 7 days left is Upcoming (window edge)", () => {
    expect(derivePaymentTermStatus({ ...TERM_3, paid_amount: 0 }, "2027-01-22")).toBe("SCHEDULED");
    expect(derivePaymentTermStatus({ ...TERM_3, paid_amount: 0 }, "2027-01-23")).toBe("UPCOMING");
  });

  test("remaining 0 is Paid even after the due date (BR3)", () => {
    expect(derivePaymentTermStatus({ ...TERM_1, paid_amount: 30_000_000 }, "2027-03-01")).toBe("PAID");
  });

  test("a term without a due date is Not Scheduled (BR1)", () => {
    expect(derivePaymentTermStatus({ due_date: null, amount: 10, paid_amount: 0 }, "2027-01-15")).toBe("NOT_SCHEDULED");
  });
});

describe("paymentTermFlags", () => {
  test("AC26: term 3 is Upcoming and Partially Paid; terms 1 and 2 are Paid without the flag", () => {
    const today = "2027-01-23";
    const term3 = { ...TERM_3, paid_amount: 10_000_000 };
    expect(derivePaymentTermStatus(term3, today)).toBe("UPCOMING");
    expect(paymentTermFlags({ ...term3, status: "UPCOMING", has_invoice: true })).toEqual({ partially_paid: true, missing_invoice: false });
    const term1 = { ...TERM_1, paid_amount: 30_000_000 };
    expect(paymentTermFlags({ ...term1, status: "PAID", has_invoice: true }).partially_paid).toBe(false);
    const term2 = { ...TERM_2, paid_amount: 40_000_000 };
    expect(paymentTermFlags({ ...term2, status: "PAID", has_invoice: true }).partially_paid).toBe(false);
  });

  test("BR9: Missing Invoice needs no invoice and Upcoming, Due Today, Overdue, or a paid amount above 0", () => {
    const base = { amount: 100, paid_amount: 0, has_invoice: false };
    expect(paymentTermFlags({ ...base, status: "UPCOMING" }).missing_invoice).toBe(true);
    expect(paymentTermFlags({ ...base, status: "DUE_TODAY" }).missing_invoice).toBe(true);
    expect(paymentTermFlags({ ...base, status: "OVERDUE" }).missing_invoice).toBe(true);
    expect(paymentTermFlags({ ...base, status: "SCHEDULED" }).missing_invoice).toBe(false);
    expect(paymentTermFlags({ ...base, status: "SCHEDULED", paid_amount: 10 }).missing_invoice).toBe(true);
    expect(paymentTermFlags({ ...base, status: "UPCOMING", has_invoice: true }).missing_invoice).toBe(false);
  });

  test("a Not Scheduled row has no flags (BR22)", () => {
    expect(paymentTermFlags({ amount: 100, paid_amount: 40, status: "NOT_SCHEDULED", has_invoice: false })).toEqual({ partially_paid: false, missing_invoice: false });
  });
});

describe("forecastPeriods (BR7)", () => {
  test("splits a 31-day month into days 1-7, 8-14, 15-21, 22-31", () => {
    expect(forecastPeriods("2027-01")).toEqual([
      { start_day: 1, end_day: 7, from: "2027-01-01", to: "2027-01-07" },
      { start_day: 8, end_day: 14, from: "2027-01-08", to: "2027-01-14" },
      { start_day: 15, end_day: 21, from: "2027-01-15", to: "2027-01-21" },
      { start_day: 22, end_day: 31, from: "2027-01-22", to: "2027-01-31" },
    ]);
  });

  test("the last period ends on day 28 in a non-leap February and day 29 in a leap one", () => {
    expect(forecastPeriods("2027-02")[3]).toMatchObject({ start_day: 22, end_day: 28, to: "2027-02-28" });
    expect(forecastPeriods("2028-02")[3]).toMatchObject({ start_day: 22, end_day: 29, to: "2028-02-29" });
  });
});
