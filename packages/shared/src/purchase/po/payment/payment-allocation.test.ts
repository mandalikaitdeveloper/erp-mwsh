import { describe, expect, it } from "bun:test";
import {
  allocatePurchaseOrderPayments,
  type AllocationPaymentInput,
  type AllocationTermInput,
} from "./payment-allocation.js";

const terms = (...amounts: string[]): AllocationTermInput[] =>
  amounts.map((amount, index) => ({ key: `t${index + 1}`, planned_amount: amount, planned_amount_idr: amount }));

let sequence = 0;
const manual = (amount: string, overrides: Partial<AllocationPaymentInput> = {}): AllocationPaymentInput => {
  sequence += 1;
  return {
    id: `p${sequence}`, source: "MANUAL", amount, paid_on: "2026-12-01",
    created_at: `2026-12-01T00:00:${String(sequence).padStart(2, "0")}.000Z`, legacy_term_key: null, ...overrides,
  };
};

const summary = (result: ReturnType<typeof allocatePurchaseOrderPayments>) =>
  result.terms.map((term) => ({ amount: term.amount, paid: term.paid_amount, closed: term.closed }));

// Exact money arithmetic for the assertions: decimal strings with 2 decimals to integer cents (D07).
function sumCents(values: string[]): bigint {
  return values.reduce((sum, value) => {
    const [whole = "0", fraction = ""] = value.split(".");
    return sum + BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  }, 0n);
}

describe("allocatePurchaseOrderPayments (flow.md#allocation)", () => {
  it("returns the plan untouched without payments", () => {
    const result = allocatePurchaseOrderPayments({ terms: terms("1000.00", "1000.00", "1000.00"), payments: [], exchange_rate: "1" });
    expect(summary(result)).toEqual([
      { amount: "1000.00", paid: "0.00", closed: false },
      { amount: "1000.00", paid: "0.00", closed: false },
      { amount: "1000.00", paid: "0.00", closed: false },
    ]);
    expect(result.terms.every((term) => term.closing_payment_id === null)).toBe(true);
    expect(result.unallocated_amount).toBe("0.00");
  });

  it("AC1: paying 2.000 closes terms 1 and 2 and leaves term 3 open", () => {
    const result = allocatePurchaseOrderPayments({ terms: terms("1000", "1000", "1000"), payments: [manual("2000")], exchange_rate: "1" });
    expect(summary(result)).toEqual([
      { amount: "1000.00", paid: "1000.00", closed: true },
      { amount: "1000.00", paid: "1000.00", closed: true },
      { amount: "1000.00", paid: "0.00", closed: false },
    ]);
    expect(result.terms[0]!.closing_payment_id).toBe(result.terms[1]!.closing_payment_id);
    expect(result.terms[2]!.closing_payment_id).toBeNull();
  });

  it("AC2: paying 1.500 closes term 1, closes term 2 at 500, and term 3 becomes 1.500", () => {
    const result = allocatePurchaseOrderPayments({ terms: terms("1000", "1000", "1000"), payments: [manual("1500")], exchange_rate: "1" });
    expect(summary(result)).toEqual([
      { amount: "1000.00", paid: "1000.00", closed: true },
      { amount: "500.00", paid: "500.00", closed: true },
      { amount: "1500.00", paid: "0.00", closed: false },
    ]);
  });

  it("AC3: paying 600 closes term 1 at 600, term 2 becomes 1.400, term 3 stays 1.000", () => {
    const result = allocatePurchaseOrderPayments({ terms: terms("1000", "1000", "1000"), payments: [manual("600")], exchange_rate: "1" });
    expect(summary(result)).toEqual([
      { amount: "600.00", paid: "600.00", closed: true },
      { amount: "1400.00", paid: "0.00", closed: false },
      { amount: "1000.00", paid: "0.00", closed: false },
    ]);
  });

  it("AC4: underpaying the last open term keeps it open with 400 left", () => {
    const result = allocatePurchaseOrderPayments({
      terms: terms("1000", "1000", "1000"), payments: [manual("1000"), manual("1000"), manual("600")], exchange_rate: "1",
    });
    expect(summary(result)).toEqual([
      { amount: "1000.00", paid: "1000.00", closed: true },
      { amount: "1000.00", paid: "1000.00", closed: true },
      { amount: "1000.00", paid: "600.00", closed: false },
    ]);
  });

  it("AC7: 600 paid, then Bayar Lunas 2.400 closes every term", () => {
    const first = manual("600");
    const second = manual("2400");
    const result = allocatePurchaseOrderPayments({ terms: terms("1000", "1000", "1000"), payments: [first, second], exchange_rate: "1" });
    expect(summary(result)).toEqual([
      { amount: "600.00", paid: "600.00", closed: true },
      { amount: "1400.00", paid: "1400.00", closed: true },
      { amount: "1000.00", paid: "1000.00", closed: true },
    ]);
    expect(result.terms[0]!.closing_payment_id).toBe(first.id);
    expect(result.terms[1]!.closing_payment_id).toBe(second.id);
    expect(result.terms[2]!.closing_payment_id).toBe(second.id);
    expect(result.unallocated_amount).toBe("0.00");
  });

  it("AC8: cancelling the 600 payment reallocates the 1.400 payment", () => {
    const remaining = manual("1400");
    const result = allocatePurchaseOrderPayments({ terms: terms("1000", "1000", "1000"), payments: [remaining], exchange_rate: "1" });
    expect(summary(result)).toEqual([
      { amount: "1000.00", paid: "1000.00", closed: true },
      { amount: "400.00", paid: "400.00", closed: true },
      { amount: "1600.00", paid: "0.00", closed: false },
    ]);
  });

  it("AC14: USD rate 15.555,55, terms 100 / 100, paying 60 gives IDR 933.333,00 and 2.177.777,00", () => {
    const result = allocatePurchaseOrderPayments({
      terms: [
        { key: "t1", planned_amount: "100.00", planned_amount_idr: "1555555.00" },
        { key: "t2", planned_amount: "100.00", planned_amount_idr: "1555555.00" },
      ],
      payments: [manual("60.00")],
      exchange_rate: "15555.55",
    });
    expect(result.terms[0]).toMatchObject({ amount: "60.00", amount_idr: "933333.00", paid_amount: "60.00", paid_amount_idr: "933333.00", closed: true });
    expect(result.terms[1]).toMatchObject({ amount: "140.00", amount_idr: "2177777.00", paid_amount: "0.00", paid_amount_idr: "0.00", closed: false });
    expect(sumCents(result.terms.map((term) => term.amount_idr))).toBe(311111000n);
  });

  it("keeps the IDR total when a rounding remainder moves", () => {
    const result = allocatePurchaseOrderPayments({
      terms: [
        { key: "t1", planned_amount: "100.00", planned_amount_idr: "333.33" },
        { key: "t2", planned_amount: "100.00", planned_amount_idr: "333.33" },
      ],
      payments: [manual("33.33")],
      exchange_rate: "3.3333",
    });
    // 33,33 x 3,3333 = 111,10 (round half up of 111,098889)
    expect(result.terms[0]!.amount_idr).toBe("111.10");
    expect(result.terms[1]!.amount_idr).toBe("555.56");
    expect(sumCents([result.terms[0]!.amount_idr, result.terms[1]!.amount_idr])).toBe(66666n);
  });

  it("reports a partly paid last term with its IDR share", () => {
    const result = allocatePurchaseOrderPayments({
      terms: [{ key: "t1", planned_amount: "100.00", planned_amount_idr: "1555555.00" }],
      payments: [manual("25.00")],
      exchange_rate: "15555.55",
    });
    expect(result.terms[0]).toMatchObject({ amount: "100.00", paid_amount: "25.00", paid_amount_idr: "388888.75", closed: false });
  });

  it("allocates MANUAL payments in created_at, id order, whatever the input order and whatever paid_on says", () => {
    const first = manual("600", { id: "b", paid_on: "2026-12-02", created_at: "2026-12-01T00:00:00.000Z" });
    const second = manual("1400", { id: "a", paid_on: "2026-11-30", created_at: "2026-12-05T00:00:00.000Z" });
    const forward = allocatePurchaseOrderPayments({ terms: terms("1000", "1000", "1000"), payments: [first, second], exchange_rate: "1" });
    const backward = allocatePurchaseOrderPayments({ terms: terms("1000", "1000", "1000"), payments: [second, first], exchange_rate: "1" });
    expect(backward).toEqual(forward);
    expect(forward.terms[0]!.closing_payment_id).toBe("b");
    const sameInstant = [
      manual("1000", { id: "z", created_at: "2026-12-01T00:00:00.000Z" }),
      manual("500", { id: "y", created_at: "2026-12-01T00:00:00.000Z" }),
    ];
    const tie = allocatePurchaseOrderPayments({ terms: terms("1000", "1000"), payments: sameInstant, exchange_rate: "1" });
    expect(tie.terms[0]!.closing_payment_id).toBe("y");
  });

  it("keeps term 1 closed when a payment recorded later has an older paid_on (record order, not paid_on order)", () => {
    const big = manual("100000000", { id: "big", paid_on: "2026-12-11", created_at: "2026-12-11T01:00:00.000Z" });
    const small = manual("1000000", { id: "small", paid_on: "2026-11-07", created_at: "2026-12-11T02:00:00.000Z" });
    const payTerms = terms("100000000", "50000000", "50000000");
    for (const payments of [[big, small], [small, big]]) {
      const result = allocatePurchaseOrderPayments({ terms: payTerms, payments, exchange_rate: "1" });
      expect(result.terms[0]).toMatchObject({ amount: "100000000.00", paid_amount: "100000000.00", closed: true, closing_payment_id: "big" });
      expect(result.terms[1]).toMatchObject({ amount: "1000000.00", paid_amount: "1000000.00", closed: true, closing_payment_id: "small" });
      expect(result.terms[2]).toMatchObject({ amount: "99000000.00", paid_amount: "0.00", closed: false });
    }
  });

  it("sorts a MANUAL payment without created_at (the preview's new payment) after every stored payment, even one with a later paid_on", () => {
    const stored = manual("1000", { id: "z", paid_on: "2026-12-09", created_at: "2026-12-01T00:00:00.000Z" });
    const { created_at: _omitted, ...fresh } = manual("500", { id: "a", paid_on: "2026-11-01" });
    for (const payments of [[stored, fresh], [fresh, stored]]) {
      const result = allocatePurchaseOrderPayments({ terms: terms("1000", "1000"), payments, exchange_rate: "1" });
      expect(result.terms[0]!.closing_payment_id).toBe("z");
      expect(result.terms[1]).toMatchObject({ paid_amount: "500.00", closed: false });
    }
  });

  it("keeps a LEGACY pin on an out-of-order PAID term and then fills the open terms around it", () => {
    const legacy = manual("700", { id: "legacy", source: "LEGACY", legacy_term_key: "t2" });
    const result = allocatePurchaseOrderPayments({
      terms: [
        { key: "t1", planned_amount: "500.00", planned_amount_idr: "500.00" },
        { key: "t2", planned_amount: "700.00", planned_amount_idr: "700.00" },
        { key: "t3", planned_amount: "800.00", planned_amount_idr: "800.00" },
      ],
      payments: [legacy, manual("600")],
      exchange_rate: "1",
    });
    expect(result.terms[1]).toMatchObject({ amount: "700.00", paid_amount: "700.00", closed: true, closing_payment_id: "legacy" });
    expect(result.terms[0]).toMatchObject({ amount: "500.00", paid_amount: "500.00", closed: true });
    expect(result.terms[2]).toMatchObject({ amount: "800.00", paid_amount: "100.00", closed: false });
  });

  it("pays an out-of-order legacy term as paid with no manual payment", () => {
    const legacy = manual("700", { id: "legacy", source: "LEGACY", legacy_term_key: "t2" });
    const result = allocatePurchaseOrderPayments({ terms: terms("500", "700"), payments: [legacy], exchange_rate: "1" });
    expect(summary(result)).toEqual([
      { amount: "500.00", paid: "0.00", closed: false },
      { amount: "700.00", paid: "700.00", closed: true },
    ]);
  });

  it("returns the part that no open term can take", () => {
    const result = allocatePurchaseOrderPayments({ terms: terms("100"), payments: [manual("150")], exchange_rate: "1" });
    expect(result.terms[0]).toMatchObject({ paid_amount: "100.00", closed: true });
    expect(result.unallocated_amount).toBe("50.00");
  });

  it("treats a planned amount 0 term as closed: it takes no money and no moved remainder", () => {
    const result = allocatePurchaseOrderPayments({
      terms: [
        { key: "t1", planned_amount: "0.00", planned_amount_idr: "0.00" },
        { key: "t2", planned_amount: "1000.00", planned_amount_idr: "1000.00" },
        { key: "t3", planned_amount: "0.00", planned_amount_idr: "0.00" },
        { key: "t4", planned_amount: "1000.00", planned_amount_idr: "1000.00" },
      ],
      payments: [manual("600")],
      exchange_rate: "1",
    });
    expect(summary(result)).toEqual([
      { amount: "0.00", paid: "0.00", closed: true },
      { amount: "600.00", paid: "600.00", closed: true },
      { amount: "0.00", paid: "0.00", closed: true },
      { amount: "1400.00", paid: "0.00", closed: false },
    ]);
    expect(result.terms[0]!.closing_payment_id).toBeNull();
    expect(result.terms[2]!.closing_payment_id).toBeNull();
    expect(result.unallocated_amount).toBe("0.00");
  });

  it("computes percent_of_total for display with a minimum of 0.01", () => {
    const result = allocatePurchaseOrderPayments({ terms: terms("1000", "1000", "1000"), payments: [manual("600")], exchange_rate: "1" });
    expect(result.terms.map((term) => term.percent_of_total)).toEqual(["20.00", "46.67", "33.33"]);
    const tiny = allocatePurchaseOrderPayments({ terms: terms("0.01", "100000"), payments: [], exchange_rate: "1" });
    expect(tiny.terms[0]!.percent_of_total).toBe("0.01");
  });

  it("does not use floats: 0.1 + 0.2 style amounts stay exact", () => {
    const result = allocatePurchaseOrderPayments({ terms: terms("0.30", "0.30"), payments: [manual("0.10"), manual("0.20")], exchange_rate: "1" });
    // 0.10 closes term 1 at 0.10 and moves 0.20 to term 2; 0.20 then partly pays term 2 (0.50).
    expect(result.terms[0]).toMatchObject({ amount: "0.10", paid_amount: "0.10", closed: true });
    expect(result.terms[1]).toMatchObject({ amount: "0.50", paid_amount: "0.20", closed: false });
  });

  it("refuses malformed amounts", () => {
    expect(() => allocatePurchaseOrderPayments({ terms: terms("1000"), payments: [manual("-1")], exchange_rate: "1" })).toThrow();
    expect(() => allocatePurchaseOrderPayments({ terms: terms("1000"), payments: [manual("1.234")], exchange_rate: "1" })).toThrow();
    expect(() => allocatePurchaseOrderPayments({ terms: terms("1000"), payments: [manual("abc")], exchange_rate: "1" })).toThrow();
  });
});

// po-payment-term (docs/modules/purchase/po-payment-term/flow.md#allocation): the remainder choice and created terms.
// Terms of the README examples: Termin 1 Rp 10.000.000, Termin 2 Rp 10.000.000 (last).
describe("remainder choice and created terms (po-payment-term BR4–BR8, BR10)", () => {
  const M = (millions: number): string => `${millions}000000.00`;
  const two = (): AllocationTermInput[] => terms(M(10), M(10));
  const created = (by: string): AllocationTermInput => ({ key: "t3", planned_amount: "0.00", planned_amount_idr: "0.00", created_by_payment_key: by });
  const run = (termInputs: AllocationTermInput[], payments: AllocationPaymentInput[], extra: { pending_payment_key?: string; exchange_rate?: string } = {}) =>
    allocatePurchaseOrderPayments({ terms: termInputs, payments, exchange_rate: extra.exchange_rate ?? "1", ...(extra.pending_payment_key === undefined ? {} : { pending_payment_key: extra.pending_payment_key }) });

  it("AC3: KEEP of Rp 4.000.000 keeps Termin 1 open with the remainder, Termin 2 unchanged", () => {
    const result = run(two(), [manual(M(4), { remainder_choice: "KEEP" })]);
    expect(summary(result)).toEqual([{ amount: M(10), paid: M(4), closed: false }, { amount: M(10), paid: "0.00", closed: false }]);
    expect(result.new_term).toBeNull();
  });

  it("AC4: a second KEEP payment of Rp 6.000.000 closes Termin 1 with two payments", () => {
    const first = manual(M(4), { remainder_choice: "KEEP" });
    const second = manual(M(6), { remainder_choice: "KEEP" });
    const result = run(two(), [first, second]);
    expect(summary(result)).toEqual([{ amount: M(10), paid: M(10), closed: true }, { amount: M(10), paid: "0.00", closed: false }]);
    expect(result.terms[0]!.closing_payment_id).toBe(second.id);
  });

  it("AC5: MOVE of Rp 4.000.000 closes Termin 1 at Rp 4.000.000 and Termin 2 becomes Rp 16.000.000", () => {
    const result = run(two(), [manual(M(4), { remainder_choice: "MOVE" })]);
    expect(summary(result)).toEqual([{ amount: M(4), paid: M(4), closed: true }, { amount: M(16), paid: "0.00", closed: false }]);
  });

  it("AC6: MOVE on the last term fills the term that the payment created", () => {
    const first = manual(M(10), { remainder_choice: "KEEP" });
    const moving = manual(M(7), { remainder_choice: "MOVE" });
    const result = run([...two(), created(moving.id)], [first, moving]);
    expect(summary(result)).toEqual([
      { amount: M(10), paid: M(10), closed: true },
      { amount: M(7), paid: M(7), closed: true },
      { amount: M(3), paid: "0.00", closed: false },
    ]);
    expect(result.new_term).toBeNull();
  });

  it("AC6: MOVE on the last term of the pending payment reports the new term and closes the target", () => {
    const first = manual(M(10), { remainder_choice: "KEEP" });
    const moving = manual(M(7), { remainder_choice: "MOVE" });
    const result = run(two(), [first, moving], { pending_payment_key: moving.id });
    expect(summary(result)).toEqual([{ amount: M(10), paid: M(10), closed: true }, { amount: M(7), paid: M(7), closed: true }]);
    expect(result.new_term).toEqual({ payment_key: moving.id, amount: M(3), amount_idr: M(3) });
  });

  it("MOVE on the last term without a created term and not pending keeps the money on the term", () => {
    const result = run(two(), [manual(M(10), { remainder_choice: "KEEP" }), manual(M(7), { remainder_choice: "MOVE" })]);
    expect(summary(result)).toEqual([{ amount: M(10), paid: M(10), closed: true }, { amount: M(10), paid: M(7), closed: false }]);
    expect(result.new_term).toBeNull();
  });

  it("AC8: money past the target that underpays a later term keeps that term open for KEEP and MOVE", () => {
    for (const choice of ["KEEP", "MOVE"] as const) {
      const result = run(terms(M(10), M(10), M(10)), [manual(M(12), { remainder_choice: choice })]);
      expect(summary(result)).toEqual([
        { amount: M(10), paid: M(10), closed: true },
        { amount: M(10), paid: M(2), closed: false },
        { amount: M(10), paid: "0.00", closed: false },
      ]);
    }
  });

  it("BR10: a payment without a choice keeps the rule from before the release", () => {
    const moved = run(two(), [manual(M(4))]);
    expect(summary(moved)).toEqual([{ amount: M(4), paid: M(4), closed: true }, { amount: M(16), paid: "0.00", closed: false }]);
    const spilled = run(terms(M(10), M(10), M(10)), [manual(M(12), { remainder_choice: null })]);
    expect(summary(spilled)).toEqual([
      { amount: M(10), paid: M(10), closed: true },
      { amount: M(2), paid: M(2), closed: true },
      { amount: M(18), paid: "0.00", closed: false },
    ]);
  });

  it("AC10: without its creating payment a created term stays at 0 and the remainder is back on Termin 2", () => {
    const result = run([...two(), created("cancelled-payment")], [manual(M(10), { remainder_choice: "KEEP" })]);
    expect(summary(result)).toEqual([
      { amount: M(10), paid: M(10), closed: true },
      { amount: M(10), paid: "0.00", closed: false },
      { amount: "0.00", paid: "0.00", closed: true },
    ]);
  });

  it("AC11: after the cancel of the second KEEP payment Termin 1 is open with Rp 4.000.000 paid", () => {
    const result = run(two(), [manual(M(4), { remainder_choice: "KEEP" })]);
    expect(summary(result)[0]).toEqual({ amount: M(10), paid: M(4), closed: false });
  });

  it("AC15: after a cancel a later KEEP payment replays on the earliest open term", () => {
    const first = manual(M(4), { remainder_choice: "MOVE" });
    const second = manual(M(5), { remainder_choice: "KEEP" });
    expect(summary(run(two(), [first, second]))).toEqual([{ amount: M(4), paid: M(4), closed: true }, { amount: M(16), paid: M(5), closed: false }]);
    expect(summary(run(two(), [second]))).toEqual([{ amount: M(10), paid: M(5), closed: false }, { amount: M(10), paid: "0.00", closed: false }]);
  });

  it("keeps the IDR total when a remainder moves into a created term", () => {
    const first = manual("1000.00", { remainder_choice: "KEEP" });
    const moving = manual("700.00", { remainder_choice: "MOVE" });
    const plan = [
      { key: "t1", planned_amount: "1000.00", planned_amount_idr: "15000.00" },
      { key: "t2", planned_amount: "1000.00", planned_amount_idr: "15000.00" },
      created(moving.id),
    ];
    const result = run(plan, [first, moving], { exchange_rate: "15" });
    expect(sumCents(result.terms.map((term) => term.amount_idr))).toBe(sumCents(["30000.00"]));
    expect(result.terms[2]).toMatchObject({ amount: "300.00", amount_idr: "4500.00" });
  });
});
