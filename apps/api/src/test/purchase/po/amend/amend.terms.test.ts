import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { resolveAmendPaymentTerms, type ExistingAmendTerm } from "../../../../modules/application/purchase/po/amend/amend.utils.js";

const d = (v: string) => new Prisma.Decimal(v);
const day = (v: string) => new Date(`${v}T00:00:00.000Z`);
let counter = 0;
const newSlug = () => `pot-new-${++counter}`;
const paid = (slug: string, amount: string, amountIdr: string, due: string, sortOrder: number): ExistingAmendTerm => ({
  slug, amount: d(amount), amount_idr: d(amountIdr), percent_of_total: d("0"), due_date: day(due),
  status: "PAID", paid_amount: d(amount), paid_at: day("2026-10-01"), paid_by: "fin@x.id", sort_order: sortOrder,
});
const unpaid = (slug: string, amount: string, due: string, sortOrder: number): ExistingAmendTerm => ({
  slug, amount: d(amount), amount_idr: d(amount), percent_of_total: d("0"), due_date: day(due),
  status: "UNPAID", paid_amount: d("0"), paid_at: null, paid_by: null, sort_order: sortOrder,
});
const run = (total: string, rate: string, existing: ExistingAmendTerm[], incoming: Array<{ slug?: string; amount: number; due_date: string }>) =>
  resolveAmendPaymentTerms({
    totalAmount: d(total), totalAmountIdr: d(total).mul(d(rate)).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
    exchangeRate: d(rate), existing, incoming: incoming.map((t) => ({ ...t, due_date: day(t.due_date) })), newSlug,
  });

describe("resolveAmendPaymentTerms", () => {
  test("keeps PAID nominal and lets the last UNPAID term absorb the remainder", () => {
    const terms = run("1560", "16000", [paid("p1", "500", "8000000", "2026-10-20", 0), unpaid("u1", "1000", "2026-11-15", 1)], [
      { slug: "p1", amount: 500, due_date: "2026-10-20" },
      { slug: "u1", amount: 600, due_date: "2026-11-15" },
      { amount: 1, due_date: "2026-12-15" },
    ]);
    expect(terms.map((t) => [t.slug, t.amount.toFixed(2), t.status])).toEqual([
      ["p1", "500.00", "PAID"], ["u1", "600.00", "UNPAID"], ["pot-new-1", "460.00", "UNPAID"],
    ]);
    expect(terms[0]!.amountIdr.toFixed(2)).toBe("8000000.00");
    expect(terms.reduce((s, t) => s.add(t.amount), d("0")).toFixed(2)).toBe("1560.00");
    expect(terms.reduce((s, t) => s.add(t.amountIdr), d("0")).toFixed(2)).toBe("24960000.00");
    expect(terms.map((t) => t.percentOfTotal.toFixed(2))).toEqual(["32.05", "38.46", "29.49"]);
    expect(terms.map((t) => t.sortOrder)).toEqual([0, 1, 2]);
  });

  test("rejects a PAID term that is missing or has a changed due date", () => {
    const existing = [paid("p1", "500", "500", "2026-10-20", 0)];
    expect(() => run("1000", "1", existing, [{ amount: 1000, due_date: "2026-11-01" }])).toThrow(expect.objectContaining({ code: "PAID_PAYMENT_TERM_LOCKED" }));
    expect(() => run("1000", "1", existing, [{ slug: "p1", amount: 500, due_date: "2026-10-21" }, { amount: 500, due_date: "2026-11-01" }])).toThrow(expect.objectContaining({ code: "PAID_PAYMENT_TERM_LOCKED" }));
  });

  test("rejects a PAID term whose nominal changed", () => {
    expect(() => run("1000", "1", [paid("p1", "500", "500", "2026-10-20", 0)], [
      { slug: "p1", amount: 400, due_date: "2026-10-20" }, { amount: 600, due_date: "2026-11-01" },
    ])).toThrow(expect.objectContaining({ code: "PAID_PAYMENT_TERM_AMOUNT_LOCKED" }));
  });

  test("rejects a total below the paid amount", () => {
    expect(() => run("400", "1", [paid("p1", "500", "500", "2026-10-20", 0)], [
      { slug: "p1", amount: 500, due_date: "2026-10-20" },
    ])).toThrow(expect.objectContaining({ code: "AMEND_TOTAL_BELOW_PAID" }));
  });

  test("rejects when earlier UNPAID terms leave nothing for the last one", () => {
    expect(() => run("1000", "1", [], [
      { amount: 1000, due_date: "2026-10-20" }, { amount: 5, due_date: "2026-11-20" },
    ])).toThrow(expect.objectContaining({ code: "PAYMENT_TERMS_EXCEED_TOTAL", message: "Nominal termin melebihi tagihan supplier" }));
  });

  test("rejects all-PAID terms whose sum differs from the total", () => {
    expect(() => run("1200", "1", [paid("p1", "1000", "1000", "2026-10-20", 0)], [
      { slug: "p1", amount: 1000, due_date: "2026-10-20" },
    ])).toThrow(expect.objectContaining({ code: "PAYMENT_TERMS_TOTAL_MISMATCH", message: "Total termin tidak sama dengan tagihan supplier" }));
  });

  test("rejects all-PAID terms whose IDR sum differs from the IDR total (Codex F3)", () => {
    expect(() => run("1000", "1", [paid("p1", "1000", "999.99", "2026-10-20", 0)], [
      { slug: "p1", amount: 1000, due_date: "2026-10-20" },
    ])).toThrow(expect.objectContaining({ code: "PAYMENT_TERMS_TOTAL_MISMATCH", message: "Total termin tidak sama dengan tagihan supplier" }));
  });

  test("accepts all-PAID terms equal to the total", () => {
    const terms = run("1000", "1", [paid("p1", "1000", "1000", "2026-10-20", 0)], [{ slug: "p1", amount: 1000, due_date: "2026-10-20" }]);
    expect(terms).toHaveLength(1);
  });

  test("allows an empty term list when nothing is PAID", () => {
    expect(run("1000", "1", [unpaid("u1", "1000", "2026-10-20", 0)], [])).toEqual([]);
  });

  test("ignores the client nominal of the last UNPAID term", () => {
    const terms = run("1000", "1", [], [{ amount: 300, due_date: "2026-10-20" }, { amount: 999, due_date: "2026-11-20" }]);
    expect(terms[1]!.amount.toFixed(2)).toBe("700.00");
  });
});
