import { describe, expect, test } from "bun:test";
import { Prisma } from "@prisma/client";
import { calculatePurchaseOrderPaymentTerms } from "../../../modules/application/purchase/internal/purchase-order.shared.js";

const d = (value: string): Prisma.Decimal => new Prisma.Decimal(value);
const dueDate = new Date("2026-10-01T00:00:00.000Z");

describe("purchase order payment-term calculations", () => {
    test("caps rounded shares at the remaining total independently in both currencies", () => {
        const cases = [
            { total: "0", rate: "16000", amounts: ["0.00", "0.00", "0.00", "0.00"], amountsIdr: ["0.00", "0.00", "0.00", "0.00"] },
            { total: "100", rate: "16000", amounts: ["25.00", "25.00", "25.00", "25.00"], amountsIdr: ["400000.00", "400000.00", "400000.00", "400000.00"] },
            { total: "0.02", rate: "1", amounts: ["0.01", "0.01", "0.00", "0.00"], amountsIdr: ["0.01", "0.01", "0.00", "0.00"] },
            { total: "0.02", rate: "16000", amounts: ["0.01", "0.01", "0.00", "0.00"], amountsIdr: ["80.00", "80.00", "80.00", "80.00"] },
            { total: "2", rate: "0.01", amounts: ["0.50", "0.50", "0.50", "0.50"], amountsIdr: ["0.01", "0.01", "0.00", "0.00"] },
        ];

        for (const { total, rate, amounts, amountsIdr } of cases) {
            const basis = { amount: d(total), amountIdr: d(total).mul(d(rate)).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP) };
            const terms = calculatePurchaseOrderPaymentTerms(basis,
                Array.from({ length: 4 }, () => ({ percent_of_total: 25, due_date: dueDate })),
            );

            expect(terms.map((term) => term.amount.toFixed(2))).toEqual(amounts);
            expect(terms.map((term) => term.amountIdr.toFixed(2))).toEqual(amountsIdr);
            expect(terms.every((term) => term.amount.gte(0) && term.amountIdr.gte(0))).toBe(true);
            expect(terms.reduce((sum, term) => sum.add(term.amount), d("0")).eq(d(total))).toBe(true);
            expect(terms.reduce((sum, term) => sum.add(term.amountIdr), d("0")).eq(
                d(total).mul(d(rate)).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
            )).toBe(true);
        }
    });

    test("last term absorbs the rounding residual in both currencies", () => {
        const terms = calculatePurchaseOrderPaymentTerms({ amount: d("1000.01"), amountIdr: d("1000.01").mul(d("16000")).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP) }, [
            { percent_of_total: 33.33, due_date: dueDate },
            { percent_of_total: 33.33, due_date: dueDate },
            { percent_of_total: 33.34, due_date: dueDate },
        ]);

        expect(terms.map((term) => term.amount.toFixed(2))).toEqual(["333.30", "333.30", "333.41"]);
        expect(terms.reduce((sum, term) => sum.add(term.amount), d("0")).toFixed(2)).toBe("1000.01");
        expect(terms.reduce((sum, term) => sum.add(term.amountIdr), d("0")).toFixed(2)).toBe("16000160.00");
    });
});
