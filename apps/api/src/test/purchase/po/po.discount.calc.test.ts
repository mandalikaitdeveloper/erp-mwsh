import { describe, expect, test } from "bun:test";
import { Prisma, type PurchaseChargeBilledBy, type PurchaseChargeTreatment } from "@prisma/client";
import { PURCHASE_ORDER_ERROR_CODE } from "@erp/shared/purchase/po/po.schema";
import {
    calculatePurchaseOrderPaymentTerms, calculatePurchaseOrderTotals, chargeBreakdownFromRows, chargeDiscountFromRows,
    type ChargeInput,
} from "../../../modules/application/purchase/internal/purchase-order.shared.js";

// README BR2–BR7 and AC1–AC4, AC6, AC7, AC22 (docs/modules/purchase/po-discount/README.md).
const d = (value: string): Prisma.Decimal => new Prisma.Decimal(value);
const cat = (treatment: PurchaseChargeTreatment, billed_by: PurchaseChargeBilledBy = "SUPPLIER") => ({ id: 1, treatment, billed_by });
const fixed = (label: string, amount: number, treatment: PurchaseChargeTreatment, billedBy: PurchaseChargeBilledBy = "SUPPLIER"): ChargeInput =>
    ({ label, charge_type: "FIXED", fixed_amount: amount, category: cat(treatment, billedBy) });
const percent = (label: string, value: number, treatment: PurchaseChargeTreatment, billedBy: PurchaseChargeBilledBy = "SUPPLIER"): ChargeInput =>
    ({ label, charge_type: "PERCENT", percent_value: value, category: cat(treatment, billedBy) });
const goods = (unitPrice: string) => [{ orderedQty: d("1"), unitPrice: d(unitPrice) }];

describe("PO discount totals", () => {
    test("AC1: a FIXED discount lowers the total and the supplier payable", () => {
        const totals = calculatePurchaseOrderTotals(goods("1000000"), d("1"), [fixed("Diskon", 100_000, "DISCOUNT")]);

        expect(totals.subtotalAmount.toFixed(2)).toBe("1000000.00");
        expect(totals.totalAmount.toFixed(2)).toBe("900000.00");
        expect(totals.supplierPayableAmount.toFixed(2)).toBe("900000.00");
        expect(totals.resolvedCharges[0]?.amount.toFixed(2)).toBe("100000.00");
    });

    test("AC2: a percent charge that is not a discount is computed from net goods", () => {
        const totals = calculatePurchaseOrderTotals(goods("1000000"), d("1"), [
            fixed("Diskon", 100_000, "DISCOUNT"), percent("PPN", 11, "INPUT_VAT"),
        ]);

        expect(totals.resolvedCharges[1]?.amount.toFixed(2)).toBe("99000.00");
        expect(totals.totalAmount.toFixed(2)).toBe("999000.00");
        expect(totals.supplierPayableAmount.toFixed(2)).toBe("999000.00");
    });

    test("AC2: a percent charge before the discount row still uses net goods", () => {
        const totals = calculatePurchaseOrderTotals(goods("1000000"), d("1"), [
            percent("PPN", 11, "INPUT_VAT"), fixed("Diskon", 100_000, "DISCOUNT"),
        ]);

        expect(totals.resolvedCharges.map((charge) => charge.amount.toFixed(2))).toEqual(["99000.00", "100000.00"]);
        expect(totals.totalAmount.toFixed(2)).toBe("999000.00");
    });

    test("AC3: a PERCENT discount is a positive amount of the subtotal", () => {
        const totals = calculatePurchaseOrderTotals(goods("1000000"), d("1"), [percent("Diskon", 10, "DISCOUNT")]);

        expect(totals.resolvedCharges[0]?.amount.toFixed(2)).toBe("100000.00");
        expect(totals.resolvedCharges[0]?.amountIdr.toFixed(2)).toBe("100000.00");
        expect(totals.totalAmount.toFixed(2)).toBe("900000.00");
    });

    test("AC4: a third-party charge stays out of the supplier payable", () => {
        const totals = calculatePurchaseOrderTotals(goods("1000000"), d("1"), [
            fixed("Diskon", 100_000, "DISCOUNT"), fixed("Freight", 50_000, "LANDED_COST", "THIRD_PARTY"),
        ]);

        expect(totals.totalAmount.toFixed(2)).toBe("950000.00");
        expect(totals.supplierPayableAmount.toFixed(2)).toBe("900000.00");
        expect(totals.thirdPartyAmount.toFixed(2)).toBe("50000.00");
        expect(totals.supplierPayableAmount.add(totals.thirdPartyAmount).toFixed(2)).toBe(totals.totalAmount.toFixed(2));
    });

    test("AC6: a discount equal to the subtotal gives net goods 0", () => {
        const totals = calculatePurchaseOrderTotals(goods("1000000"), d("1"), [
            fixed("Diskon", 1_000_000, "DISCOUNT"), percent("PPN", 11, "INPUT_VAT"),
        ]);

        expect(totals.totalAmount.toFixed(2)).toBe("0.00");
        expect(totals.supplierPayableAmount.toFixed(2)).toBe("0.00");
        expect(totals.resolvedCharges[1]?.amount.toFixed(2)).toBe("0.00");
    });

    test("AC7: a non-IDR PO computes each IDR part from the rounded IDR parts", () => {
        const totals = calculatePurchaseOrderTotals(goods("1000"), d("16250.5"), [
            percent("Diskon", 10, "DISCOUNT"), percent("PPN", 11, "INPUT_VAT"), fixed("Bea", 20, "LANDED_COST", "THIRD_PARTY"),
        ]);

        expect(totals.subtotalAmountIdr.toFixed(2)).toBe("16250500.00");
        expect(totals.resolvedCharges.map((charge) => charge.amountIdr.toFixed(2))).toEqual(["1625050.00", "1608799.50", "325010.00"]);
        expect(totals.totalAmount.toFixed(2)).toBe("1019.00");
        expect(totals.totalAmountIdr.toFixed(2)).toBe("16559259.50");
        expect(totals.supplierPayableAmountIdr.toFixed(2)).toBe("16234249.50");
        expect(totals.thirdPartyAmountIdr.toFixed(2)).toBe("325010.00");
        expect(totals.supplierPayableAmountIdr.add(totals.thirdPartyAmountIdr).toFixed(2)).toBe(totals.totalAmountIdr.toFixed(2));
    });

    test("AC22: the IDR discount amounts are capped to the subtotal IDR that is left, in sort order", () => {
        const totals = calculatePurchaseOrderTotals(goods("0.03"), d("2.5"), [
            fixed("Diskon 1", 0.01, "DISCOUNT"), fixed("Diskon 2", 0.01, "DISCOUNT"), fixed("Diskon 3", 0.01, "DISCOUNT"),
        ]);

        expect(totals.subtotalAmountIdr.toFixed(2)).toBe("0.08");
        expect(totals.resolvedCharges.map((charge) => charge.amountIdr.toFixed(2))).toEqual(["0.03", "0.03", "0.02"]);
        expect(totals.totalAmount.toFixed(2)).toBe("0.00");
        for (const value of [totals.totalAmountIdr, totals.supplierPayableAmountIdr, totals.thirdPartyAmountIdr]) {
            expect(value.greaterThanOrEqualTo(0)).toBe(true);
        }
        expect(totals.totalAmountIdr.toFixed(2)).toBe("0.00");
    });

    test("AC8 basis: the payment terms of a discounted PO sum to the supplier payable", () => {
        const totals = calculatePurchaseOrderTotals(goods("1000000"), d("1"), [fixed("Diskon", 100_000, "DISCOUNT")]);
        const terms = calculatePurchaseOrderPaymentTerms({ amount: totals.supplierPayableAmount, amountIdr: totals.supplierPayableAmountIdr }, [
            { percent_of_total: 30, due_date: new Date("2026-12-01") }, { percent_of_total: 70, due_date: new Date("2027-01-01") },
        ]);

        expect(terms.map((term) => term.amount.toFixed(2))).toEqual(["270000.00", "630000.00"]);
    });

    test("BR3: discounts above the subtotal fail with 422 PO_DISCOUNT_EXCEEDS_SUBTOTAL", () => {
        const run = () => calculatePurchaseOrderTotals(goods("1000000"), d("1"), [
            fixed("Diskon 1", 600_000, "DISCOUNT"), fixed("Diskon 2", 400_000.01, "DISCOUNT"),
        ]);

        expect(run).toThrow(expect.objectContaining({ statusCode: 422, code: PURCHASE_ORDER_ERROR_CODE.PO_DISCOUNT_EXCEEDS_SUBTOTAL }));
    });

    test("BR3: a PERCENT discount above 100 percent of the subtotal together with a FIXED one fails", () => {
        const run = () => calculatePurchaseOrderTotals(goods("1000"), d("1"), [
            percent("Diskon", 100, "DISCOUNT"), fixed("Diskon 2", 0.01, "DISCOUNT"),
        ]);

        expect(run).toThrow(expect.objectContaining({ statusCode: 422, code: PURCHASE_ORDER_ERROR_CODE.PO_DISCOUNT_EXCEEDS_SUBTOTAL }));
    });
});

describe("PO discount breakdown (BR7)", () => {
    const rows = [
        { treatment: "DISCOUNT" as const, billed_by: "SUPPLIER" as const, amount: d("100000"), amount_idr: d("100000") },
        { treatment: "LANDED_COST" as const, billed_by: "THIRD_PARTY" as const, amount: d("50000"), amount_idr: d("50000") },
        { treatment: "INPUT_VAT" as const, billed_by: "SUPPLIER" as const, amount: d("99000"), amount_idr: d("99000") },
    ];

    test("landed_cost is net goods plus LANDED_COST charges; the five keys stay", () => {
        const breakdown = chargeBreakdownFromRows(rows, d("1000000"), d("1000000"));

        expect(breakdown).toEqual({
            third_party: { amount: 50_000, amount_idr: 50_000 },
            landed_cost: { amount: 950_000, amount_idr: 950_000 },
            input_vat: { amount: 99_000, amount_idr: 99_000 },
            prepaid_tax: { amount: 0, amount_idr: 0 },
            period_expense: { amount: 0, amount_idr: 0 },
        });
    });

    test("landed_cost subtracts the discount as a Decimal, exact at amounts where a JS number loses cents (S12)", () => {
        // Above 2^46 the gap between doubles is 0.015625, so Number("80000000000000.01") is not exact.
        const largeRows = [{ treatment: "DISCOUNT" as const, billed_by: "SUPPLIER" as const, amount: d("80000000000000.01"), amount_idr: d("80000000000000.01") }];

        const breakdown = chargeBreakdownFromRows(largeRows, d("80000000000000.03"), d("80000000000000.03"));

        expect(breakdown.landed_cost).toEqual({ amount: 0.02, amount_idr: 0.02 });
    });

    test("charge_discount is the discount sum, and absent without a discount row", () => {
        expect(chargeDiscountFromRows(rows)).toEqual({ amount: 100_000, amount_idr: 100_000 });
        expect(chargeDiscountFromRows(rows.filter((row) => row.treatment !== "DISCOUNT"))).toBeUndefined();
    });
});
