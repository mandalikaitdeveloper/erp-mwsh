import { describe, expect, test } from "vitest";
import { buildPaymentPreview, needsNewTerm, needsRemainderChoice, paymentTargetTerm, paymentUnallocatedAmount } from"@/features/purchase/po/payment-preview";
import { buildLedgerPurchaseOrder, buildPurchaseOrder } from "./fixtures";

const terms = [{ amount: 1000 }, { amount: 1000 }, { amount: 1000 }];
const text = (rows: ReturnType<typeof buildPaymentPreview>) => rows?.map((row) => `${row.label}|${row.text}`);

describe("buildPaymentPreview (shared allocation, display only)", () => {
    test("AC1: 2.000 on 1.000 x 3 pays terms 1 and 2", () => {
        const rows = buildPaymentPreview(buildLedgerPurchaseOrder({ terms }), "2000", "2027-03-05");
        expect(text(rows)).toEqual(["Termin 1|Rp1.000 → Lunas", "Termin 2|Rp1.000 → Lunas"]);
    });

    test("po-payment-term BR4: 1.500 closes term 1 and leaves the rest on term 2, whatever the choice", () => {
        const rows = buildPaymentPreview(buildLedgerPurchaseOrder({ terms }), "1500", "2027-03-05", { choice: "MOVE" });
        expect(text(rows)).toEqual(["Termin 1|Rp1.000 → Lunas", "Termin 2|Rp500 → Dibayar Sebagian, sisa Rp500"]);
    });

    test("AC3: 600 with MOVE closes term 1 at 600 and term 2 becomes 1.400", () => {
        const rows = buildPaymentPreview(buildLedgerPurchaseOrder({ terms }), "600", "2027-03-05", { choice: "MOVE" });
        expect(text(rows)).toEqual([
            "Termin 1|Rp600 → Lunas, termin menjadi Rp600",
            "Termin 2|bertambah Rp400 dari termin sebelumnya, menjadi Rp1.400",
        ]);
    });

    test("AC4: 600 on the last open term leaves it partly paid", () => {
        const po = buildLedgerPurchaseOrder({
            terms: [{ amount: 1000, paid_amount: 1000 }, { amount: 1000, paid_amount: 1000 }, { amount: 1000 }],
            payments: [{ amount: 2000, paid_on: "2027-03-01" }],
        });
        expect(text(buildPaymentPreview(po, "600", "2027-03-05"))).toEqual(["Termin 3|Rp600 → Dibayar Sebagian, sisa Rp400"]);
    });

    test("counts the payments already recorded and ignores a cancelled one", () => {
        const po = buildLedgerPurchaseOrder({
            terms: [{ amount: 600, planned_amount: 1000, paid_amount: 600 }, { amount: 1400, planned_amount: 1000 }, { amount: 1000 }],
            payments: [{ amount: 600, paid_on: "2027-03-01" }, { amount: 5000, paid_on: "2027-03-02", status: "CANCELLED" }],
        });
        expect(text(buildPaymentPreview(po, "2400", "2027-03-05"))).toEqual([
            "Termin 2|Rp1.400 → Lunas", "Termin 3|Rp1.000 → Lunas",
        ]);
    });

    test("keeps a legacy payment pinned to its term", () => {
        const po = buildLedgerPurchaseOrder({
            terms: [{ amount: 1000 }, { amount: 1000, paid_amount: 1000 }],
            payments: [{ amount: 1000, paid_on: "2027-03-01", source: "LEGACY", term_index: 2 }],
        });
        expect(text(buildPaymentPreview(po, "1000", "2027-03-05"))).toEqual(["Termin 1|Rp1.000 → Lunas"]);
    });

    test("is null for an amount above the remaining payable, an empty amount, or an unloaded ledger", () => {
        const po = buildLedgerPurchaseOrder({ terms });
        expect(buildPaymentPreview(po, "3000.01", "2027-03-05")).toBeNull();
        expect(buildPaymentPreview(po, "", "2027-03-05")).toBeNull();
        expect(buildPaymentPreview(buildPurchaseOrder({ status: "ORDERED" }), "100", "2027-03-05")).toBeNull();
    });
});

describe("preview order (w4 F2)", () => {
    test("the new payment sorts after a stored payment of the same paid_on, whatever its created_at", () => {
        const po = buildLedgerPurchaseOrder({
            terms: [{ amount: 1000, paid_amount: 1000 }, { amount: 1000 }],
            payments: [{ amount: 1000, paid_on: "2027-03-05", created_at: "2027-03-05T23:59:59.000Z" }],
        });
        expect(text(buildPaymentPreview(po, "500", "2027-03-05"))).toEqual(["Termin 2|Rp500 → Dibayar Sebagian, sisa Rp500"]);
    });
});

// po-payment-term: Termin 1 and Termin 2 of Rp10.000.000, both open.
const pairTerms = [{ amount: 10_000_000 }, { amount: 10_000_000 }];
const pair = () => buildLedgerPurchaseOrder({ terms: pairTerms });
/** Termin 1 paid in full: Termin 2 is the target and the last term. */
const lastOpen = () => buildLedgerPurchaseOrder({
    terms: [{ amount: 10_000_000, paid_amount: 10_000_000 }, { amount: 10_000_000 }],
    payments: [{ amount: 10_000_000, paid_on: "2027-03-01" }],
});

describe("paymentTargetTerm (po-payment-term BR1, BR2)", () => {
    test("AC1: names the earliest open term and its remainder", () => {
        expect(paymentTargetTerm(pair())).toEqual({ slug: "pot-1", number: 1, remaining: "10000000.00" });
    });

    test("a partly paid term stays the target with what is left", () => {
        const po = buildLedgerPurchaseOrder({
            terms: [{ amount: 10_000_000, paid_amount: 4_000_000 }, { amount: 10_000_000 }],
            payments: [{ amount: 4_000_000, paid_on: "2027-03-01" }],
        });
        expect(paymentTargetTerm(po)).toEqual({ slug: "pot-1", number: 1, remaining: "6000000.00" });
    });

    test("is null without an open term or without the ledger fields", () => {
        const paid = buildLedgerPurchaseOrder({ terms: [{ amount: 1000, paid_amount: 1000 }], payments: [{ amount: 1000, paid_on: "2027-03-01" }] });
        expect(paymentTargetTerm(paid)).toBeNull();
        expect(paymentTargetTerm(buildPurchaseOrder({ status: "ORDERED" }))).toBeNull();
    });
});

describe("needsRemainderChoice (po-payment-term BR5)", () => {
    const target = { slug: "pot-1", number: 1, remaining: "10000000.00" };

    test.each([
        ["4000000", true], ["9999999.99", true], ["10000000", false], ["12000000", false], ["0", false], ["", false],
    ])("amount %s gives %s", (amount, expected) => expect(needsRemainderChoice(amount, target)).toBe(expected));

    test("is false without a target", () => expect(needsRemainderChoice("4000000", null)).toBe(false));
});

describe("needsNewTerm (po-payment-term BR6)", () => {
    test("only an underpayment of the last open term needs a new term", () => {
        expect(needsNewTerm(lastOpen(), "7000000", "2027-03-05")).toBe(true);
        expect(needsNewTerm(lastOpen(), "10000000", "2027-03-05")).toBe(false);
        expect(needsNewTerm(pair(), "4000000", "2027-03-05")).toBe(false);
    });
});

describe("buildPaymentPreview with the remainder choice (po-payment-term BR9)", () => {
    test("AC12: KEEP is the default and the remainder stays on Termin 1", () => {
        expect(text(buildPaymentPreview(pair(), "4000000", "2027-03-05"))).toEqual(["Termin 1|Rp4.000.000 → Dibayar Sebagian, sisa Rp6.000.000"]);
    });

    test("AC13: MOVE raises Termin 2 to Rp16.000.000", () => {
        expect(text(buildPaymentPreview(pair(), "4000000", "2027-03-05", { choice: "MOVE" }))).toEqual([
            "Termin 1|Rp4.000.000 → Lunas, termin menjadi Rp4.000.000",
            "Termin 2|bertambah Rp6.000.000 dari termin sebelumnya, menjadi Rp16.000.000",
        ]);
    });

    test("AC6: MOVE on the last term adds Termin 3 with the due date", () => {
        expect(text(buildPaymentPreview(lastOpen(), "7000000", "2027-03-05", { choice: "MOVE", dueDate: "2027-04-01" }))).toEqual([
            "Termin 2|Rp7.000.000 → Lunas, termin menjadi Rp7.000.000",
            "Termin 3 (baru)|Rp3.000.000, jatuh tempo 1/4/2027",
        ]);
    });

    test("AC6: without a due date the new term row says so", () => {
        expect(text(buildPaymentPreview(lastOpen(), "7000000", "2027-03-05", { choice: "MOVE" }))?.at(-1))
            .toBe("Termin 3 (baru)|Rp3.000.000, jatuh tempo belum diisi");
    });

    test("BR7: a stored KEEP payment replays as KEEP, not with the rule from before the release", () => {
        const po = buildLedgerPurchaseOrder({
            terms: [{ amount: 10_000_000, paid_amount: 4_000_000 }, { amount: 10_000_000 }],
            payments: [{ amount: 4_000_000, paid_on: "2027-03-01", remainder_choice: "KEEP" }],
        });
        expect(text(buildPaymentPreview(po, "6000000", "2027-03-05"))).toEqual(["Termin 1|Rp6.000.000 → Lunas"]);
    });

    test("BR8: a created term keeps the money that its creating payment moved into it", () => {
        const po = buildLedgerPurchaseOrder({
            terms: [
                { amount: 10_000_000, paid_amount: 10_000_000 },
                { amount: 7_000_000, planned_amount: 10_000_000, paid_amount: 7_000_000 },
                { amount: 3_000_000, planned_amount: 0, created_by_payment_slug: "pay-2" },
            ],
            payments: [
                { amount: 10_000_000, paid_on: "2027-03-01", remainder_choice: "KEEP" },
                { amount: 7_000_000, paid_on: "2027-03-02", remainder_choice: "MOVE" },
            ],
        });
        expect(paymentTargetTerm(po)).toEqual({ slug: "pot-3", number: 3, remaining: "3000000.00" });
        expect(text(buildPaymentPreview(po, "3000000", "2027-03-05"))).toEqual(["Termin 3|Rp3.000.000 → Lunas"]);
    });
});

describe("paymentUnallocatedAmount (decimal strings, AC5)", () => {
    const po = buildLedgerPurchaseOrder({ terms });
    test("is 0.00 up to the remaining payable and the excess above it", () => {
        expect(paymentUnallocatedAmount(po, "3000", "2027-03-05")).toBe("0.00");
        expect(paymentUnallocatedAmount(po, "3000.01", "2027-03-05")).toBe("0.01");
    });
    test("is null while the ledger is not loaded or the amount is empty", () => {
        expect(paymentUnallocatedAmount(buildPurchaseOrder({ status: "ORDERED" }), "100", "2027-03-05")).toBeNull();
        expect(paymentUnallocatedAmount(po, "", "2027-03-05")).toBeNull();
    });
});
