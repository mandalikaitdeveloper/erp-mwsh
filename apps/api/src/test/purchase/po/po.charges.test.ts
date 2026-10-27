import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { calculatePurchaseOrderCharges, calculatePurchaseOrderTotals } from "../../../modules/application/purchase/internal/purchase-order.shared.js";
import { calculatePurchaseOrderPaymentTerms, chargeBreakdownFromRows } from "../../../modules/application/purchase/internal/purchase-order.shared.js";

const d = (value: string): Prisma.Decimal => new Prisma.Decimal(value);

describe("purchase order charge calculations", () => {
    test("rounds every charge independently against the item subtotal", () => {
        const result = calculatePurchaseOrderCharges(d("333.33"), d("16000"), [
            { label: "PPN", charge_type: "PERCENT", percent_value: 11, category: cat("INPUT_VAT", "SUPPLIER") },
            { label: "Freight", charge_type: "FIXED", fixed_amount: 10, category: cat("LANDED_COST", "SUPPLIER") },
        ]);

        expect(result.charges.map((charge) => charge.amount.toFixed(2))).toEqual(["36.67", "10.00"]);
        expect(result.charges.map((charge) => charge.amountIdr.toFixed(2))).toEqual(["586720.00", "160000.00"]);
    });

    test("adds charges to the grand total while preserving the item subtotal", () => {
        const result = calculatePurchaseOrderTotals(
            [{ orderedQty: d("10"), unitPrice: d("1000") }],
            d("1"),
            [{ label: "PPN", charge_type: "PERCENT", percent_value: 11, category: cat("INPUT_VAT", "SUPPLIER") }],
        );

        expect(result.subtotalAmount.toFixed(2)).toBe("10000.00");
        expect(result.totalAmount.toFixed(2)).toBe("11100.00");
    });
});

const cat = (treatment: "LANDED_COST" | "INPUT_VAT" | "PREPAID_TAX" | "PERIOD_EXPENSE", billed_by: "SUPPLIER" | "THIRD_PARTY") => ({ id: 1, treatment, billed_by });

describe("charge scopes", () => {
    test("splits supplier payable, third party and total; invariant supplier + third = total", () => {
        const result = calculatePurchaseOrderTotals(
            [{ orderedQty: d("10"), unitPrice: d("1000") }],
            d("2200"),
            [
                { label: "PPN", charge_type: "PERCENT", percent_value: 11, category: cat("INPUT_VAT", "SUPPLIER") },
                { label: "Bea Masuk", charge_type: "FIXED", fixed_amount: 500, category: cat("LANDED_COST", "THIRD_PARTY") },
                { label: "Admin", charge_type: "FIXED", fixed_amount: 0.01, category: cat("PERIOD_EXPENSE", "THIRD_PARTY") },
            ],
        );
        expect(result.subtotalAmount.toFixed(2)).toBe("10000.00");
        expect(result.supplierPayableAmount.toFixed(2)).toBe("11100.00");
        expect(result.thirdPartyAmount.toFixed(2)).toBe("500.01");
        expect(result.totalAmount.toFixed(2)).toBe("11600.01");
        expect(result.supplierPayableAmount.add(result.thirdPartyAmount).toFixed(2)).toBe(result.totalAmount.toFixed(2));
        expect(result.supplierPayableAmountIdr.toFixed(2)).toBe("24420000.00");
        expect(result.thirdPartyAmountIdr.toFixed(2)).toBe("1100022.00");
        expect(result.supplierPayableAmountIdr.add(result.thirdPartyAmountIdr).toFixed(2)).toBe(result.totalAmountIdr.toFixed(2));
        expect(result.resolvedCharges.map((charge) => charge.billedBy)).toEqual(["SUPPLIER", "THIRD_PARTY", "THIRD_PARTY"]);
    });

    test("payment terms take the precomputed IDR basis, so Σ term IDR equals supplier payable IDR with a fractional rate", () => {
        const totals = calculatePurchaseOrderTotals([{ orderedQty: d("1"), unitPrice: d("1.01") }], d("1.5"), [
            { label: "Admin", charge_type: "FIXED", fixed_amount: 0.01, category: cat("PERIOD_EXPENSE", "SUPPLIER") },
        ]);
        expect(totals.supplierPayableAmountIdr.toFixed(2)).toBe("1.54"); // 1.52 + 0.02 per part, not round(1.02 × 1.5) = 1.53
        const terms = calculatePurchaseOrderPaymentTerms({ amount: totals.supplierPayableAmount, amountIdr: totals.supplierPayableAmountIdr }, [
            { percent_of_total: 50, due_date: new Date("2026-12-01") }, { percent_of_total: 50, due_date: new Date("2027-01-01") },
        ]);
        expect(terms.reduce((sum, term) => sum.add(term.amountIdr), d("0")).toFixed(2)).toBe("1.54");
        expect(terms.reduce((sum, term) => sum.add(term.amount), d("0")).toFixed(2)).toBe("1.02");
    });

    test("without charges supplier payable equals the subtotal and third party is zero", () => {
        const result = calculatePurchaseOrderTotals([{ orderedQty: d("1"), unitPrice: d("5") }], d("1"));
        expect(result.supplierPayableAmount.toFixed(2)).toBe("5.00");
        expect(result.thirdPartyAmount.toFixed(2)).toBe("0.00");
    });

    test("breakdown groups charges by treatment and billed_by from row snapshots", () => {
        const breakdown = chargeBreakdownFromRows([
            { treatment: "INPUT_VAT", billed_by: "SUPPLIER", amount: d("1100"), amount_idr: d("1100") },
            { treatment: "LANDED_COST", billed_by: "THIRD_PARTY", amount: d("500"), amount_idr: d("500") },
            { treatment: "PREPAID_TAX", billed_by: "THIRD_PARTY", amount: d("250"), amount_idr: d("250") },
        ], d("10000"), d("10000"));
        expect(breakdown).toEqual({
            third_party: { amount: 750, amount_idr: 750 },
            landed_cost: { amount: 10500, amount_idr: 10500 },
            input_vat: { amount: 1100, amount_idr: 1100 },
            prepaid_tax: { amount: 250, amount_idr: 250 },
            period_expense: { amount: 0, amount_idr: 0 },
        });
    });
});

describe("line snapshot precision", () => {
    test("unit price IDR keeps 4 decimals while line totals stay at 2", async () => {
        const { lineSnapshot } = await import("../../../modules/application/purchase/internal/purchase-order.shared.js");
        const snap = lineSnapshot(new Prisma.Decimal(1000), new Prisma.Decimal("0.0035"), new Prisma.Decimal("16250.1234"));
        expect([snap.unit_price_idr.toFixed(), snap.line_total.toFixed(), snap.line_total_idr.toFixed()]).toEqual(["56.8754", "3.5", "56875.43"]);
    });
});
