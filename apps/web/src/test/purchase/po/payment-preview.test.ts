import { describe, expect, test } from "vitest";
import { buildPaymentPreview, paymentUnallocatedAmount } from "@/features/purchase/po/payment-preview";
import { buildLedgerPurchaseOrder, buildPurchaseOrder } from "./fixtures";

const terms = [{ amount: 1000 }, { amount: 1000 }, { amount: 1000 }];
const text = (rows: ReturnType<typeof buildPaymentPreview>) => rows?.map((row) => `${row.label}|${row.text}`);

describe("buildPaymentPreview (shared allocation, display only)", () => {
    test("AC1: 2.000 on 1.000 x 3 pays terms 1 and 2", () => {
        const rows = buildPaymentPreview(buildLedgerPurchaseOrder({ terms }), "2000", "2027-03-05");
        expect(text(rows)).toEqual(["Termin 1|Rp1.000 → Lunas", "Termin 2|Rp1.000 → Lunas"]);
    });

    test("AC2: 1.500 closes term 1, closes term 2 at 500, and term 3 becomes 1.500", () => {
        const rows = buildPaymentPreview(buildLedgerPurchaseOrder({ terms }), "1500", "2027-03-05");
        expect(text(rows)).toEqual([
            "Termin 1|Rp1.000 → Lunas",
            "Termin 2|Rp500 → Lunas, termin menjadi Rp500",
            "Termin 3|bertambah Rp500 dari termin sebelumnya, menjadi Rp1.500",
        ]);
    });

    test("AC3: 600 closes term 1 at 600 and term 2 becomes 1.400", () => {
        const rows = buildPaymentPreview(buildLedgerPurchaseOrder({ terms }), "600", "2027-03-05");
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
